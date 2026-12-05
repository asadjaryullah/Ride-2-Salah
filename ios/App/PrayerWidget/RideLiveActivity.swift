import ActivityKit
import WidgetKit
import SwiftUI

// Eigene Konstanten statt der "private let" Marken-Farben aus PrayerWidget.swift -
// die sind file-private und in dieser Datei nicht sichtbar (gleiche Werte).
private let brandGold = Color(red: 0.788, green: 0.635, blue: 0.235)   // #C9A23C
private let brandEmerald = Color(red: 0.231, green: 0.639, blue: 0.463) // #3BA376

// Vereinfachte Kuppel-Silhouette aus dem App-Icon (resources/icon.png) statt
// eines generischen SF-Symbols - per Canvas in einem 0..100-Koordinatenraum
// gezeichnet (Stab + Knauf + Kuppel-Bogen + Sockel-Balken), damit kein
// zusaetzliches Bild-Asset in den Asset-Katalog aufgenommen werden muss.
private struct MosqueDomeIcon: View {
    var color: Color
    var size: CGFloat = 20

    var body: some View {
        Canvas { context, canvasSize in
            let scale = canvasSize.width / 100
            context.transform = CGAffineTransform(scaleX: scale, y: scale)

            var stem = Path()
            stem.move(to: CGPoint(x: 50, y: 6))
            stem.addLine(to: CGPoint(x: 50, y: 20))
            context.stroke(stem, with: .color(color), lineWidth: 4)

            context.fill(Path(ellipseIn: CGRect(x: 46, y: 1, width: 8, height: 8)), with: .color(color))

            var dome = Path()
            dome.move(to: CGPoint(x: 26, y: 58))
            dome.addCurve(to: CGPoint(x: 74, y: 58), control1: CGPoint(x: 26, y: 28), control2: CGPoint(x: 74, y: 28))
            dome.closeSubpath()
            context.fill(dome, with: .color(color))

            context.fill(Path(roundedRect: CGRect(x: 24, y: 58, width: 52, height: 5), cornerRadius: 1), with: .color(color))
        }
        .frame(width: size, height: size)
    }
}

// Fortschrittsbalken (Start -> Moschee) statt reinem Text - auf einen Blick
// erkennbar, wie weit die Fahrt schon ist, nicht nur die Minutenzahl.
private struct JourneyProgressBar: View {
    var progress: Double

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.14))
                Capsule()
                    .fill(LinearGradient(colors: [brandGold, brandEmerald], startPoint: .leading, endPoint: .trailing))
                    .frame(width: geo.size.width * CGFloat(min(max(progress, 0), 1)))
            }
        }
        .frame(height: 5)
    }
}

@available(iOS 16.1, *)
struct RideLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RideActivityAttributes.self) { context in
            lockScreenView(context: context)
                .activityBackgroundTint(Color(uiColor: .systemBackground))
                .activitySystemActionForegroundColor(brandEmerald)
                .widgetURL(deepLinkURL(for: context.attributes))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    MosqueDomeIcon(color: brandGold, size: 20)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text("\(context.state.etaMinutes)")
                            .font(.system(size: 22, weight: .bold, design: .rounded))
                        Text("Min.")
                            .font(.system(size: 11))
                            .foregroundStyle(.secondary)
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.state.statusText)
                        .font(.system(size: 13, weight: .medium))
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        JourneyProgressBar(progress: context.state.progress)
                        HStack {
                            Text(context.attributes.prayerName)
                                .font(.system(size: 12))
                                .foregroundStyle(.secondary)
                            if context.attributes.role == "driver", let count = context.state.passengerCount {
                                Spacer()
                                Text("\(count) Mitfahrer")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(brandGold)
                            }
                        }
                    }
                }
            } compactLeading: {
                MosqueDomeIcon(color: brandGold, size: 16)
            } compactTrailing: {
                Text("\(context.state.etaMinutes)m")
                    .font(.system(size: 13, weight: .semibold, design: .rounded))
            } minimal: {
                MosqueDomeIcon(color: brandGold, size: 16)
            }
        }
    }

    @ViewBuilder
    private func lockScreenView(context: ActivityViewContext<RideActivityAttributes>) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 14) {
                ZStack {
                    Circle().fill(brandGold.opacity(0.12)).frame(width: 44, height: 44)
                    MosqueDomeIcon(color: brandGold, size: 22)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.state.statusText)
                        .font(.system(size: 15, weight: .semibold))
                    Text("\(context.attributes.prayerName) · noch \(context.state.etaMinutes) Min.")
                        .font(.system(size: 13))
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if context.attributes.role == "driver", let count = context.state.passengerCount {
                    VStack(spacing: 0) {
                        Text("\(count)")
                            .font(.system(size: 20, weight: .bold, design: .rounded))
                            .foregroundStyle(brandGold)
                        Text("Mitfahrer")
                            .font(.system(size: 10))
                            .foregroundStyle(.secondary)
                    }
                }
            }
            JourneyProgressBar(progress: context.state.progress)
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
