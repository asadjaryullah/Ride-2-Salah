import Capacitor
import CoreLocation
import UserNotifications

private let mosqueRegionIdentifier = "bashier-moschee"
private let mosqueCoordinate = CLLocationCoordinate2D(latitude: 49.685590, longitude: 8.593480)
private let mosqueRadius: CLLocationDistance = 200
private let enabledFlagKey = "mosque_geofence_enabled"
private let lastNotifiedKey = "mosque_geofence_last_notified"
// Mindestabstand zwischen zwei Benachrichtigungen - kurz genug, dass zwei
// Gebete am selben Tag beide noch einzeln erfasst werden koennen, lang
// genug, dass ein einzelner Besuch nicht mehrfach feuert (z.B. durch
// mehrere signifikante Standort-Updates waehrend desselben Aufenthalts).
private let minNotificationGapSeconds: TimeInterval = 20 * 60

/* Geofencing um die Moschee - zwei sich ergaenzende CoreLocation-
   Mechanismen, beide auf OS-Ebene, komplett unabhaengig vom App-
   Lebenszyklus:

   1. CLCircularRegion-Ueberwachung (startMonitoring(for:)): praezise,
      aber nutzt zur Akkuschonung NICHT staendig echtes GPS, sondern eine
      Mischung aus Zellfunk-/WLAN-Ortung - laut Apple-Dokumentation kann
      das Erkennen eines Eintritts mehrere Minuten dauern oder in
      Gebaeuden/bei kurzen Aufenthalten (eine einzelne Salah) komplett
      ausbleiben, weil das System den Uebertritt schlicht nie bestaetigt
      bekommt.
   2. Significant-Location-Change-Monitoring als Rueckfallebene: weckt die
      App bei groesseren Standort-Aenderungen (Zellfunk-Wechsel) auf,
      woraufhin didUpdateLocations den Abstand zur Moschee direkt prueft -
      unabhaengig von der Regionsueberwachung, daher eine zweite Chance,
      falls (1) nicht ausloest.

   Beide Wege laufen auf dieselbe maybeNotifyArrival()-Logik hinaus:
   NUR eine lokale Benachrichtigung ausloesen, keine Supabase-Logik
   direkt hier. Ein Kaltstart-Relaunch fuer ein Standort-Ereignis hat
   keine garantiert fertig initialisierte WebView/Session - die
   eigentliche Erfassung (Gebetszeiten-Abgleich, mosque_visits-Eintrag)
   bleibt bei MosqueDetector.tsx, die beim Oeffnen der App (z.B. durch
   Antippen der Benachrichtigung) ohnehin schon 5 Sekunden nach dem Start
   einen Check macht. Gleiche Lehre wie beim fruehren "Fahrt anbieten"-
   Versuch mit einer echten Hintergrund-Aktion samt geteilter Session:
   das war fragil und wurde durch einen simplen Trigger ersetzt - hier
   also von vornherein so gebaut. */
final class MosqueGeofenceManager: NSObject, CLLocationManagerDelegate {
    static let shared = MosqueGeofenceManager()

    private let locationManager = CLLocationManager()

    private override init() {
        super.init()
        locationManager.delegate = self
    }

    var isEnabled: Bool {
        UserDefaults.standard.bool(forKey: enabledFlagKey)
    }

    /* Von AppDelegate bei JEDEM App-Start aufgerufen (nicht nur bei
       enable()) - nach einem Kaltstart-Relaunch fuer ein Standort-
       Ereignis muss der Delegate sofort wieder gesetzt sein. Die
       Ueberwachung selbst laeuft systemseitig weiter (bleibt ueber
       App-Neustarts/-Beendigungen hinweg bestehen), das hier ist nur
       ein idempotentes Nachziehen, kein echter Neustart. */
    func resumeIfEnabled() {
        guard isEnabled else { return }
        startMonitoring()
    }

    func enable(completion: @escaping (Bool, String) -> Void) {
        UserDefaults.standard.set(true, forKey: enabledFlagKey)
        requestNotificationPermission()

        switch locationManager.authorizationStatus {
        case .authorizedAlways:
            startMonitoring()
            completion(true, "authorizedAlways")
        case .authorizedWhenInUse, .notDetermined:
            // Liefert die Antwort asynchron ueber didChangeAuthorization -
            // von .notDetermined aus zeigt iOS zuerst den "Waehrend Nutzung"-
            // Dialog, "Immer erlauben" kommt erst bei einem zweiten Aufruf,
            // nachdem "Waehrend Nutzung" bereits erteilt ist (Standard-
            // iOS-Verhalten, nicht beeinflussbar).
            locationManager.requestAlwaysAuthorization()
            completion(true, "requested")
        default:
            completion(false, "denied")
        }
    }

