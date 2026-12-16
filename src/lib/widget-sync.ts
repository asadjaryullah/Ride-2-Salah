import { registerPlugin } from '@capacitor/core';

/* iOS: WidgetSyncPlugin.swift. Haelt die Widget-Extension UND die
   Geofencing-Erkennung (beide eigene, getrennte Prozesse) auf dem
   aktuellen Stand: Zikr-Zahlen fuer die Widget-Anzeige, Supabase-Sitzung
   fuer die automatische Ankunfts-Erfassung ganz ohne die App zu oeffnen
   (MosqueGeofencePlugin.swift). Android hat aktuell weder Widget noch
   Geofencing, deshalb kein Gegenstueck noetig - Aufrufe nur auf iOS
   (siehe Aufrufer). */
interface WidgetSyncPlugin {
  setSession(options: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    userId: string;
  }): Promise<void>;
  clearSession(): Promise<void>;
  setZikrCounts(options: {
    zikr1: number;
    zikr2: number;
    zikr3: number;
    dateKey: string;
  }): Promise<void>;
  // Nur zur Fehlersuche bei der App-Group/Keychain-Freigabe.
  debugStatus(): Promise<{
    appGroupReachable: boolean;
    hasSharedSession: boolean;
    sessionUserId: string;
    sessionExpiresAt: number;
    hasSharedZikr: boolean;
    zikrDateKey: string;
  }>;
}

export const WidgetSync = registerPlugin<WidgetSyncPlugin>('WidgetSync');
