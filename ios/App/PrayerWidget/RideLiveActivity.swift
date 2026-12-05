import ActivityKit
import WidgetKit
import SwiftUI

// Eigene Konstanten statt der "private let" Marken-Farben aus PrayerWidget.swift -
// die sind file-private und in dieser Datei nicht sichtbar (gleiche Werte).
private let brandGold = Color(red: 0.788, green: 0.635, blue: 0.235)   // #C9A23C
private let brandEmerald = Color(red: 0.231, green: 0.639, blue: 0.463) // #3BA376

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
                    Image(systemName: "building.columns.fill")
                        .font(.title3)
                        .foregroundStyle(brandEmerald)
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
            } compactLeading: {
                Image(systemName: "building.columns.fill")
                    .foregroundStyle(brandEmerald)
            } compactTrailing: {
                Text("\(context.state.etaMinutes)m")
                    .font(.system(size: 13, weight: .semibold, design: .rounded))
            } minimal: {
                Image(systemName: "building.columns.fill")
                    .foregroundStyle(brandEmerald)
            }
        }
    }

    @ViewBuilder
    private func lockScreenView(context: ActivityViewContext<RideActivityAttributes>) -> some View {
        HStack(spacing: 14) {
            ZStack {
                Circle().fill(brandEmerald.opacity(0.12)).frame(width: 44, height: 44)
                Image(systemName: "building.columns.fill")
                    .font(.system(size: 19))
                    .foregroundStyle(brandEmerald)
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