    func disable() {
        UserDefaults.standard.set(false, forKey: enabledFlagKey)
        stopMonitoring()
    }

    func currentStatus() -> String {
        switch locationManager.authorizationStatus {
        case .authorizedAlways: return "authorizedAlways"
        case .authorizedWhenInUse: return "authorizedWhenInUse"
        case .denied, .restricted: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "unknown"
        }
    }

    private func startMonitoring() {
        if CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) {
            let region = CLCircularRegion(center: mosqueCoordinate, radius: mosqueRadius, identifier: mosqueRegionIdentifier)
            region.notifyOnEntry = true
            region.notifyOnExit = false
            locationManager.startMonitoring(for: region)
        }
        // Rueckfallebene, siehe Erklaerung oben - laeuft parallel zur
        // Regionsueberwachung, nicht statt ihr.
        if CLLocationManager.significantLocationChangeMonitoringAvailable() {
            locationManager.startMonitoringSignificantLocationChanges()
        }
        // "Primen": ein einzelner Standort-Abruf hilft CoreLocation laut
        // verbreiteter Praxis-Erfahrung, die Regionsueberwachung schneller
        // scharfzuschalten, statt auf den naechsten ohnehin faelligen
        // Fix zu warten. Nicht kritisch, falls er fehlschlaegt oder leer
        // bleibt - didUpdateLocations/didFailWithError ignorieren das.
        locationManager.requestLocation()
    }

    private func stopMonitoring() {
        for region in locationManager.monitoredRegions where region.identifier == mosqueRegionIdentifier {
            locationManager.stopMonitoring(for: region)
        }
        locationManager.stopMonitoringSignificantLocationChanges()
    }

    private func requestNotificationPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func maybeNotifyArrival() {
        let now = Date().timeIntervalSince1970
        let last = UserDefaults.standard.double(forKey: lastNotifiedKey)
        guard now - last > minNotificationGapSeconds else { return }
        UserDefaults.standard.set(now, forKey: lastNotifiedKey)

        let content = UNMutableNotificationContent()
        content.title = "Bist du in der Moschee?"
        content.body = "Tippe, um deine Ankunft in der Statistik zu erfassen."
        content.sound = .default
        let request = UNNotificationRequest(
            identifier: "mosque-arrival-\(now)",
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request, withCompletionHandler: nil)
    }

    func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {
        guard isEnabled, status == .authorizedAlways else { return }
        startMonitoring()
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        guard region.identifier == mosqueRegionIdentifier else { return }
        maybeNotifyArrival()
    }

    /* Rueckfallebene fuer signifikante Standort-Updates (siehe oben) -
       prueft den Abstand direkt, unabhaengig von der Regionsueberwachung. */
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard isEnabled, let location = locations.last else { return }
        let mosqueLocation = CLLocation(latitude: mosqueCoordinate.latitude, longitude: mosqueCoordinate.longitude)
        if location.distance(from: mosqueLocation) <= mosqueRadius {
            maybeNotifyArrival()
        }
    }

    func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
        // Stillschweigend ignorieren - gleiche Haltung wie MosqueDetector.tsx bei GPS-Fehlern.
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // Stillschweigend ignorieren - betrifft nur das "Primen" oben.
    }
}

@objc(MosqueGeofencePlugin)
public class MosqueGeofencePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MosqueGeofencePlugin"
    public let jsName = "MosqueGeofence"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
    ]

    @objc func enable(_ call: CAPPluginCall) {
        MosqueGeofenceManager.shared.enable { success, status in
            call.resolve(["success": success, "authorization": status])
        }
    }

    @objc func disable(_ call: CAPPluginCall) {
        MosqueGeofenceManager.shared.disable()
        call.resolve()
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve([
            "enabled": MosqueGeofenceManager.shared.isEnabled,
            "authorization": MosqueGeofenceManager.shared.currentStatus(),
        ])
    }
}
