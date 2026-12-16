import { registerPlugin } from '@capacitor/core';

/* Eigenes natives Plugin fuer die Bottom-Bar (NativeBottomBarPlugin.swift)
   statt HTML/CSS: eine echte UIView mit UIBlur/SF-Symbols statt einer in
   der WKWebView gerenderten Leiste - gleiches Muster wie AppSettings in
   lib/app-settings.ts. Zunaechst nur iOS (siehe BottomNav.tsx); Android
   faellt bis zum ersten Android-Build weiter auf die Web-Variante zurueck. */
interface NativeBottomBarPlugin {
  setState(options: { visible: boolean; activeTab: string }): Promise<void>;
  setTheme(options: { theme: 'light' | 'dark' }): Promise<void>;
  // Testballon auf Nutzerwunsch: Leiste klappt beim Runterscrollen zu einem
  // Icon zusammen (Gegenstueck zum Web-Verhalten in BottomNav.tsx). Auf
  // Geraeten/Builds ohne dieses natives Plugin-Update schlaegt der Aufruf
  // fehl und wird in BottomNav.tsx stillschweigend verschluckt.
  setCollapsed(options: { collapsed: boolean }): Promise<void>;
  addListener(
    eventName: 'tabTapped',
    listenerFunc: (data: { tab: string }) => void
  ): Promise<{ remove: () => void }>;
}

export const NativeBottomBar = registerPlugin<NativeBottomBarPlugin>('NativeBottomBar');
