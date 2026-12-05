import WidgetKit
import SwiftUI

/* Holt die Gebetszeiten direkt per REST von Supabase (anon-Schluessel,
   oeffentliche Leserechte - siehe Migration "allow_anon_select_prayer_times").
   Oeffentliche Information, deshalb bewusst ohne Login. "Fahrt anbieten"
   im Widget oeffnet nur per Deep-Link die /fahrt-Seite der App (siehe
   PrayerWidgetEntryView unten), braucht also keinen eigenen Token. */

private let prayerTimesURL = URL(string: "\(SupabaseConfig.baseURL)/rest/v1/prayer_times?select=id,name,time&order=sort_order")!

private struct PrayerTimeRow: Decodable {
    let id: String
    let name: String
    let time: String // "HH:mm"
}

/* Einfache, klar erkennbare SF-Symbole statt Kalligraphie - auf dem Lock
   Screen sowieso einfarbig, auf dem Home-Screen-Dashboard in Markenfarbe. */
func prayerIconName(for id: String) -> String {
    switch id {
    case "fajr": return "sunrise.fill"
    case "dhuhr": return "sun.max.fill"
    case "asr": return "sun.min.fill"
    case "maghrib": return "sunset.fill"
    case "isha": return "moon.stars.fill"
    default: return "clock.fill"
    }
}

struct PrayerSlot {
    let id: String
    let name: String
    let time: String
    let occurrence: Date
}

struct PrayerEntry: TimelineEntry {
    let date: Date
    let prayerName: String
    let prayerDate: Date
    let nextPrayerId: String
    let allPrayers: [PrayerSlot] // sortiert, alle 5 mit ihrem naechsten Eintreffzeitpunkt
    let zikr: SharedZikrCounts?
}

func berlinCalendar() -> Calendar {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(identifier: "Europe/Berlin") ?? .current
    return cal
}

/* Baut aus "HH:mm" den naechsten Zeitpunkt in der Zukunft (heute, oder
   morgen fruehe, falls das Gebet heute schon vorbei ist). */
func nextOccurrence(ofTime time: String, after reference: Date, calendar: Calendar) -> Date? {
    let parts = time.split(separator: ":").compactMap { Int($0) }
    guard parts.count == 2 else { return nil }
    var comps = calendar.dateComponents([.year, .month, .day], from: reference)
    comps.hour = parts[0]
    comps.minute = parts[1]
    comps.second = 0
    guard let candidate = calendar.date(from: comps) else { return nil }
    if candidate > reference { return candidate }
    return calendar.date(byAdding: .day, value: 1, to: candidate)
}

func fetchPrayerSlots() async throws -> [PrayerSlot] {
    let now = Date()
    let calendar = berlinCalendar()

    var request = URLRequest(url: prayerTimesURL)
    request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
    request.setValue("Bearer \(SupabaseConfig.anonKey)", forHTTPHeaderField: "Authorization")

    let (data, _) = try await URLSession.shared.data(for: request)
    let rows = try JSONDecoder().decode([PrayerTimeRow].self, from: data)

    var slots: [PrayerSlot] = []
    for row in rows {
        guard let occurrence = nextOccurrence(ofTime: row.time, after: now, calendar: calendar) else { continue }
        slots.append(PrayerSlot(id: row.id, name: row.name, time: row.time, occurrence: occurrence))
    }
    return slots
}

