import type { Metadata, Viewport } from "next";
import { Amiri, Plus_Jakarta_Sans, DM_Mono, Noto_Nastaliq_Urdu } from "next/font/google";
import { ViewTransitions } from 'next-view-transitions';
import "./globals.css";

import { Toaster } from "sonner";

// Components
import BottomNav from "@/components/BottomNav";
import MosqueDetector from "@/components/MosqueDetector";
import InstallPrompt from "@/components/InstallPrompt";
import PushManager from "@/components/PushManager";
import NativePushManager from "@/components/NativePushManager";
import DeepLinkHandler from "@/components/DeepLinkHandler";
import HapticFeedback from "@/components/HapticFeedback";
import StatusBarManager from "@/components/StatusBarManager";
import SplashScreenManager from "@/components/SplashScreenManager";
import SwipeNavigator from "@/components/SwipeNavigator";

// Provider
import { AuthProvider } from "@/providers/AuthProvider";

/* ── FONTS ── */
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const amiri = Amiri({
  subsets: ["arabic"],
  weight: ["400", "700"],
  variable: "--font-amiri",
  display: "swap",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
});

const nastalique = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "700"],
  variable: "--font-nastalique",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Ride 2 Salah",
  description: "Gemeinsam zur Moschee",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ride 2 Salah",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // Ohne das rechnet iOS die Safe-Area (Dynamic Island/Notch, Home-
  // Indicator) komplett ausserhalb des WebView-Inhalts - body's
  // background-color deckt dann nur den Bereich darunter ab, und oben
  // scheint der native (weisse) Standard-Hintergrund durch statt der
  // App-Hintergrundfarbe.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)",  color: "#07070e" },
    { media: "(prefers-color-scheme: light)", color: "#f5f0e8" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <ViewTransitions>
    <html lang="de" suppressHydrationWarning>
      <head>
        {/* Dark mode init — runs before hydration to prevent flash */}
        <script dangerouslySetInnerHTML={{ __html: `
          (function(){
            try {
              var t = localStorage.getItem('r2s-theme');
              var d = document.documentElement;
              if (t === 'dark') { d.setAttribute('data-theme','dark'); }
              else if (t === 'light') { d.setAttribute('data-theme','light'); }
              // 'system' or null → CSS media query handles it automatically
            } catch(e) {}
          })();
        `}} />
      </head>
      <body
        className={`antialiased flex flex-col min-h-screen geo-pattern ${jakarta.variable} ${amiri.variable} ${dmMono.variable} ${nastalique.variable}`}
        suppressHydrationWarning
      >
        <AuthProvider>
          {/* Background services */}
          <PushManager />
          <NativePushManager />
          <DeepLinkHandler />
          <HapticFeedback />
          <StatusBarManager />
          <SplashScreenManager />
          <SwipeNavigator />
          <InstallPrompt />
          <MosqueDetector />

          {/* Main */}
          <div className="flex-1 relative z-10">{children}</div>

          {/* Toasts – offset above the bottom nav. Gleicher Wert wie
              .pb-nav-safe (globals.css), damit Toasts exakt so weit ueber
              der Bottom-Bar sitzen wie der Seiteninhalt selbst - der
              vorherige feste Wert (80px) reichte auf Geraeten mit groesserem
              Home-Indicator-Sicherheitsabstand nicht aus, Toasts verschwanden
              teilweise hinter der schwebenden Bar. */}
          <Toaster richColors position="bottom-center" offset="calc(88px + env(safe-area-inset-bottom))" />

          {/* Bottom Navigation */}
          <BottomNav />

          {/* Footer – sits in document flow above the fixed bottom nav.
              z-[1] bewusst NIEDRIGER als der Haupt-Content-Wrapper oben
              (z-10): der war vorher ebenfalls z-10, gleichstehend mit dem
              Footer - weil der Footer SPAETER im DOM steht, gewann er bei
              Gleichstand den Stapel ueber den GESAMTEN Content-Wrapper samt
              allem darin (z.B. einen fixierten Knopf auf /select-prayer),
              unabhaengig davon, wie hoch dessen EIGENER z-index gesetzt
              wurde - ein Nachfahre kann den Stacking-Context seines
              Vorfahren nie nach aussen hin ueberbieten. z-[1] reicht aus,
              um ueber dem z:0-Deko-Hintergrund (.geo-pattern::before) zu
              liegen, ohne mit dem Content-Wrapper zu konkurrieren. */}
          <footer className="relative z-[1] py-6 text-center text-xs pb-28" style={{ color: 'var(--app-text3)', borderTop: '1px solid var(--app-border)' }}>
            <p className="mb-2 font-semibold" style={{ color: 'var(--app-text2)' }}>
              © {new Date().getFullYear()} Ride 2 Salah
            </p>
            <div className="flex justify-center gap-4">
              <a href="/impressum" className="hover:underline underline-offset-4 py-2 px-3" style={{ color: 'var(--app-text2)' }}>Impressum</a>
              <a href="/datenschutz" className="hover:underline underline-offset-4 py-2 px-3" style={{ color: 'var(--app-text2)' }}>Datenschutz</a>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
    </ViewTransitions>
  );
}
