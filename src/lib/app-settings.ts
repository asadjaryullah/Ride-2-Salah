import { registerPlugin } from '@capacitor/core';

/* Eigenes, kleines natives Plugin (iOS: AppSettingsPlugin.swift, Android:
   AppSettingsPlugin.java) statt eines fertigen npm-Pakets: gaengige
   Community-Pakete dafuer setzen auf CocoaPods, unser iOS-Projekt nutzt
   aber bewusst nur Swift Package Manager (kein Podfile) - mit eigenem
   Plugin bleibt es dabei. */
interface AppSettingsPlugin {
  open(): Promise<void>;
  // iOS-only (siehe StatusBarManager.tsx): faerbt die native Flaeche
  // hinter der WKWebView passend zum tatsaechlich aktiven Theme der
  // Seite (data-theme), statt sie nur dem System-Hell-/Dunkelmodus
  // folgen zu lassen - beides kann auseinanderlaufen, wenn man das
  // Theme manuell umgeschaltet hat.
  setTheme(options: { theme: 'light' | 'dark' }): Promise<void>;
}

export const AppSettings = registerPlugin<AppSettingsPlugin>('AppSettings');
