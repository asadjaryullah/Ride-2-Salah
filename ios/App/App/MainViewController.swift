import Capacitor
import WebKit

/* Aktiviert die native Wisch-Geste zum Zurueckgehen (vom linken Rand nach
   rechts wischen), die WKWebView eingebaut mitbringt, aber nicht von
   selbst anschaltet. Die App navigiert ueber den Next.js-Router mit
   history.pushState, WKWebView fuehrt diese Eintraege intern in seiner
   eigenen Back/Forward-Liste - die Geste greift darauf direkt zu, inkl.
   der nativen Slide-Animation von Apple selbst, ganz ohne eigenen Code
   dafuer. */
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        /* Ohne eigene Farbe ist die Flaeche hinter der WKWebView (und die
           WKWebView selbst, bevor ihr Inhalt gezeichnet ist) UIKit-Standard-
           Schwarz - sichtbar z.B. kurz waehrend der seitlichen Wisch-
           Uebergaenge (View Transitions, translateX) oder beim Ueberziehen
           ueber Seitenanfang/-ende hinaus. Nur ein helles Hell-Theme-
           Creme als Startwert: das Theme der Seite kann manuell ueber-
           schrieben sein (ThemeSettings) und ist beim App-Start hier noch
           nicht bekannt - an UITraitCollection.userInterfaceStyle (System-
           Hell-/Dunkelmodus) gekoppelt lief das bei System-Dunkelmodus +
           manuell gewaehltem Hell-Theme auseinander (faelschlich schwarz).
           AppSettingsPlugin.setTheme() korrigiert das direkt nach dem
           ersten Laden auf den tatsaechlich aktiven Wert (siehe
           StatusBarManager.tsx). */
        let lightBackground = UIColor(red: 0xf5 / 255, green: 0xf0 / 255, blue: 0xe8 / 255, alpha: 1)
        view.backgroundColor = lightBackground
        webView?.isOpaque = false
        webView?.backgroundColor = lightBackground
        webView?.scrollView.backgroundColor = lightBackground

        webView?.allowsBackForwardNavigationGestures = true

        /* Beim Ueberscrollen (Gummiband-Effekt am Seitenende) wurde die
           native Bottom-Bar unbedienbar - die Bar liegt als eigene, fest
           positionierte UIView neben der WKWebView, aber der native
           Gummiband-Bounce der WKWebView kann waehrend des Zurueckfederns
           kurzzeitig mit deren Touch-Handling kollidieren. Die App hat
           ohnehin ein eigenes Pull-to-Refresh per Pointer-Events
           (PullToRefresh.tsx), das natuerliche Scroll-Bounce wird nirgends
           gebraucht - komplett abschalten behebt die Kollision an der
           Wurzel statt nur Symptome zu kaschieren. */
        webView?.scrollView.bounces = false

        /* Eigene, lokale Plugins (nicht aus einem npm-Paket) landen NICHT von
           selbst in capacitor.config.json's packageClassList - das generiert
           `npx cap sync` ausschliesslich aus den ios/-Ordnern installierter
           npm-Capacitor-Plugins (siehe @capacitor/cli/dist/util/iosplugin.js).
           bridge?.plugin(withName:) fand AppSettingsPlugin/NativeBottomBarPlugin
           deshalb nie - beide liefen nie wirklich, obwohl sie kompiliert und
           verlinkt waren. registerPluginInstance(_:) ist der dafuer vorgesehene
           Weg, eine Plugin-Instanz unabhaengig von dieser Auto-Erkennung
           anzumelden, und funktioniert unabhaengig vom autoRegisterPlugins-Schalter
           (anders als registerPluginType(_:), das dabei ein No-Op waere). */
        let barPlugin = NativeBottomBarPlugin()
        bridge?.registerPluginInstance(barPlugin)
        barPlugin.attach(to: view)

        bridge?.registerPluginInstance(AppSettingsPlugin())
        bridge?.registerPluginInstance(WidgetSyncPlugin())
        // Gleiche Luecke wie oben beschrieben - fehlten hier bisher, obwohl
        // sie kompiliert und verlinkt waren: "plugin is not implemented on
        // ios" beim Aufruf aus JS, obwohl der native Code korrekt war.
        bridge?.registerPluginInstance(MosqueGeofencePlugin())
        bridge?.registerPluginInstance(AppleSignInPlugin())
        bridge?.registerPluginInstance(RideLiveActivityPlugin())
    }

    /* capacitor.config.ts zeigt server.url auf die Live-Vercel-URL statt
       lokal gebaute Dateien zu laden (serverseitiges Rendering/API-Routen
       waeren mit einem statischen Export sonst nicht moeglich) - ganz ohne
       Netz beim App-Start bliebe die WKWebView dadurch sonst leer oder
       zeigt Apples generische Systemfehlerseite. Diese Delegate-Methode
       faengt genau den Verbindungsfehler ab und laedt stattdessen eine
       rein statische, von Next.js unabhaengige Seite aus dem Bundle
       (public/offline-native.html), die per Button einen erneuten
       Versuch der echten URL ausloest. */
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showOfflineFallback(for: error)
    }

    private func showOfflineFallback(for error: Error) {
        let nsError = error as NSError
        guard nsError.domain == NSURLErrorDomain else { return }

        let connectivityCodes: Set<Int> = [
            NSURLErrorNotConnectedToInternet,
            NSURLErrorNetworkConnectionLost,
            NSURLErrorTimedOut,
            NSURLErrorCannotConnectToHost,
            NSURLErrorCannotFindHost,
            NSURLErrorDNSLookupFailed,
            NSURLErrorDataNotAllowed,
        ]
        guard connectivityCodes.contains(nsError.code) else { return }

        guard let publicDir = Bundle.main.url(forResource: "public", withExtension: nil),
              let offlinePage = Bundle.main.url(forResource: "offline-native", withExtension: "html", subdirectory: "public") else {
            return
        }
        webView?.loadFileURL(offlinePage, allowingReadAccessTo: publicDir)
    }
}
