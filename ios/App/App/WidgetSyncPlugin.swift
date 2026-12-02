import Capacitor
import WidgetKit

/* Bruecke von der Web-App zum Widget UND zur Geofencing-Erkennung: beide
   laufen als eigener, komplett getrennter Prozess und haben keinen
   Zugriff auf den Login-Zustand der Haupt-App. Diese Bruecke spiegelt
   bei jeder Session-/Zikr-Aenderung den aktuellen Stand in die geteilte
   Keychain/App-Group (SharedSession.swift, von allen Targets genutzt)
   und stoesst danach einen Reload der Widget-Timelines an, damit die
   Anzeige sofort nachzieht statt erst beim naechsten planmaessigen
   Update. Die Session wird vom MosqueGeofencePlugin gebraucht, um bei
   einer automatisch erkannten Ankunft die Statistik OHNE Oeffnen der
   App eintragen zu koennen. */
@objc(WidgetSyncPlugin)
public class WidgetSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetSyncPlugin"
    public let jsName = "WidgetSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setZikrCounts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "debugStatus", returnType: CAPPluginReturnPromise),
    ]

    @objc func setSession(_ call: CAPPluginCall) {
        guard
            let accessToken = call.getString("accessToken"),
            let refreshToken = call.getString("refreshToken"),
            let userId = call.getString("userId")
        else {
            call.reject("accessToken, refreshToken und userId sind erforderlich")
            return
        }
        let expiresAt = call.getDouble("expiresAt") ?? (Date().timeIntervalSince1970 + 3600)

        let status = SharedSession.save(SharedAuthSession(
            accessToken: accessToken,
            refreshToken: refreshToken,
            expiresAt: expiresAt,
            userId: userId
        ))
        if status == errSecSuccess {
            call.resolve()
        } else {
            // Trotzdem resolve() statt reject(): ein fehlgeschlagenes Teilen
            // soll den normalen Login-Fluss nicht stoeren - debugStatus()
            // macht den Fehler sichtbar, ohne den Nutzer zu blockieren.
            call.resolve(["keychainStatus": status])
        }
    }

    @objc func clearSession(_ call: CAPPluginCall) {
        SharedSession.clear()
        call.resolve()
    }

    @objc func setZikrCounts(_ call: CAPPluginCall) {
        let counts = SharedZikrCounts(
            zikr1: call.getInt("zikr1") ?? 0,
            zikr2: call.getInt("zikr2") ?? 0,
            zikr3: call.getInt("zikr3") ?? 0,
            dateKey: call.getString("dateKey") ?? ""
        )
        SharedZikr.save(counts)
        WidgetCenter.shared.reloadTimelines(ofKind: "PrayerWidget")
        call.resolve()
    }

    /* Nur zur Fehlersuche: liest die geteilte Keychain/App-Group zurueck,
       damit man in der App sehen kann, ob die Freigabe ueberhaupt
       funktioniert - ohne das muesste man blind raten, ob das Schreiben
       oder das Lesen (Hintergrund-Seite) das Problem ist. */
    @objc func debugStatus(_ call: CAPPluginCall) {
        let session = SharedSession.load()
        let zikr = SharedZikr.load()
        let appGroupReachable = UserDefaults(suiteName: appGroupId) != nil
        call.resolve([
            "appGroupReachable": appGroupReachable,
            "hasSharedSession": session != nil,
            "sessionUserId": session?.userId ?? "",
            "sessionExpiresAt": session?.expiresAt ?? 0,
            "hasSharedZikr": zikr != nil,
            "zikrDateKey": zikr?.dateKey ?? "",
        ])
    }
}
