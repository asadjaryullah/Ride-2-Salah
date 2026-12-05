import ActivityKit

/* Gemeinsame Datenstruktur fuer die Live Activity (Dynamic Island +
   Sperrbildschirm) einer laufenden Fahrt - von der Haupt-App (startet/
   aktualisiert/beendet ueber RideLiveActivityPlugin.swift) UND der
   Widget-Extension (zeichnet sie ueber RideLiveActivity.swift) genutzt.

   @available noetig, weil ActivityAttributes selbst erst ab iOS 16.2
   existiert - das Deployment-Target der App bleibt 15.0, Live Activities
   sind nur ein optionaler Zusatz auf neueren Geraeten (siehe Plugin fuer
   die Verfuegbarkeits-Pruefung zur Laufzeit). */
@available(iOS 16.2, *)
struct RideActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var statusText: String
        var etaMinutes: Int
        // 0 = Gestartet, 1 = Unterwegs, 2 = Angekommen - diskrete Status-
        // Schritte statt eines durchgehenden Fortschrittsbalkens (Uber-/
        // Lieferando-Stil, von Nutzer ausdruecklich so gewuenscht).
        var stage: Int
        // Nur fuer die Fahrer-Rolle gefuellt (Anzahl aktuell zugesagter Mitfahrer).
        var passengerCount: Int?
    }

    // "driver" oder "passenger" - steuert, welche Ansicht RideLiveActivity.swift zeigt.
    var role: String
    var prayerName: String
    // Fuer den Tipp-Ziel-Deep-Link (DeepLinkHandler.tsx) - welche Fahrt genau.
    var rideId: String
}
