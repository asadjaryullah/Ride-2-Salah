import Foundation

/* Wird von BEIDEN Targets genutzt (Haupt-App schreibt, Widget-Extension
   liest) - deshalb als eine gemeinsame Datei gefuehrt statt zweimal
   aehnlichen Code zu pflegen. Die App-Gruppe (App Group) teilt einen
   Speicherbereich (UserDefaults) zwischen beiden Prozessen. */

let appGroupId = "group.app.ride2salah.mobile"

/* Eine Quelle fuer die Supabase-Projektdaten statt doppelter Konstanten in
   PrayerWidget.swift und hier - beide Targets kompilieren diese Datei. */
enum SupabaseConfig {
    static let baseURL = "https://kaqzhlmrftlksivvjvkh.supabase.co"
    static let anonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImthcXpobG1yZnRsa3NpdnZqdmtoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE5Nzc1NzUsImV4cCI6MjA3NzU1MzU3NX0.nynrRnF0FfG9v5EdkP3IWhdgyegVlFtb0sFzo_H9AVo"
}

/* Zikr-Zaehler: unkritische, nicht-geheime Zahlen - normales App-Group-
   UserDefaults reicht. Wird von der App bei jeder Aenderung geschrieben,
   das Widget liest nur. */
struct SharedZikrCounts: Codable {
    let zikr1: Int
    let zikr2: Int
    let zikr3: Int
    let dateKey: String // "YYYY-MM-DD" (Europe/Berlin) - fuer Tagesabgleich
}

enum SharedZikr {
    private static let storageKey = "zikr_counts_today"

    static func save(_ counts: SharedZikrCounts) {
        guard let data = try? JSONEncoder().encode(counts) else { return }
        UserDefaults(suiteName: appGroupId)?.set(data, forKey: storageKey)
    }

    static func load() -> SharedZikrCounts? {
        guard let data = UserDefaults(suiteName: appGroupId)?.data(forKey: storageKey) else { return nil }
        return try? JSONDecoder().decode(SharedZikrCounts.self, from: data)
    }
}
