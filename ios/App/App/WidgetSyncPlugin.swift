import Capacitor
import WidgetKit

/* Bruecke von der Web-App zum Widget: die Extension laeuft als eigener,
   komplett getrennter Prozess und hat keinen Zugriff auf den Zustand der
   Haupt-App. Diese Bruecke spiegelt bei jeder Zikr-Aenderung den
   aktuellen Stand in die geteilte App-Group (SharedSession.swift, von
   beiden Targets genutzt) und stoesst danach einen Reload der Widget-
   Timelines an, damit die Anzeige sofort nachzieht statt erst beim
   naechsten planmaessigen Update. */
@objc(WidgetSyncPlugin)
public class WidgetSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetSyncPlugin"
    public let jsName = "WidgetSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setZikrCounts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "debugStatus", returnType: CAPPluginReturnPromise),
    ]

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

    /* Nur zur Fehlersuche: liest die geteilte App-Group zurueck, damit man
       in der App sehen kann, ob die Freigabe zum Widget ueberhaupt
       funktioniert - ohne das muesste man blind raten, ob das Schreiben
       oder das Lesen (Widget-Seite) das Problem ist. */
    @objc func debugStatus(_ call: CAPPluginCall) {
        let zikr = SharedZikr.load()
        let appGroupReachable = UserDefaults(suiteName: appGroupId) != nil
        call.resolve([
            "appGroupReachable": appGroupReachable,
            "hasSharedZikr": zikr != nil,
            "zikrDateKey": zikr?.dateKey ?? "",
        ])
    }
}
