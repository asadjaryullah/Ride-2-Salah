import Capacitor
import CoreLocation
import UserNotifications

private let mosqueRegionIdentifier = "bashier-moschee"
private let mosqueCoordinate = CLLocationCoordinate2D(latitude: 49.685590, longitude: 8.593480)
private let mosqueRadius: CLLocationDistance = 150
private let enabledFlagKey = "mosque_geofence_enabled"

/* Geofencing um die Moschee per CLLocationManager-Regionsueberwachung -
   das laeuft auf OS-Ebene, komplett unabhaengig vom App-Lebenszyklus.
   Anders als MosqueDetector.tsx (JS, prueft nur waehrend die App offen
   ist, alle 2 Minuten) weckt das die App kurz auf, SELBST WENN sie
   zuvor komplett beendet wurde (vom Nutzer oder vom System).

   Bewusst minimal gehalten: beim Regionseintritt wird NUR eine lokale
   Benachrichtigung ausgeloest, keine Supabase-Logik direkt hier. Ein
   Kaltstart-Relaunch fuer ein Standort-Ereignis hat keine garantiert
   fertig initialisierte WebView/Session - die eigentliche Erfassung
   (Gebetszeiten-Abgleich, mosque_visits-Eintrag) bleibt bei
   MosqueDetector.tsx, die beim Oeffnen der App (z.B. durch Antippen der
   Benachrichtigung) ohnehin schon 5 Sekunden nach dem Start einen Check
   macht. Gleiche Lehre wie beim fruehren "Fahrt anbieten"-Versuch mit
   einer echten Hintergrund-Aktion samt geteilter Session: das war
   fragil und wurde durch einen simplen Trigger ersetzt - hier also von
   vornherein so gebaut. */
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
       enable()) - nach einem Kaltstart-Relaunch fuer ein Regions-
       Ereignis muss der Delegate sofort wieder gesetzt sein, bevor
       didEnterRegion feuert, sonst geht das Ereignis ins Leere. Die
       Regionsueberwachung selbst laeuft systemseitig weiter (bleibt
       ueber App-Neustarts/-Beendigungen hinweg bestehen), startMonitoring
       hier ist nur ein idempotentes Nachziehen, kein echter Neustart. */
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
        guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        let region = CLCircularRegion(center: mosqueCoordinate, radius: mosqueRadius, identifier: mosqueRegionIdentifier)
        region.notifyOnEntry = true
        region.notifyOnExit = false
        locationManager.startMonitoring(for: region)
    }

    private func stopMonitoring() {
        for region in locationManager.monitoredRegions where region.identifier == mosqueRegionIdentifier {
            locationManager.stopMonitoring(for: region)
        }
    }

    private func requestNotificationPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {
        guard isEnabled, status == .authorizedAlways else { return }
        startMonitoring()
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        guard region.identifier == mosqueRegionIdentifier else { return }
        let content = UNMutableNotificationContent()
        content.title = "Bist du in der Moschee?"
        content.body = "Tippe, um deine Ankunft in der Statistik zu erfassen."
        content.sound = .default
        let request = UNNotificationRequest(
            identifier: "mosque-arrival-\(Date().timeIntervalSince1970)",
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request, withCompletionHandler: nil)
    }

    func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
        // Stillschweigend ignorieren - gleiche Haltung wie MosqueDetector.tsx bei GPS-Fehlern.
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
