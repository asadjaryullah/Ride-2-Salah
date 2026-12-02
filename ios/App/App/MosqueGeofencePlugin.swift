import Capacitor
import CoreLocation
import UserNotifications
import UIKit

private let mosqueRegionIdentifier = "bashier-moschee"
private let mosqueCoordinate = CLLocationCoordinate2D(latitude: 49.685590, longitude: 8.593480)
private let mosqueRadius: CLLocationDistance = 200
private let enabledFlagKey = "mosque_geofence_enabled"
private let lastAttemptKey = "mosque_geofence_last_attempt"
// Mindestabstand zwischen zwei Erfassungsversuchen - kurz genug, dass
// zwei Gebete am selben Tag beide noch einzeln erfasst werden koennen,
// lang genug, dass ein einzelner Besuch nicht durch mehrere Standort-
// Updates waehrend desselben Aufenthalts mehrfach Netzwerk-Anfragen ausloest.
private let minAttemptGapSeconds: TimeInterval = 20 * 60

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

   Beide Wege fuehren zu attemptAutomaticArrivalLogging(): spiegelt
   GENAU die Logik von MosqueDetector.tsx (Gebetszeiten-Abgleich +-45 Min,
   Pruefung auf bereits vorhandenen Besuch/eigene Fahrt, Eintrag in
   mosque_visits) direkt in Swift nach, mit der ueber SharedSession.swift
   geteilten Supabase-Sitzung - komplett ohne dass die App geoeffnet
   werden muss. Nur das Ergebnis (Erfolg oder "bitte anmelden") wird per
   lokaler Benachrichtigung mitgeteilt, keine Aktion mehr noetig. */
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

    private func handleProximityDetected() {
        let now = Date().timeIntervalSince1970
        let last = UserDefaults.standard.double(forKey: lastAttemptKey)
        guard now - last > minAttemptGapSeconds else { return }
        UserDefaults.standard.set(now, forKey: lastAttemptKey)
        attemptAutomaticArrivalLogging()
    }

    func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {
        guard isEnabled, status == .authorizedAlways else { return }
        startMonitoring()
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        guard region.identifier == mosqueRegionIdentifier else { return }
        handleProximityDetected()
    }

    /* Rueckfallebene fuer signifikante Standort-Updates (siehe oben) -
       prueft den Abstand direkt, unabhaengig von der Regionsueberwachung. */
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard isEnabled, let location = locations.last else { return }
        let mosqueLocation = CLLocation(latitude: mosqueCoordinate.latitude, longitude: mosqueCoordinate.longitude)
        if location.distance(from: mosqueLocation) <= mosqueRadius {
            handleProximityDetected()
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

// MARK: - Automatische Erfassung (spiegelt MosqueDetector.tsx in Swift)

private struct PrayerTimeRow: Decodable {
    let name: String
    let time: String
}

private struct IdRow: Decodable {
    let id: String
}

private func isoDateBerlin(_ date: Date) -> String {
    let formatter = DateFormatter()
    formatter.dateFormat = "yyyy-MM-dd"
    formatter.timeZone = TimeZone(identifier: "Europe/Berlin")
    return formatter.string(from: date)
}

/* Gleiche Fenster-Logik wie MosqueDetector.tsx: +-45 Minuten um die
   aktuelle (Geraete-lokale) Uhrzeit, nicht fest auf Europe/Berlin - genau
   wie now.getHours()/getMinutes() dort auch die Geraete-Zeitzone nutzt. */
private func fetchActivePrayer(accessToken: String) async throws -> PrayerTimeRow? {
    let url = URL(string: "\(SupabaseConfig.baseURL)/rest/v1/prayer_times?select=name,time")!
    var request = URLRequest(url: url)
    request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
    request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    let (data, _) = try await URLSession.shared.data(for: request)
    let rows = try JSONDecoder().decode([PrayerTimeRow].self, from: data)

    let now = Date()
    let comps = Calendar.current.dateComponents([.hour, .minute], from: now)
    let currentMinutes = (comps.hour ?? 0) * 60 + (comps.minute ?? 0)

    return rows.first { row in
        let parts = row.time.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2 else { return false }
        let prayerMinutes = parts[0] * 60 + parts[1]
        return abs(prayerMinutes - currentMinutes) <= 45
    }
}

private func hasExistingVisit(userId: String, prayerName: String, date: String, accessToken: String) async throws -> Bool {
    var components = URLComponents(string: "\(SupabaseConfig.baseURL)/rest/v1/mosque_visits")!
    components.queryItems = [
        URLQueryItem(name: "select", value: "id"),
        URLQueryItem(name: "user_id", value: "eq.\(userId)"),
        URLQueryItem(name: "visit_date", value: "eq.\(date)"),
        URLQueryItem(name: "prayer_name", value: "eq.\(prayerName)"),
    ]
    var request = URLRequest(url: components.url!)
    request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
    request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    let (data, _) = try await URLSession.shared.data(for: request)
    let rows = try JSONDecoder().decode([IdRow].self, from: data)
    return !rows.isEmpty
}

private func hasExistingRide(driverId: String, prayerNameLower: String, date: String, accessToken: String) async throws -> Bool {
    var components = URLComponents(string: "\(SupabaseConfig.baseURL)/rest/v1/rides")!
    components.queryItems = [
        URLQueryItem(name: "select", value: "id"),
        URLQueryItem(name: "driver_id", value: "eq.\(driverId)"),
        URLQueryItem(name: "ride_date", value: "eq.\(date)"),
        URLQueryItem(name: "prayer_id", value: "eq.\(prayerNameLower)"),
    ]
    var request = URLRequest(url: components.url!)
    request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
    request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    let (data, _) = try await URLSession.shared.data(for: request)
    let rows = try JSONDecoder().decode([IdRow].self, from: data)
    return !rows.isEmpty
}

/* Entspricht exakt dem upsert(..., {onConflict, ignoreDuplicates: true})
   aus MosqueDetector.tsx, nur als rohem REST-Aufruf: on_conflict in der
   Query, "resolution=ignore-duplicates" im Prefer-Header statt des
   supabase-js-Parameters. */
private func insertMosqueVisit(userId: String, prayerName: String, date: String, accessToken: String) async throws -> Bool {
    var components = URLComponents(string: "\(SupabaseConfig.baseURL)/rest/v1/mosque_visits")!
    components.queryItems = [URLQueryItem(name: "on_conflict", value: "user_id,prayer_name,visit_date")]
    var request = URLRequest(url: components.url!)
    request.httpMethod = "POST"
    request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
    request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("return=minimal,resolution=ignore-duplicates", forHTTPHeaderField: "Prefer")
    let body: [String: Any] = ["user_id": userId, "prayer_name": prayerName, "visit_date": date]
    request.httpBody = try JSONSerialization.data(withJSONObject: body)
    let (_, response) = try await URLSession.shared.data(for: request)
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    return status == 201 || status == 200 || status == 204
}

private func notifyAutoArrival(prayerName: String) {
    let content = UNMutableNotificationContent()
    content.title = "In der Statistik erfasst ✅"
    content.body = "\(prayerName) wurde automatisch eingetragen."
    content.sound = .default
    UNUserNotificationCenter.current().add(
        UNNotificationRequest(identifier: "mosque-auto-\(Date().timeIntervalSince1970)", content: content, trigger: nil),
        withCompletionHandler: nil
    )
}

private func notifyNeedsLogin() {
    let content = UNMutableNotificationContent()
    content.title = "Automatische Erfassung pausiert"
    content.body = "Bitte einmal die App öffnen und anmelden, dann geht's automatisch weiter."
    content.sound = .default
    UNUserNotificationCenter.current().add(
        UNNotificationRequest(identifier: "mosque-needslogin-\(Date().timeIntervalSince1970)", content: content, trigger: nil),
        withCompletionHandler: nil
    )
}

/* Haupt-Ablauf, ausgeloest von Regionseintritt oder signifikantem
   Standort-Update (siehe MosqueGeofenceManager) - komplett ohne dass die
   App geoeffnet werden muss. Background-Task-Assertion, weil mehrere
   sequenzielle Netzwerk-Aufrufe noetig sind und iOS einen frisch fuer
   ein Standort-Ereignis gestarteten Prozess sonst mittendrin wieder
   einschlafen lassen koennte. */
private func attemptAutomaticArrivalLogging() {
    var bgTask: UIBackgroundTaskIdentifier = .invalid
    bgTask = UIApplication.shared.beginBackgroundTask(withName: "mosque-arrival") {
        if bgTask != .invalid {
            UIApplication.shared.endBackgroundTask(bgTask)
            bgTask = .invalid
        }
    }

    Task {
        defer {
            if bgTask != .invalid {
                UIApplication.shared.endBackgroundTask(bgTask)
                bgTask = .invalid
            }
        }

        guard let session = await SupabaseAuthRefresh.validSession() else {
            notifyNeedsLogin()
            return
        }

        do {
            guard let prayer = try await fetchActivePrayer(accessToken: session.accessToken) else {
                return // Gerade kein Gebet in Reichweite - nichts zu tun, keine Benachrichtigung noetig.
            }
            let date = isoDateBerlin(Date())

            if try await hasExistingVisit(userId: session.userId, prayerName: prayer.name, date: date, accessToken: session.accessToken) {
                return
            }
            if try await hasExistingRide(driverId: session.userId, prayerNameLower: prayer.name.lowercased(), date: date, accessToken: session.accessToken) {
                return
            }

            if try await insertMosqueVisit(userId: session.userId, prayerName: prayer.name, date: date, accessToken: session.accessToken) {
                notifyAutoArrival(prayerName: prayer.name)
            }
        } catch {
            // Netzwerkfehler o.ae. - still scheitern, der naechste
            // Standort-Trigger (Region oder signifikantes Update) kann es
            // erneut versuchen, ohne den Nutzer mit Fehlermeldungen zu stoeren.
        }
    }
}
