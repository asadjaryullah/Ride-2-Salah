import ActivityKit
import WidgetKit
import SwiftUI

// Eigene Konstanten statt der "private let" Marken-Farben aus PrayerWidget.swift -
// die sind file-private und in dieser Datei nicht sichtbar (gleiche Werte).
private let brandGold = Color(red: 0.788, green: 0.635, blue: 0.235)   // #C9A23C
private let brandEmerald = Color(red: 0.231, green: 0.639, blue: 0.463) // #3BA376

// Vereinfachte Silhouette des echten Bashier-Moschee-Logos (zwei Minarette +
// Kuppel + Mondsichel, Berge/Fenster/Tuer/Schriftzug weggelassen - bei
// Icon-Groesse nur noch ein Fleck) - als Canvas statt Image-Asset, damit kein
// zusaetzliches Bild in den Asset-Katalog aufgenommen werden muss. Koordinaten
// per Mockup mit dem Nutzer abgestimmt.
private struct MosqueIcon: View {
    var color: Color
    var size: CGFloat = 20

    var body: some View {
        Canvas { context, canvasSize in
            let scale = canvasSize.width / 100
            context.transform = CGAffineTransform(scaleX: scale, y: scale)

            func fill(_ path: Path) { context.fill(path, with: .color(color)) }

            fill(Path(CGRect(x: 22, y: 44, width: 7, height: 34)))
            var leftCap = Path()
            leftCap.move(to: CGPoint(x: 22, y: 44))
            leftCap.addLine(to: CGPoint(x: 25.5, y: 32))
            leftCap.addLine(to: CGPoint(x: 29, y: 44))
            leftCap.closeSubpath()
            fill(leftCap)

            fill(Path(CGRect(x: 71, y: 44, width: 7, height: 34)))
            var rightCap = Path()
            rightCap.move(to: CGPoint(x: 71, y: 44))
            rightCap.addLine(to: CGPoint(x: 74.5, y: 32))
            rightCap.addLine(to: CGPoint(x: 78, y: 44))
            rightCap.closeSubpath()
            fill(rightCap)

            fill(Path(CGRect(x: 35, y: 66, width: 30, height: 13)))

            var dome = Path()
            dome.move(to: CGPoint(x: 35, y: 66))
            dome.addCurve(to: CGPoint(x: 65, y: 66), control1: CGPoint(x: 35, y: 42), control2: CGPoint(x: 65, y: 42))
            dome.closeSubpath()
            fill(dome)

            var crescent = Path()
            crescent.move(to: CGPoint(x: 50, y: 26))
            crescent.addCurve(to: CGPoint(x: 50, y: 42), control1: CGPoint(x: 46.5, y: 26), control2: CGPoint(x: 43.5, y: 29.3))
            crescent.addCurve(to: CGPoint(x: 50, y: 26), control1: CGPoint(x: 47.8, y: 40.3), control2: CGPoint(x: 46.3, y: 30.6))
            crescent.closeSubpath()
            fill(crescent)
        }
        .frame(width: size, height: size)
    }
}

// Status-Schritte statt durchgehendem Fortschrittsbalken (Uber-/Lieferando-
// Stil) - stage: 0 = Gestartet, 1 = Unterwegs, 2 = Angekommen. Verbindungs-
// linien werden als eigene, flexible Elemente ZWISCHEN den drei Spalten
// eingefuegt (nicht als Offset-Trick innerhalb einer Spalte) - robuster,
// weil jede Spalte so ihre tatsaechliche eigene Breite behaelt.
private struct StageStepper: View {
    var stage: Int
    var dark: Bool // true = auf hellem Sperrbildschirm-Karte, false = auf schwarzer Dynamic Island
    var labels: (String, String, String)
    var compact: Bool = false

    private var lineInactive: Color { dark ? Color(white: 0.89) : Color.white.opacity(0.18) }
    private var dotSize: CGFloat { compact ? 16 : 20 }
    private var checkSize: CGFloat { compact ? 9 : 11 }

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            stepColumn(index: 0, label: labels.0)
            connector(active: stage > 0)
            stepColumn(index: 1, label: labels.1)
            connector(active: stage > 1)
            stepColumn(index: 2, label: labels.2)
        }
    }

    @ViewBuilder
    private func stepColumn(index: Int, label: String) -> some View {
        VStack(spacing: compact ? 5 : 6) {
            dot(index: index)
            Text(label)
                .font(.system(size: compact ? 9 : 10, weight: .semibold))
                .foregroundStyle(stage == index ? (dark ? Color(white: 0.08) : .white) : (dark ? Color(white: 0.62) : .white.opacity(0.4)))
        }
    }

    @ViewBuilder
    private func connector(active: Bool) -> some View {
        Rectangle()
            .fill(active ? brandEmerald : lineInactive)
            .frame(height: 2)
            .padding(.top, dotSize / 2 - 1)
            .frame(maxWidth: .infinity, alignment: .top)
    }

    @ViewBuilder
    private func dot(index: Int) -> some View {
        if stage > index {
            Circle()
                .fill(brandEmerald)
                .frame(width: dotSize, height: dotSize)
                .overlay(
                    Image(systemName: "checkmark")
                        .font(.system(size: checkSize, weight: .bold))
                        .foregroundStyle(.white)
                )
        } else if stage == index {
            Circle()
                .fill(dark ? Color.white : Color.black)
                .frame(width: dotSize, height: dotSize)
                .overlay(Circle().stroke(brandEmerald, lineWidth: 2.5))
        } else {
            Circle()
                .fill(dark ? Color.white : Color.black)
                .frame(width: dotSize, height: dotSize)
                .overlay(Circle().stroke(lineInactive, lineWidth: 2))
        }
    }
}

