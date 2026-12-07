'use client';

import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useTransitionRouter } from 'next-view-transitions';
import { todayBerlin } from '@/lib/date';
import { getCurrentPosition } from '@/lib/geolocation';
import { Capacitor } from '@capacitor/core';

const MOSQUE_LOCATION = { lat: 49.685590, lng: 8.593480 }; 

function getDistanceInMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371e3; 
  const φ1 = lat1 * Math.PI/180;
  const φ2 = lat2 * Math.PI/180;
  const Δφ = (lat2-lat1) * Math.PI/180;
  const Δλ = (lon2-lon1) * Math.PI/180;
  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ/2) * Math.sin(Δλ/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

export default function MosqueDetector() {
  const router = useTransitionRouter();

  const checkLocation = async () => {
    if (!('geolocation' in navigator) && !Capacitor.isNativePlatform()) return;

    getCurrentPosition(async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const distance = getDistanceInMeters(lat, lng, MOSQUE_LOCATION.lat, MOSQUE_LOCATION.lng);

      // 1. Bin ich in der Moschee? (Radius 150m)
      if (distance < 150) {
        await handleMosqueArrival();
      }
    }, (err) => {
      // GPS Fehler ignorieren wir stillschweigend im Hintergrund
    });
  };

  const handleMosqueArrival = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // 2. Welches Gebet ist gerade?
    const { data: prayers } = await supabase.from('prayer_times').select('*');
    if (!prayers) return;

    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const today = todayBerlin();

    // Wir suchen ein Gebet, das +/- 45 Minuten um JETZT liegt
    const activePrayer = prayers.find(p => {
      const [h, m] = p.time.split(':').map(Number);
      const prayerMin = h * 60 + m;
      return Math.abs(prayerMin - currentMinutes) <= 45;
    });

    if (activePrayer) {
      // 3. Haben wir diesen Besuch heute schon geloggt?
      //
      // Frueher wurde hier zusaetzlich geprueft, ob der Nutzer fuer dieses
      // Gebet bereits eine Fahrt als Fahrer hatte, und der Eintrag dann
      // uebersprungen - in der Annahme, die Fahrt belege die Anwesenheit
      // schon. Das stimmt aber nicht: eine abgeschlossene Fahrt heisst nur,
      // dass man sie manuell beendet hat, nicht dass man selbst in der
      // Moschee war (z.B. nur abgesetzt und nicht mitgegangen). Die
      // Statistik auf /profile zaehlt mosque_visits als einzige Quelle fuer
      // tatsaechliche Anwesenheit - ein GPS-bestaetigter Besuch muss daher
      // IMMER eingetragen werden, auch wenn an dem Tag zusaetzlich eine
      // Fahrt existiert.
      const { data: existingVisit } = await supabase
        .from('mosque_visits')
        .select('*')
        .eq('user_id', user.id)
        .eq('visit_date', today)
        .eq('prayer_name', activePrayer.name)
        .maybeSingle();

      // Wenn noch nichts da ist -> Eintragen!
      if (!existingVisit) {

        // upsert verhindert Race-Condition bei Doppelklick - setzt einen
        // passenden UNIQUE-Constraint auf (user_id, prayer_name, visit_date)
        // voraus. Fehlte der (wie laengere Zeit unbemerkt der Fall), lehnt
        // Postgres das mit 400 ab, OHNE dass vorher geprueft wird - darum
        // hier den Fehler tatsaechlich auswerten statt ihn stillschweigend
        // zu verschlucken.
        const { error } = await supabase.from('mosque_visits').upsert({
          user_id: user.id,
          prayer_name: activePrayer.name,
          visit_date: today
        }, { onConflict: 'user_id,prayer_name,visit_date', ignoreDuplicates: true });

        if (error) {
          console.error('❌ mosque_visits upsert fehlgeschlagen:', error.message);
          return;
        }

        // Benachrichtigen & Weiterleiten
        if (Notification.permission === 'granted') {
          new Notification("Willkommen in der Moschee!", { body: `${activePrayer.name} wurde in deine Statistik eingetragen.` });
        }

        // Zur Checkliste leiten
        router.push('/arrival');
      }
    }
  };

  /* Der Effekt steht bewusst NACH checkLocation: Vorher wurde die Funktion
     im Effekt benutzt, aber erst darunter deklariert. Zur Laufzeit ging das
     gut, weil Effekte nach dem Funktionskörper starten — mit aktiviertem
     React Compiler ist diese Reihenfolge aber nicht mehr garantiert. */
  useEffect(() => {
    // Erster Check nach 5 Sekunden, danach alle 2 Minuten (spart Akku)
    const first = setTimeout(checkLocation, 5000);
    const interval = setInterval(checkLocation, 120000);

    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null; // Unsichtbar
}