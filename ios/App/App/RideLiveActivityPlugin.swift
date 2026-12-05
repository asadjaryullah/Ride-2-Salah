import Capacitor
import ActivityKit

/* Startet/aktualisiert/beendet die Live Activity (Dynamic Island +
   Sperrbildschirm) fuer eine laufende Fahrt - fuer Fahrer UND Mitfahrer,
   je nach "role"-Parameter. Die eigentliche Standort-/ETA-Berechnung
   bleibt bewusst in JS (dort laeuft watchPosition() bzw. das 10s-Polling
   schon fuer die Live-Karte) - dieses Plugin ist nur die duenne Bruecke
   zu ActivityKit.

   currentActivity ist bewusst "Any?" statt "Activity<RideActivityAttributes>?":
   Activity<T> existiert erst ab iOS 16.1, eine gespeicherte Eigenschaft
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
        guard #available(iOS 16.1, *) else {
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
        let progress = call.getDouble("progress") ?? 0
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
            progress: progress,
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
        guard #available(iOS 16.1, *), let activity = currentActivity as? Activity<RideActivityAttributes> else {
            call.resolve()
            return
        }

        let statusText = call.getString("statusText") ?? ""
        let etaMinutes = call.getInt("etaMinutes") ?? 0
        let progress = call.getDouble("progress") ?? 0
        let passengerCount = call.getInt("passengerCount")
        let state = RideActivityAttributes.ContentState(
            statusText: statusText,
            etaMinutes: etaMinutes,
            progress: progress,
            passengerCount: passengerCount
        )

        Task {
            await activity.update(.init(state: state, staleDate: nil))
        }
        call.resolve()
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.1, *), let activity = currentActivity as? Activity<RideActivityAttributes> else {
            call.resolve()
            return
        }
        currentActivity = nil
        Task {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        call.resolve()
    }
}
