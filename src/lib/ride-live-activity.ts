import { registerPlugin, Capacitor } from '@capacitor/core';

/* iOS: RideLiveActivityPlugin.swift + RideLiveActivity.swift (Widget-
   Extension). Zeigt eine laufende Fahrt (Fahrer wie Mitfahrer) in der
   Dynamic Island und auf dem Sperrbildschirm - die Standort-/ETA-Daten
   kommen von der bereits bestehenden Live-Tracking-Logik (watchPosition
   beim Fahrer, 10s-Polling beim Mitfahrer), dieses Plugin ist nur die
   Bruecke zu ActivityKit. Auf iOS < 16.2 oder wenn der Nutzer Live
   Activities systemweit deaktiviert hat, bleibt start() einfach wirkungslos
   ({started: false}) - kein Fehler, die App funktioniert unveraendert weiter. */
// 0 = Gestartet, 1 = Unterwegs, 2 = Angekommen - diskrete Status-Schritte
// (Uber-/Lieferando-Stil) statt eines durchgehenden Fortschrittsbalkens.
export type RideLiveActivityStage = 0 | 1 | 2;

interface RideLiveActivityPlugin {
  start(options: {
    role: 'driver' | 'passenger';
    prayerName: string;
    rideId: string;
    statusText: string;
    etaMinutes: number;
    stage: RideLiveActivityStage;
    passengerCount?: number;
  }): Promise<{ started: boolean; reason?: string }>;
  update(options: {
    statusText: string;
    etaMinutes: number;
    stage: RideLiveActivityStage;
    passengerCount?: number;
  }): Promise<void>;
  // Ohne Angabe: sofortiges Ausblenden. Mit statusText/stage (z.B.
  // "Angekommen"/2): dieser Zustand bleibt kurz sichtbar, bevor die
  // Live Activity verschwindet, statt kommentarlos abzubrechen.
  end(finalState?: {
    statusText: string;
    etaMinutes: number;
    stage: RideLiveActivityStage;
    passengerCount?: number;
  }): Promise<void>;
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