// Fahrer soll das Gebet, zu dem er faehrt, "ueber allem" sehen (Nutzer-
// Wunsch), Mitfahrer dagegen zuerst den Fahrer-Status - daher rollen-
// abhaengige Kopf-/Unterzeile statt einer einzigen statusText-Zeile.
@available(iOS 16.2, *)
private func liveActivityHeadline(_ context: ActivityViewContext<RideActivityAttributes>) -> String {
    context.attributes.role == "driver" ? context.attributes.prayerName : context.state.statusText
}

@available(iOS 16.2, *)
private func liveActivitySubtitle(_ context: ActivityViewContext<RideActivityAttributes>) -> String {
    if context.attributes.role == "driver" {
        let count = context.state.passengerCount ?? 0
        return count > 0 ? "\(context.state.statusText) · \(count) Mitfahrer" : context.state.statusText
    }
    return context.attributes.prayerName
}

// Fahrer kommt selbst an (braucht keine "Ankunft"-Einordnung), Mitfahrer
// wartet auf jemand anderen - deshalb nur dort "bis Ankunft" dazu.
@available(iOS 16.2, *)
private func etaUnitLabel(_ context: ActivityViewContext<RideActivityAttributes>) -> String {
    context.attributes.role == "passenger" ? "Min. bis Ankunft" : "Min."
}

@available(iOS 16.2, *)
struct RideLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RideActivityAttributes.self) { context in
            lockScreenView(context: context)
                // Helle Karte wie bei Uber/Lieferando, bewusst nicht die
                // dunklen App-eigenen Farben - maximale Lesbarkeit auf jedem
                // Sperrbildschirm-Hintergrund, unabhaengig vom Geraete-Theme.
                .activityBackgroundTint(.white)
                .activitySystemActionForegroundColor(.black)
                .widgetURL(deepLinkURL(for: context.attributes))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    MosqueIcon(color: .white, size: 22)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text("\(context.state.etaMinutes)")
                            .font(.system(size: 20, weight: .bold, design: .rounded))
                            .foregroundStyle(.white)
                        Text(etaUnitLabel(context))
                            .font(.system(size: 9, weight: .semibold))
                            .textCase(.uppercase)
                            .foregroundStyle(.white.opacity(0.45))
                            .multilineTextAlignment(.trailing)
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 1) {
                        Text(liveActivityHeadline(context))
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        Text(liveActivitySubtitle(context))
                            .font(.system(size: 10, weight: .medium))
                            .foregroundStyle(.white.opacity(0.55))
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    StageStepper(
                        stage: context.state.stage,
                        dark: false,
                        labels: ("Start", "Unterwegs", "Ziel"),
                        compact: true
                    )
                    .padding(.top, 6)
                }
            } compactLeading: {
                MosqueIcon(color: .white, size: 16)
            } compactTrailing: {
                Text("\(context.state.etaMinutes) min")
                    .font(.system(size: 13, weight: .semibold, design: .rounded))
                    .foregroundStyle(.white)
            } minimal: {
                MosqueIcon(color: .white, size: 16)
            }
        }
    }

    @ViewBuilder
    private func lockScreenView(context: ActivityViewContext<RideActivityAttributes>) -> some View {
        VStack(spacing: 16) {
            HStack(spacing: 12) {
                ZStack {
                    Circle().fill(brandGold).frame(width: 40, height: 40)
                    MosqueIcon(color: .white, size: 20)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(liveActivityHeadline(context))
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(Color(white: 0.08))
                    Text(liveActivitySubtitle(context))
                        .font(.system(size: 12))
                        .foregroundStyle(Color(white: 0.47))
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 0) {
                    Text("\(context.state.etaMinutes)")
                        .font(.system(size: 26, weight: .heavy, design: .rounded))
                        .foregroundStyle(Color(white: 0.08))
                    Text(etaUnitLabel(context))
                        .font(.system(size: 10, weight: .semibold))
                        .textCase(.uppercase)
                        .foregroundStyle(Color(white: 0.6))
                        .multilineTextAlignment(.trailing)
                }
            }

            StageStepper(
                stage: context.state.stage,
                dark: true,
                labels: ("Gestartet", "Unterwegs", "Angekommen")
            )
        }
        .padding(16)
    }

    // Tippen auf die Live Activity (Sperrbildschirm wie Dynamic Island) oeffnet
    // direkt das passende Dashboard statt nur die App allgemein - gleiches
    // Schema wie die bestehenden app.ride2salah.mobile://-Deep-Links
    // (siehe DeepLinkHandler.tsx).
    private func deepLinkURL(for attributes: RideActivityAttributes) -> URL? {
        if attributes.role == "driver" {
            return URL(string: "app.ride2salah.mobile://ride-driver")
        }
        return URL(string: "app.ride2salah.mobile://ride-passenger?rideId=\(attributes.rideId)")
    }
}