private func fetchPrayerEntry() async -> PrayerEntry {
    let now = Date()
    let calendar = berlinCalendar()
    let fallbackDate = calendar.date(byAdding: .hour, value: 1, to: now) ?? now
    let zikr = SharedZikr.load()
    let fallback = PrayerEntry(
        date: now, prayerName: "Gebet", prayerDate: fallbackDate,
        nextPrayerId: "", allPrayers: [], zikr: zikr
    )

    do {
        let slots = try await fetchPrayerSlots()
        guard let next = slots.min(by: { $0.occurrence < $1.occurrence }) else { return fallback }

        return PrayerEntry(
            date: now, prayerName: next.name, prayerDate: next.occurrence,
            nextPrayerId: next.id, allPrayers: slots, zikr: zikr
        )
    } catch {
        return fallback
    }
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> PrayerEntry {
        PrayerEntry(
            date: Date(), prayerName: "Dhuhr", prayerDate: Date().addingTimeInterval(3600),
            nextPrayerId: "dhuhr", allPrayers: [], zikr: nil
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (PrayerEntry) -> Void) {
        Task {
            completion(await fetchPrayerEntry())
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PrayerEntry>) -> Void) {
        Task {
            let entry = await fetchPrayerEntry()
            // Neu laden, sobald das angezeigte Gebet erreicht ist - zeigt dann
            // automatisch das jeweils naechste. Zusaetzliche Sicherheits-
            // Aktualisierung nach spaetestens 30 Minuten, falls der
            // Netzwerk-Request einmal fehlschlug und der Fallback-Wert steht.
            let safetyReload = Date().addingTimeInterval(30 * 60)
            let reloadDate = min(entry.prayerDate, safetyReload)
            completion(Timeline(entries: [entry], policy: .after(reloadDate)))
        }
    }
}

struct PrayerWidgetEntryView: View {
    var entry: Provider.Entry
    @Environment(\.widgetFamily) var family

    var body: some View {
        switch family {
        case .accessoryInline:
            Text("\(entry.prayerName) \(entry.prayerDate, style: .time)")

        case .accessoryCircular:
            VStack(spacing: 1) {
                Image(systemName: prayerIconName(for: entry.nextPrayerId))
                    .font(.system(size: 13))
                Text(entry.prayerName.prefix(3))
                    .font(.system(size: 9, weight: .semibold))
                    .textCase(.uppercase)
                    .lineLimit(1)
                Text(entry.prayerDate, style: .time)
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }

        case .accessoryRectangular:
            // Alle 5 Gebete auf einen Blick - sehr wenig Platz, deshalb Icon +
            // abgekuerzter Name + Uhrzeit pro Spalte, das naechste Gebet
            // hervorgehoben.
            HStack(spacing: 5) {
                ForEach(entry.allPrayers, id: \.id) { slot in
                    VStack(spacing: 1) {
                        Image(systemName: prayerIconName(for: slot.id))
                            .font(.system(size: 10))
                        Text(slot.name.prefix(3))
                            .font(.system(size: 7, weight: .semibold))
                            .textCase(.uppercase)
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                        Text(slot.time)
                            .font(.system(size: 7, weight: .semibold, design: .rounded))
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                    }
                    .opacity(slot.id == entry.nextPrayerId ? 1.0 : 0.55)
                }
            }

        case .systemMedium:
            HStack(spacing: 16) {
                Image(systemName: prayerIconName(for: entry.nextPrayerId))
                    .font(.system(size: 34))
                    .foregroundStyle(brandGold)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Nächstes Gebet")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(entry.prayerName)
                        .font(.title2).bold()
                    Text(entry.prayerDate, style: .time)
                        .font(.title3)
                        .foregroundStyle(brandGold)
                }
                Spacer()
                if entry.zikr != nil {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("Zikr heute")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Text("\(Int(zikrPercent(for: entry.zikr)))%")
                            .font(.title2.weight(.bold))
                            .foregroundStyle(brandEmerald)
                    }
                    .padding(.leading, 14)
                    .overlay(alignment: .leading) {
                        Rectangle()
                            .fill(Color.secondary.opacity(0.2))
                            .frame(width: 1)
                    }
                }
            }
            .padding()

        case .systemLarge:
            PrayerDashboardView(entry: entry)

        default: // .systemSmall
            // Gebetsname gross und dominant links, Icon+Uhrzeit kleiner
            // rechts gruppiert - das Icon in einem abgerundeten Badge statt
            // frei schwebend, passend zum Icon-Badge-Stil der restlichen App
            // (z.B. die Kachel-Icons auf der Startseite).
            HStack(alignment: .center, spacing: 8) {
                Text(entry.prayerName)
                    .font(.system(size: 26, weight: .bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                Spacer(minLength: 4)
                VStack(alignment: .trailing, spacing: 4) {
                    Image(systemName: prayerIconName(for: entry.nextPrayerId))
                        .font(.system(size: 14))
                        .foregroundStyle(brandGold)
                        .frame(width: 24, height: 24)
                        .background(brandGold.opacity(0.15), in: RoundedRectangle(cornerRadius: 7))
                    Text(entry.prayerDate, style: .time)
                        .font(.system(size: 12, weight: .semibold, design: .rounded))
                        .foregroundStyle(brandGold)
                        .lineLimit(1)
                }
            }
            .padding(14)
        }
    }
}

/* Markenfarben 1:1 aus globals.css (Dark-Mode-Werte, da das Widget im
   System-Darkmode-Look am meisten getestet wird; SwiftUI-Farben passen
   sich hier bewusst nicht automatisch an den Light-Wert an, weil das
   Widget ohnehin ueberwiegend auf dunklem Homescreen-Hintergrund liegt). */
private let brandGold = Color(red: 0.788, green: 0.635, blue: 0.235)   // #C9A23C
private let brandEmerald = Color(red: 0.231, green: 0.639, blue: 0.463) // #3BA376

/* Von der Dashboard-Ansicht UND dem mittleren Home-Screen-Widget genutzt,
   damit beide denselben Prozentsatz zeigen. */
func zikrPercent(for zikr: SharedZikrCounts?) -> Double {
    guard let z = zikr else { return 0 }
    let targets = [200.0, 100.0, 100.0]
    let counts = [Double(z.zikr1), Double(z.zikr2), Double(z.zikr3)]
    let ratios = zip(counts, targets).map { min($0 / $1, 1.0) }
    return ratios.reduce(0, +) / Double(ratios.count) * 100
}

private struct PrayerDashboardView: View {
    let entry: PrayerEntry
    private var zikrPct: Double { zikrPercent(for: entry.zikr) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Gebetszeiten")
                .font(.caption)
                .fontWeight(.semibold)
                .foregroundStyle(brandGold)

            ForEach(entry.allPrayers, id: \.id) { slot in
                let isNext = slot.id == entry.nextPrayerId
                HStack(spacing: 10) {
                    Image(systemName: prayerIconName(for: slot.id))
                        .font(.system(size: 14))
                        .foregroundStyle(isNext ? brandEmerald : .secondary)
                        .frame(width: 18)
                    Text(slot.name)
                        .font(.subheadline)
                        .fontWeight(isNext ? .bold : .regular)
                    Spacer()
                    Text(slot.time)
                        .font(.subheadline.monospacedDigit())
                        .fontWeight(isNext ? .bold : .regular)
                        .foregroundStyle(isNext ? brandEmerald : .primary)
                }
                .padding(.vertical, isNext ? 4 : 0)
                .padding(.horizontal, isNext ? 8 : 0)
                .background(
                    isNext ? brandEmerald.opacity(0.12) : Color.clear,
                    in: RoundedRectangle(cornerRadius: 8)
                )
            }

            Spacer(minLength: 2)

            if let z = entry.zikr {
                HStack(spacing: 8) {
                    ProgressView(value: zikrPct, total: 100)
                        .tint(brandGold)
                    Text("Zikr \(Int(zikrPct))%")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .fixedSize()
                }
            }

            // Oeffnet per Deep-Link direkt die /fahrt-Seite der App (siehe
            // DeepLinkHandler.tsx) statt eine Hintergrund-Aktion auszufuehren -
            // bewusst .buttonStyle(.plain) statt .borderedProminent: iOS' neuer
            // "Liquid Glass"-Stil machte Knoepfe im Dark Mode komplett weiss
            // und unleserlich, weder .tint() noch .backgroundStyle() konnten
            // das zuverlaessig uebersteuern. Die Fuellung wird deshalb komplett
            // selbst gezeichnet - garantiert dieselbe Farbe auf jedem Geraet/
            // Modus.
            Link(destination: URL(string: "app.ride2salah.mobile://fahrt")!) {
                Label("Fahrt anbieten", systemImage: "car.fill")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 9)
                    .background(brandEmerald, in: RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(14)
    }
}

struct PrayerWidget: Widget {
    let kind: String = "PrayerWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            PrayerWidgetEntryView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Gebetszeiten")
        .description("Naechstes Gebet, alle Gebetszeiten und Zikr-Fortschritt.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

/* Zweites, eigenstaendiges Lock-Screen-Widget NUR fuer .accessoryRectangular
   (eigener "kind", erscheint als eigene Kachel in der Widget-Galerie) - der
   Nutzer will zwei verschiedene breite Lock-Screen-Widgets zur Auswahl
   nebeneinander platzieren koennen: das bestehende PrayerWidget zeigt alle
   5 Gebete, dieses hier nur das naechste, dafuer mit grossem Namen. Nutzt
   dieselbe Provider/PrayerEntry-Datenquelle wie PrayerWidget. */
struct NextPrayerWidgetEntryView: View {
    var entry: Provider.Entry

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Text(entry.prayerName)
                .font(.system(size: 20, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 2) {
                Image(systemName: prayerIconName(for: entry.nextPrayerId))
                    .font(.system(size: 13))
                Text(entry.prayerDate, style: .time)
                    .font(.system(size: 13, weight: .semibold, design: .rounded))
                    .lineLimit(1)
            }
        }
    }
}

struct NextPrayerWidget: Widget {
    let kind: String = "NextPrayerWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            NextPrayerWidgetEntryView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Nächstes Gebet")
        .description("Name des naechsten Gebets, gross, mit Icon und Uhrzeit.")
        .supportedFamilies([.accessoryRectangular])
    }
}

