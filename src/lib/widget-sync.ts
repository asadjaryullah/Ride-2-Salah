import { registerPlugin } from '@capacitor/core';

/* iOS: WidgetSyncPlugin.swift. Haelt die Widget-Extension (eigener,
   getrennter Prozess) auf dem aktuellen Stand: nur die Zikr-Zahlen fuer
   die Anzeige dort - "Fahrt anbieten" im Widget oeffnet per Deep-Link
   nur die App, braucht also keine geteilte Sitzung. Android hat aktuell
   kein Widget, deshalb kein Gegenstueck noetig - Aufrufe werden nur auf
   iOS gemacht (siehe Aufrufer). */
interface WidgetSyncPlugin {
  setZikrCounts(options: {
    zikr1: number;
    zikr2: number;
    zikr3: number;
    dateKey: string;
  }): Promise<void>;
  // Nur zur Fehlersuche bei der App-Group-Freigabe ans Widget.
  debugStatus(): Promise<{
    appGroupReachable: boolean;
    hasSharedZikr: boolean;
    zikrDateKey: string;
  }>;
}

export const WidgetSync = registerPlugin<WidgetSyncPlugin>('WidgetSync');
