'use client';

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';

/* Blendet den nativen Splash aus, sobald die Seite ETWAS gemalt hat - nicht
   erst beim 'load'-Ereignis (wartet auf ALLE Bilder/Fonts, oft mehrere
   Sekunden). Die Startseite wird serverseitig vorgerendert und zeigt im
   Ladezustand (loading=true per Default) bereits die volle Web-
   Ladeanimation (Gruss/Name/Logo, siehe page.tsx) - dieses Markup samt CSS
   steht schon, bevor dieser Effekt hier ueberhaupt laeuft (React haengt
   sich nur noch an das bereits vorhandene HTML). Auf 'load' zu warten hiess
   also: der native (inzwischen leere) Splash blieb unnoetig lang stehen,
   WAEHREND die Web-Animation darunter schon laengst lief, aber verdeckt
   blieb - genau das vom Nutzer bemaengelte "erst kommt noch was, dann erst
   die Animation". Zwei requestAnimationFrame statt sofort, um sicherzugehen
   dass der Browser den aktuellen Stand wirklich schon gemalt hat. Der
   Sicherheits-Timeout bleibt als letzter Ausweg, falls JS aus irgendeinem
   Grund gar nicht laeuft. */
const SAFETY_TIMEOUT_MS = 4000;
const FADE_OUT_MS = 300;

export default function SplashScreenManager() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let hidden = false;
    const hide = () => {
      if (hidden) return;
      hidden = true;
      SplashScreen.hide({ fadeOutDuration: FADE_OUT_MS }).catch(() => {});
    };

    const raf = requestAnimationFrame(() => requestAnimationFrame(hide));
    const safety = setTimeout(hide, SAFETY_TIMEOUT_MS);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(safety);
    };
  }, []);

  return null;
}