/* Drittes, eigenstaendiges Home-Screen-Widget NUR fuer .systemMedium -
   ergaenzt die bestehenden Widgets (ersetzt keins), eigene Galerie-
   Kachel. Zeigt alle 5 Gebetszeiten nebeneinander (gleicher Aufbau wie
   die Lock-Screen-Variante in PrayerWidgetEntryView/.accessoryRectangular,
   nur groesser/farbig statt monochrom, da Home-Screen-Widgets nicht auf
   Monochrom beschraenkt sind). Nutzt dieselbe Provider/PrayerEntry-
   Datenquelle wie die anderen Widgets. */
struct AllPrayersWidgetEntryView: View {
    var entry: Provider.Entry

    var body: some View {
        HStack(spacing: 8) {
            ForEach(entry.allPrayers, id: \.id) { slot in
                let isNext = slot.id == entry.nextPrayerId
                VStack(spacing: 4) {
                    Image(systemName: prayerIconName(for: slot.id))
                        .font(.system(size: 17))
                        .foregroundStyle(isNext ? brandEmerald : brandGold)
                    Text(slot.name.prefix(3))
                        .font(.system(size: 10, weight: .semibold))
                        .textCase(.uppercase)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    Text(slot.time)
                        .font(.system(size: 13, weight: .bold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, isNext ? 6 : 0)
                .background(
                    isNext ? brandEmerald.opacity(0.12) : Color.clear,
                    in: RoundedRectangle(cornerRadius: 10)
                )
            }
        }
        .padding()
    }
}

struct AllPrayersWidget: Widget {
    let kind: String = "AllPrayersWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            AllPrayersWidgetEntryView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Alle Gebetszeiten")
        .description("Alle 5 Gebetszeiten des Tages auf einen Blick.")
        .supportedFamilies([.systemMedium])
    }
}

@main
struct PrayerWidgetBundle: WidgetBundle {
    var body: some Widget {
        PrayerWidget()
        NextPrayerWidget()
        AllPrayersWidget()
        if #available(iOS 16.1, *) {
            RideLiveActivity()
        }
    }
}
