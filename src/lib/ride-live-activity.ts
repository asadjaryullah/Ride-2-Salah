import { registerPlugin, Capacitor } from '@capacitor/core';

/* iOS: RideLiveActivityPlugin.swift + RideLiveActivity.swift (Widget-
   Extension). Zeigt eine laufende Fahrt (Fahrer wie Mitfahrer) in der
   Dynamic Island und auf dem Sperrbildschirm - die Standort-/ETA-Daten
   kommen von der bereits bestehenden Live-Tracking-Logik (watchPosition
   beim Fahrer, 10s-Polling beim Mitfahrer), dieses Plugin ist nur die
   Bruecke zu ActivityKit. Auf iOS < 16.1 oder wenn der Nutzer Live
   Activities systemweit deaktiviert hat, bleibt start() einfach wirkungslos
   ({started: false}) - kein Fehler, die App funktioniert unveraendert weiter. */
interface RideLiveActivityPlugin {
  start(options: {
    role: 'driver' | 'passenger';
    prayerName: string;
    rideId: string;
    statusText: string;
    etaMinutes: number;
    progress: number;
    passengerCount?: number;
  }): Promise<{ started: boolean; reason?: string }>;
  update(options: {
    statusText: string;
    etaMinutes: number;
    progress: number;
    passengerCount?: number;
  }): Promise<void>;
  end(): Promise<void>;
}

const nativeImpl = registerPlugin<RideLiveActivityPlugin>('RideLiveActivity');

// Android/Web: no-op, damit Aufrufer nicht jedes Mal selbst die Plattform pruefen muessen.
const noop: RideLiveActivityPlugin = {
  start: async () => ({ started: false }),
  update: async () => {},
  end: async () => {},
};

export const RideLiveActivity: RideLiveActivityPlugin =
  Capacitor.getPlatform() === 'ios' ? nativeImpl : noop;
