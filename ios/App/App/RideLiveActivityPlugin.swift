import Capacitor
import ActivityKit

/* Startet/aktualisiert/beendet die Live Activity (Dynamic Island +
   Sperrbildschirm) fuer eine laufende Fahrt - fuer Fahrer UND Mitfahrer,
   je nach "role"-Parameter. Die eigentliche Standort-/ETA-Berechnung
   bleibt bewusst in JS (dort laeuft watchPosition() bzw. das 10s-Polling
   schon fuer die Live-Karte) - dieses Plugin ist nur die duenne Bruecke
   zu ActivityKit.

   currentActivity ist bewusst "Any?" statt "Activity<RideActivityAttributes>?":
   Activity<T> existiert erst ab iOS 16.2, eine gespeicherte Eigenschaft
   dieses Typs wuerde das Deployment-Target der ganzen Klasse hochziehen.
   Der Cast zurueck passiert jeweils nur innerhalb eines "#available"-Blocks. */
@objc(RideLiveActivityPlugin)
public class RideLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RideLiveActivityPlugin"
    public let jsName = "RideLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    private var currentActivity: Any?

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["started": false, "reason": "unsupported"])
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            call.resolve(["started": false, "reason": "disabled"])
            return
        }

        let role = call.getString("role") ?? "passenger"
        let prayerName = call.getString("prayerName") ?? ""
        let rideId = call.getString("rideId") ?? ""
        let statusText = call.getString("statusText") ?? ""
        let etaMinutes = call.getInt("etaMinutes") ?? 0
        let stage = call.getInt("stage") ?? 0
        let passengerCount = call.getInt("passengerCount")

        // Falls von einer vorherigen Fahrt noch eine Activity offen war (z.B.
        // App wurde zwischendurch beendet, ohne end() aufzurufen) - vor dem
        // Start der neuen aufraeumen, sonst blieben zwei Banner sichtbar.
        if let existing = currentActivity as? Activity<RideActivityAttributes> {
            Task { await existing.end(nil, dismissalPolicy: .immediate) }
            currentActivity = nil
        }

        let attributes = RideActivityAttributes(role: role, prayerName: prayerName, rideId: rideId)
        let state = RideActivityAttributes.ContentState(
            statusText: statusText,
            etaMinutes: etaMinutes,
            stage: stage,
            passengerCount: passengerCount
        )

        do {
            let activity = try Activity<RideActivityAttributes>.request(
                attributes: attributes,
                content: .init(state: state, staleDate: nil)
            )
            currentActivity = activity
            call.resolve(["started": true])
        } catch {
            call.resolve(["started": false, "reason": error.localizedDescription])
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let activity = currentActivity as? Activity<RideActivityAttributes> else {
            call.resolve()
            return
        }

        let statusText = call.getString("statusText") ?? ""
        let etaMinutes = call.getInt("etaMinutes") ?? 0
        let stage = call.getInt("stage") ?? 1
        let passengerCount = call.getInt("passengerCount")
        let state = RideActivityAttributes.ContentState(
            statusText: statusText,
            etaMinutes: etaMinutes,
            stage: stage,
            passengerCount: passengerCount
        )

        Task {
            await activity.update(.init(state: state, staleDate: nil))
        }
        call.resolve()
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let activity = currentActivity as? Activity<RideActivityAttributes> else {
            call.resolve()
            return
        }
        currentActivity = nil

        // Optionaler finaler Zustand (z.B. "Angekommen" mit Stage 2) - zeigt
        // ihn kurz an (dismissalPolicy .default laesst das System das kurz
        // sichtbar lassen), statt die Activity sofort kommentarlos verschwinden
        // zu lassen. Ohne Angabe: sofortiges Ausblenden wie bisher.
        let finalStatusText = call.getString("statusText")
        let finalContent: ActivityContent<RideActivityAttributes.ContentState>? = finalStatusText.map { statusText in
            .init(state: .init(
                statusText: statusText,
                etaMinutes: call.getInt("etaMinutes") ?? 0,
                stage: call.getInt("stage") ?? 2,
                passengerCount: call.getInt("passengerCount")
            ), staleDate: nil)
        }

        Task {
            await activity.end(finalContent, dismissalPolicy: finalContent != nil ? .default : .immediate)
        }
        call.resolve()
    }
}
