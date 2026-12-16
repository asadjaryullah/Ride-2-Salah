import { registerPlugin } from '@capacitor/core';

/* iOS: MosqueGeofencePlugin.swift. Startet/stoppt die native
   CLLocationManager-Regionsueberwachung um die Moschee - laeuft auf
   OS-Ebene, unabhaengig davon ob die App offen ist. Android hat aktuell
   kein Gegenstueck, deshalb nur auf iOS aufrufen (siehe Aufrufer). */
interface MosqueGeofencePlugin {
  enable(): Promise<{ success: boolean; authorization: string }>;
  disable(): Promise<void>;
  status(): Promise<{ enabled: boolean; authorization: string }>;
}

export const MosqueGeofence = registerPlugin<MosqueGeofencePlugin>('MosqueGeofence');
