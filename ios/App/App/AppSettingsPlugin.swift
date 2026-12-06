import Capacitor
import UIKit

/* Springt direkt in die App-eigenen Systemeinstellungen. Gleicher Zweck
   wie das Android-Gegenstueck: einmal abgelehnte Berechtigungen koennen
   nur dort, nicht erneut per App-Dialog, zugelassen werden. */
@objc(AppSettingsPlugin)
public class AppSettingsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppSettingsPlugin"
    public let jsName = "AppSettings"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise)
    ]

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("Could not build settings URL")
                return
            }
            UIApplication.shared.open(url, options: [:]) { success in
                if success {
                    call.resolve()
                } else {
                    call.reject("Could not open settings")
                }
            }
        }
    }

    /* Faerbt die native Flaeche hinter der WKWebView passend zum
       tatsaechlich aktiven Theme der Seite (data-theme in StatusBarManager.
       tsx), statt sie nur UITraitCollection.userInterfaceStyle (System-
       Hell-/Dunkelmodus) folgen zu lassen - beides kann auseinanderlaufen,
       wenn das Theme manuell ueberschrieben wurde (z.B. System dunkel,
       App manuell auf hell gestellt). Ohne diesen Abgleich blieb die
       Flaeche dann faelschlich dunkel/schwarz, sichtbar z.B. beim
       Ueberziehen ueber Seitenanfang/-ende hinaus. */
    @objc func setTheme(_ call: CAPPluginCall) {
        let isDark = call.getString("theme") == "dark"
        let color: UIColor = isDark
            ? UIColor(red: 0x07 / 255, green: 0x07 / 255, blue: 0x0e / 255, alpha: 1)
            : UIColor(red: 0xf5 / 255, green: 0xf0 / 255, blue: 0xe8 / 255, alpha: 1)
        DispatchQueue.main.async {
            self.bridge?.webView?.backgroundColor = color
            self.bridge?.webView?.scrollView.backgroundColor = color
            self.bridge?.viewController?.view.backgroundColor = color
            call.resolve()
        }
    }
}
