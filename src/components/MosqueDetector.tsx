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
        await handleEventAttendance();
      }
    }, (err) => {
      // GPS Fehler ignorieren wir stillschweigend im Hintergrund
    }, {
      // Ohne enableHighAccuracy greift das System teils auf eine grobe,
      // zellfunk-/WLAN-basierte Ortung zurueck - drinnen (Gebetsraum) war
      // der gemeldete Standort dadurch leicht 150m+ daneben, ein echter
      // Besuch fiel faelschlich aus dem Radius. Das volle GPS braucht
      // drinnen laenger, daher ein grosszuegigeres Timeout statt des
      // Standardwerts.
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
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

    // Wir suchen ALLE Gebete, die +/- 45 Minuten um JETZT liegen - nicht
    // nur das erste Treffer. Dhuhr und Asr stehen z.B. beide auf 13:30:
    // mit .find() (nur der erste Treffer) wurde Asr nie erreicht, wenn
    // Dhuhr schon gematcht hat, obwohl man real zu beiden da sein kann.
    const activePrayers = prayers.filter(p => {
      const [h, m] = p.time.split(':').map(Number);
      const prayerMin = h * 60 + m;
      return Math.abs(prayerMin - currentMinutes) <= 45;
    });

    if (activePrayers.length === 0) return;

    // 3. Haben wir diese Besuche heute schon geloggt? Jedes Gebet im
    // Fenster einzeln pruefen/eintragen, nicht nur eins.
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
    const newlyLogged: string[] = [];
    for (const prayer of activePrayers) {
      const { data: existingVisit } = await supabase
        .from('mosque_visits')
        .select('*')
        .eq('user_id', user.id)
        .eq('visit_date', today)
        .eq('prayer_name', prayer.name)
        .maybeSingle();

      if (existingVisit) continue;

      // upsert verhindert Race-Condition bei Doppelklick - setzt einen
      // passenden UNIQUE-Constraint auf (user_id, prayer_name, visit_date)
      // voraus. Fehlte der (wie laengere Zeit unbemerkt der Fall), lehnt
      // Postgres das mit 400 ab, OHNE dass vorher geprueft wird - darum
      // hier den Fehler tatsaechlich auswerten statt ihn stillschweigend
      // zu verschlucken.
      const { error } = await supabase.from('mosque_visits').upsert({
        user_id: user.id,
        prayer_name: prayer.name,
        visit_date: today
      }, { onConflict: 'user_id,prayer_name,visit_date', ignoreDuplicates: true });

      if (error) {
        console.error('❌ mosque_visits upsert fehlgeschlagen:', error.message);
        continue;
      }

      newlyLogged.push(prayer.name);
    }

    if (newlyLogged.length > 0) {
      if (Notification.permission === 'granted') {
        new Notification("Willkommen in der Moschee!", { body: `${newlyLogged.join(', ')} wurde in deine Statistik eingetragen.` });
      }
      router.push('/arrival');
    }
  };

  /* Erfasst Anwesenheit bei einem Tanzeem-Termin (mosque_events), ganz
     unabhaengig von der Gebetszeiten-Erkennung oben - ein Termin kann
     ausserhalb jeder Gebetszeit liegen. +-30 Minuten Vorlauf vor dem
     Start (man ist typischerweise etwas frueher da), danach bis zum
     angegebenen Ende oder, falls keins hinterlegt ist, pauschal 2
     Stunden - die meisten Tanzeem-Termine dauern nicht laenger. */
  const EVENT_LEAD_MIN = 30;
  const EVENT_DEFAULT_DURATION_MIN = 120;

  const handleEventAttendance = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const now = new Date();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const windowEnd = new Date(now); windowEnd.setHours(23, 59, 59, 999);
    // Auch Termine beruecksichtigen, die gestern begonnen haben (z.B. spaetabends)
    const windowStart = new Date(dayStart.getTime() - 24 * 60 * 60 * 1000);

    const { data: events } = await supabase
      .from('mosque_events')
      .select('id,title,event_date,event_end_date')
      .gte('event_date', windowStart.toISOString())
      .lte('event_date', windowEnd.toISOString());
    if (!events) return;

    const activeEvent = events.find(e => {
      const start = new Date(e.event_date).getTime();
      const end = e.event_end_date
        ? new Date(e.event_end_date).getTime()
        : start + EVENT_DEFAULT_DURATION_MIN * 60_000;
      return now.getTime() >= start - EVENT_LEAD_MIN * 60_000 && now.getTime() <= end;
    });
    if (!activeEvent) return;

    const { data: existingVisit } = await supabase
      .from('event_visits')
      .select('id')
      .eq('user_id', user.id)
      .eq('event_id', activeEvent.id)
      .maybeSingle();
    if (existingVisit) return;

    const { error } = await supabase.from('event_visits').upsert({
      user_id: user.id,
      event_id: activeEvent.id,
    }, { onConflict: 'user_id,event_id', ignoreDuplicates: true });

    if (error) {
      console.error('❌ event_visits upsert fehlgeschlagen:', error.message);
      return;
    }

    if (Notification.permission === 'granted') {
      new Notification("Termin-Teilnahme erfasst", { body: `${activeEvent.title} wurde in deine Statistik eingetragen.` });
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