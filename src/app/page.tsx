'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useTransitionRouter } from 'next-view-transitions';
import { supabase } from '@/lib/supabase';
import { Loader2, AlertTriangle, ArrowRight, Calendar, Settings, Bell, BookOpen, Compass } from "lucide-react";
import { LESSON_KIND_LABEL, formatLessonDate, loadLessonProgress } from '@/lib/lessons';
import { loadWords, PROGRESS_KEY as NAMAZ_PROGRESS_KEY } from '@/lib/namaz-words';
import ZikrWidget from '@/components/ZikrWidget';
import TodayCard from '@/components/TodayCard';
import OnboardingTour from '@/components/OnboardingTour';
import { toast } from 'sonner';
import { currentPrayerDay } from '@/lib/date';
import { isMainAdmin } from "@/lib/admin";
import { hapticTap } from "@/lib/haptics";
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';


type DayState = {
  commits: Record<string, { count: number; mine: boolean }>;
  requests: Record<string, { count: number; mineId: string | null }>;
  maybes: Record<string, { count: number; mine: boolean }>;
  riderCount: number;
  /* Wer faehrt, direkt sichtbar statt erst nach einem Klick auf "Mitfahren" -
     gleiche Gender-Filterung wie in passenger/list/page.tsx. */
  drivers: Record<string, { name: string; freeSeats: number }[]>;
};

/** Holt Zusagen, Warteliste, Vielleicht-Fahrer und aktive Fahrten fuer den ganzen Tag auf einmal. */
async function fetchDayState(userId: string, today: string, gender: string): Promise<DayState> {
  const [commitRows, reqRows, maybeRows, bookings, ridesRows] = await Promise.all([
    supabase.from('prayer_commitments').select('prayer_id,user_id').eq('prayer_date', today),
    supabase.from('ride_requests').select('id,prayer_id,user_id').eq('request_date', today).eq('status', 'waiting'),
    supabase.from('driver_maybe').select('prayer_id,driver_id').eq('maybe_date', today),
    supabase.from('bookings').select('*, rides!inner(ride_date)', { count: 'exact', head: true }).eq('status', 'accepted').eq('rides.ride_date', today),
    supabase.from('rides').select('id,prayer_id,driver_name,seats').eq('ride_date', today).eq('status', 'active').eq('driver_gender', gender),
  ]);

  const commits: DayState['commits'] = {};
  for (const r of commitRows.data ?? []) {
    const e = (commits[r.prayer_id] ??= { count: 0, mine: false });
    e.count++;
    if (r.user_id === userId) e.mine = true;
  }

  const requests: DayState['requests'] = {};
  for (const r of reqRows.data ?? []) {
    const e = (requests[r.prayer_id] ??= { count: 0, mineId: null });
    e.count++;
    if (r.user_id === userId) e.mineId = r.id;
  }

  const maybes: DayState['maybes'] = {};
  for (const r of maybeRows.data ?? []) {
    const e = (maybes[r.prayer_id] ??= { count: 0, mine: false });
    e.count++;
    if (r.driver_id === userId) e.mine = true;
  }

  const rides = ridesRows.data ?? [];
  const rideIds = rides.map((r) => r.id);
  const { data: rideBookings } = rideIds.length
    ? await supabase.from('bookings').select('ride_id').in('ride_id', rideIds).eq('status', 'accepted')
    : { data: [] as { ride_id: string }[] };

  const drivers: DayState['drivers'] = {};
  for (const r of rides) {
    const taken = rideBookings?.filter((b) => b.ride_id === r.id).length ?? 0;
    const e = (drivers[r.prayer_id] ??= []);
    e.push({ name: r.driver_name || 'Fahrer', freeSeats: Math.max(r.seats - taken, 0) });
  }

  return { commits, requests, maybes, riderCount: bookings.count ?? 0, drivers };
}

export default function HomePage() {
  const router = useTransitionRouter();

  const [loading, setLoading] = useState(true);
  // Mindestanzeige des Ladescreens (Gruss -> Name -> Logo -> Moschee-Name),
  // damit die Animation bei JEDEM App-Start immer ganz durchlaeuft statt
  // bei schneller Verbindung/sofortigem "nicht eingeloggt" abgeschnitten
  // zu werden - haengt bewusst nicht am echten Ladezustand.
  const [splashMinElapsed, setSplashMinElapsed] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [notifPerm, setNotifPerm] = useState<string>('granted'); // default: nicht anzeigen
  const [profile, setProfile] = useState<any>(null);
  const [onboardingSlide, setOnboardingSlide] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [activeDriverRide, setActiveDriverRide] = useState<any>(null);
  const [activePassengerRide, setActivePassengerRide] = useState<any>(null);
  const [upcomingEvents, setUpcomingEvents] = useState<any[]>([]);
  const [quickLinks, setQuickLinks] = useState<any[]>([]);
  // Neueste veroeffentlichte Khutba/Dars fuer die Startseiten-Karte, samt Lernstand vom Geraet
  const [latestLesson, setLatestLesson] = useState<{
    id: string; kind: 'khutba' | 'dars'; delivered_on: string; title: string; topic: string | null; cardIds: string[];
  } | null>(null);
  const [lessonLearned, setLessonLearned] = useState(0);
  // Namaz-Lernen-Fortschritt fuer die Bento-Kachel - rein lokal (localStorage,
  // wie im Lernbereich selbst), kein Supabase-Zugriff noetig.
  const [learnTotal, setLearnTotal] = useState(0);
  const [learnDone, setLearnDone] = useState(0);
  const [nextPrayer, setNextPrayer] = useState<{ id: string; name: string; time: string } | null>(null);
  const [allPrayers, setAllPrayers] = useState<{ id: string; name: string; time: string }[]>([]);
  // Gebet, auf das sich Zusage und Fahrt-Aktionen beziehen. Standard: das nächste.
  const [selectedPrayer, setSelectedPrayer] = useState<{ id: string; name: string; time: string } | null>(null);
  /* Zustand aller Gebete für heute, einmal geladen. Das Umschalten zwischen
     Gebeten greift nur noch hier zu, statt jedes Mal neu abzufragen. */
  const [dayState, setDayState] = useState<DayState | null>(null);
  const [commitmentCount, setCommitmentCount] = useState(0);
  const [isCommitted, setIsCommitted] = useState(false);
  const [togglingCommit, setTogglingCommit] = useState(false);
  const [popCommit, setPopCommit] = useState(false);

  const [rideRequestCount, setRideRequestCount] = useState(0);
  const [myRideRequest, setMyRideRequest] = useState<string | null>(null);
  const [driverMaybeCount, setDriverMaybeCount] = useState(0);
  const [myDriverMaybe, setMyDriverMaybe] = useState(false);
  const [todayRiderCount, setTodayRiderCount] = useState(0);
  const [availableDrivers, setAvailableDrivers] = useState<{ name: string; freeSeats: number }[]>([]);
  const [togglingRequest, setTogglingRequest] = useState(false);
  const [togglingMaybe, setTogglingMaybe] = useState(false);

  useEffect(() => {
    // 4 Schritte blenden nacheinander bis 1.5s ein (splash-step-0..3 in
    // globals.css) - danach noch etwas Verweildauer, damit das fertige Bild
    // auch kurz ruhig stehen bleibt statt sofort beim letzten Schritt
    // wegzuspringen.
    const t = setTimeout(() => setSplashMinElapsed(true), 2200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    try {
      const words = loadWords();
      setLearnTotal(words.length);
      const saved = localStorage.getItem(NAMAZ_PROGRESS_KEY);
      const progress: Record<string, { learned: boolean }> = saved ? JSON.parse(saved) : {};
      setLearnDone(words.filter(w => progress[w.id]?.learned).length);
    } catch {}
  }, []);

  useEffect(() => {
    let mounted = true;

    const safetyTimer = setTimeout(() => {
      if (mounted) setLoading(false);
    }, 2000);

    const initApp = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();

        if (!session?.user) {
          if (mounted) { setUser(null); setLoading(false); }
          return;
        }

        if (mounted) setUser(session.user);

        // currentPrayerDay() statt todayBerlin(): nach Mitternacht bis zum
        // Fajr-Fenster bleibt das auf dem Vortag stehen, siehe dort.
        const today = currentPrayerDay();

        const [
          { data: profileData },
          { data: driverRide },
          { data: myBooking },
          { data: events },
          { data: linksData },
          { data: prayerTimesData },
          { data: lessonData },
        ] = await Promise.all([
          supabase.from('profiles').select('id,full_name,is_approved,phone,gender,member_id').eq('id', session.user.id).maybeSingle(),
          // limit(1) ist wichtig: ohne das liefert maybeSingle() einen Fehler,
          // sobald mehr als eine aktive Fahrt existiert — dann verschwindet die
          // Karte stillschweigend, statt die neueste Fahrt zu zeigen.
          supabase.from('rides').select('id, prayer_id, prayer_time').eq('driver_id', session.user.id).eq('status', 'active').eq('ride_date', today).order('created_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('bookings').select('ride_id, rides!inner(id, status, ride_date, prayer_id, prayer_time)').eq('passenger_id', session.user.id).eq('status', 'accepted').eq('rides.status', 'active').eq('rides.ride_date', today).order('created_at', { ascending: false }).limit(1).maybeSingle(),
          // Nur der naechste Termin, nicht mehrere: Die Startseite ist der
          // Kurzblick, die volle Liste gehoert exklusiv in den Termine-Tab -
          // beide zeigten vorher dieselben bis zu drei Eintraege, das wirkte
          // redundant ("doppelt gemoppelt").
          supabase.from('mosque_events').select('id,title,event_date').gte('event_date', new Date().toISOString()).order('event_date', { ascending: true }).limit(1),
          supabase.from('quick_links').select('id,title,url,emoji,sort_order').eq('is_active', true).order('sort_order', { ascending: true }),
          supabase.from('prayer_times').select('id,name,time,sort_order').order('sort_order', { ascending: true }),
          // Nur die neueste veroeffentlichte Lektion, mit Karten-IDs fuer den Lernstand
          supabase.from('lessons').select('id,kind,delivered_on,title,topic,lesson_cards(id)').eq('published', true).order('delivered_on', { ascending: false }).limit(1).maybeSingle(),
        ]);

        if (mounted && lessonData) {
          const cardIds = ((lessonData as any).lesson_cards ?? []).map((c: any) => c.id as string);
          setLatestLesson({ ...(lessonData as any), cardIds });
          const progress = loadLessonProgress();
          setLessonLearned(cardIds.filter((id: string) => progress[id]).length);
        }

        if (mounted && profileData) setProfile(profileData);
        if (mounted && driverRide) setActiveDriverRide(driverRide);
        if (mounted && myBooking) setActivePassengerRide({ rideId: myBooking.ride_id, ...((myBooking as any).rides || {}) });
        if (mounted && events) setUpcomingEvents(events);
        if (mounted && linksData) setQuickLinks(linksData);

        // Zusagen/Warteliste/Vielleicht/Fahrer fuer alle Gebete auf einmal
        fetchDayState(session.user.id, today, profileData?.gender || 'male')
          .then((ds) => { if (mounted) setDayState(ds); })
          .catch(() => {});

        if (mounted && prayerTimesData?.length) {
          const nowHHMM = new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false });
          const next = prayerTimesData.find(p => p.time > nowHHMM) || prayerTimesData[0];
          setNextPrayer(next);
          setAllPrayers(prayerTimesData);
          // Zustand für dieses Gebet lädt der Effekt unten
          setSelectedPrayer(next);
        }

        // Onboarding: show once for new users
        if (mounted && !localStorage.getItem('onboarding_v1')) {
          setShowOnboarding(true);
        }

        // Notification permission check - in der nativen App ist
        // window.Notification (Web-API) nicht die richtige Quelle: WKWebView
        // liefert dafuer immer "denied", ohne dass je gefragt wurde - die
        // Karte haette dann nur noch auf /profile verwiesen, statt den
        // echten iOS/Android-Dialog auszuloesen.
        if (mounted && Capacitor.isNativePlatform()) {
          const nativePerm = await PushNotifications.checkPermissions();
          setNotifPerm(nativePerm.receive === 'granted' ? 'granted' : nativePerm.receive === 'denied' ? 'denied' : 'default');
        } else if (mounted && typeof window !== 'undefined' && 'Notification' in window) {
          setNotifPerm(Notification.permission);
        }

      } catch (error) {
        console.error("Start Fehler:", error);
      } finally {
        clearTimeout(safetyTimer);
        if (mounted) setLoading(false);
      }
    };

    initApp();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null); setProfile(null);
        setActiveDriverRide(null); setActivePassengerRide(null);
      } else if (event === 'SIGNED_IN' && session) {
        setUser(session.user);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [router]);

  /* Leitet die Werte für das gewählte Gebet aus dem Tageszustand ab — ohne
     Netzwerk, damit das Umschalten sofort reagiert. */
  useEffect(() => {
    if (!selectedPrayer || !dayState) return;
    const c = dayState.commits[selectedPrayer.id];
    const r = dayState.requests[selectedPrayer.id];
    const m = dayState.maybes[selectedPrayer.id];
    setCommitmentCount(c?.count ?? 0);
    setIsCommitted(c?.mine ?? false);
    setRideRequestCount(r?.count ?? 0);
    setMyRideRequest(r?.mineId ?? null);
    setDriverMaybeCount(m?.count ?? 0);
    setMyDriverMaybe(m?.mine ?? false);
    setTodayRiderCount(dayState.riderCount);
    setAvailableDrivers(dayState.drivers[selectedPrayer.id] ?? []);
  }, [selectedPrayer, dayState]);

  const handleToggleCommitment = async () => {
    if (!selectedPrayer || !user || togglingCommit) return;
    setTogglingCommit(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/commit-attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        // prayer_date explizit statt den Server per Default raten zu lassen
        // (der default dort ist todayBerlin() zum Zeitpunkt des Requests -
        // nach Mitternacht waere das fuer eine Fajr-Zusage schon der falsche,
        // neue Kalendertag). Siehe currentPrayerDay().
        body: JSON.stringify({ prayer_id: selectedPrayer.id, prayer_date: currentPrayerDay() }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.committed) hapticTap();
        setDayState(prev => prev ? {
          ...prev,
          commits: { ...prev.commits, [selectedPrayer.id]: { count: data.count, mine: data.committed } },
        } : prev);
        setPopCommit(true);
        setTimeout(() => setPopCommit(false), 350);
      } else {
        toast.error("Zusage konnte nicht gespeichert werden. Bitte nochmal versuchen.");
      }
    } catch (_) {
      toast.error("Keine Verbindung. Bitte nochmal versuchen.");
    }
    setTogglingCommit(false);
  };

  const handleToggleRideRequest = async () => {
    if (!selectedPrayer || !user || togglingRequest) return;
    setTogglingRequest(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const today = currentPrayerDay();
      if (myRideRequest) {
        const res = await fetch('/api/request-ride', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
          body: JSON.stringify({ prayer_id: selectedPrayer.id, request_date: today }),
        });
        if (res.ok) {
          setDayState(prev => {
            if (!prev) return prev;
            const cur = prev.requests[selectedPrayer.id];
            return { ...prev, requests: { ...prev.requests, [selectedPrayer.id]: { count: Math.max(0, (cur?.count ?? 1) - 1), mineId: null } } };
          });
        } else {
          toast.error("Abmelden hat nicht geklappt. Bitte nochmal versuchen.");
        }
      } else {
        const res = await fetch('/api/request-ride', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
          body: JSON.stringify({ prayer_id: selectedPrayer.id, request_date: today }),
        });
        const data = res.ok ? await res.json() : null;
        if (data?.id) {
          setDayState(prev => {
            if (!prev) return prev;
            const cur = prev.requests[selectedPrayer.id];
            return { ...prev, requests: { ...prev.requests, [selectedPrayer.id]: { count: data.count ?? (cur?.count ?? 0) + 1, mineId: data.id } } };
          });
        } else {
          toast.error("Anfrage konnte nicht gesendet werden. Bitte nochmal versuchen.");
        }
      }
    } catch (_) {
      toast.error("Keine Verbindung. Bitte nochmal versuchen.");
    }
    setTogglingRequest(false);
  };

  const handleToggleDriverMaybe = async () => {
    if (!selectedPrayer || !user || togglingMaybe) return;
    setTogglingMaybe(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const today = currentPrayerDay();
      const res = await fetch('/api/driver-maybe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ prayer_id: selectedPrayer.id, maybe_date: today }),
      });
      if (res.ok) {
        const data = await res.json();
        setDayState(prev => prev ? {
          ...prev,
          maybes: { ...prev.maybes, [selectedPrayer.id]: { count: data.count ?? 0, mine: !!data.maybe } },
        } : prev);
      } else {
        toast.error("Konnte nicht gespeichert werden. Bitte nochmal versuchen.");
      }
    } catch (_) {
      toast.error("Keine Verbindung. Bitte nochmal versuchen.");
    }
    setTogglingMaybe(false);
  };

  /* ── LADESCREEN ── */
  if (loading || !splashMinElapsed) {
    /* Bei JEDEM App-Start, als vollwertiger Bildschirm - Arabic-Gruss OHNE
       Kasten (nur Text) ganz oben, individueller Name darunter, grosses
       schwebendes Logo mit Pulsring in der Mitte, "Ride2Salah"-Markenname
       darunter, Moschee-Name ganz unten (Reihenfolge nach Nutzer-Vorgabe).
       Oben/unten per env(safe-area-inset-*) statt fester Werte gepolstert,
       damit auf jedem iPhone (Dynamic Island, Home-Indicator) nichts unter
       dem Rand verschwindet. profile.full_name ist oft schon da, bevor
       dieser Zustand endet (gleicher initApp-Durchlauf) - fehlt er noch
       (z.B. ausgeloggt), entfaellt die persoenliche Zeile einfach. */
    const firstName = profile?.full_name?.split(' ')[0];
    return (
      <div className="flex flex-col items-center justify-center gap-8 px-8 relative overflow-hidden"
        style={{
          background: 'var(--app-bg)',
          height: '100dvh',
          paddingTop: 'calc(2rem + env(safe-area-inset-top))',
          paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))',
        }}>
        <div className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at 50% 42%, var(--app-gold-dim), transparent 62%)' }} />

        {/* Oben: Arabic-Gruss (ohne Kasten) + individueller Name */}
        <div className="splash-step-0 relative z-10 flex flex-col items-center gap-2 w-full max-w-xs">
          <p dir="rtl" className="font-arabic text-3xl text-center leading-relaxed"
            style={{ color: 'var(--app-gold)', textShadow: '0 0 20px var(--app-gold-glow)' }}>
            السلام عليكم ورحمة الله وبركاته
          </p>
          {firstName && (
            <p className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
              Salam, {firstName}
            </p>
          )}
        </div>

        {/* Mitte: Logo/Puls + Markenname - als Teil desselben kompakten,
            zentrierten Blocks statt per flex-1 ueber den ganzen Bildschirm
            auseinandergezogen (das liess zu grosse Luecken entstehen). */}
        <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-xs">
          <div className="splash-step-1 relative w-36 h-36 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full animate-pulse-ring" style={{ background: 'var(--app-gold)' }} />
            {/* Der Schatten-Filter sitzt bewusst auf diesem Wrapper statt
                direkt auf dem <Image> - Chromium clippt sonst den unteren
                Teil des Bildinhalts bei object-contain + drop-shadow
                zusammen mit einer laufenden CSS-Animation (beobachteter
                Rendering-Bug: die Pin-Spitze wurde abgeschnitten). */}
            <div className="relative w-28 h-28 animate-float" style={{ filter: 'drop-shadow(0 0 30px var(--app-gold-glow))' }}>
              <Image src="/mark.png" alt="Ride2Salah" fill className="object-contain" priority />
            </div>
          </div>

          <p className="splash-step-2 text-2xl font-extrabold text-center" style={{ color: 'var(--app-text)', letterSpacing: '-0.02em' }}>
            Ride2Salah
          </p>
        </div>

        {/* Unten: Moschee-Name */}
        <p className="splash-step-3 relative z-10 text-sm font-semibold" style={{ color: 'var(--app-gold)' }}>
          Bashier Moschee Bensheim
        </p>
      </div>
    );
  }

  /* ══════════════════════════════════════
     NICHT EINGELOGGT — Landing Page
  ══════════════════════════════════════ */
  if (!user) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 relative overflow-hidden"
        style={{ background: 'var(--app-bg)' }}>

        <div className="flex flex-col items-center text-center relative z-10 w-full max-w-xs">

          {/* Mosque label */}
          <div className="stagger-1 mb-2">
            <p className="text-sm font-semibold" style={{ color: 'var(--app-gold)' }}>
              Bashier Moschee Bensheim
            </p>
          </div>

          {/* Logo floating - Schatten-Filter auf dem Wrapper, nicht auf dem
              <Image> selbst (siehe Kommentar beim Ladescreen-Logo weiter
              oben: Chromium clippt sonst Bildinhalt bei object-contain +
              drop-shadow + laufender Animation). */}
          <div className="stagger-2 animate-float relative w-36 h-36 mb-2" style={{ filter: 'drop-shadow(0 0 28px var(--app-gold-glow))' }}>
            <Image src="/icon.png" alt="Logo" fill className="object-contain" priority />
          </div>

          {/* Brand name */}
          <div className="stagger-3 text-center mb-8">
            <h1 className="text-3xl font-extrabold" style={{ color: 'var(--app-text)', letterSpacing: '-0.03em' }}>
              Ride 2 Salah
            </h1>
            <p className="text-xs mt-1" style={{ color: 'var(--app-text2)' }}>Gemeinsam zur Moschee</p>
          </div>

          {/* Arabic calligraphy */}
          <div className="stagger-4 w-full mb-8 rounded-3xl relative overflow-hidden"
            style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>
            <div className="absolute inset-0 pointer-events-none"
              style={{ background: 'radial-gradient(ellipse at top, var(--app-gold-dim), transparent 60%)' }} />
            <div className="relative z-10 py-7 px-6">
              <p className="font-arabic text-5xl text-center leading-loose"
                style={{ color: 'var(--app-gold)', direction: 'rtl', textShadow: '0 0 30px var(--app-gold-glow)' }}>
                حَيَّ عَلَىٰ ٱلصَّلَاةِ
              </p>
              <p className="text-center text-xs mt-1"
                style={{ color: 'var(--app-text2)' }}>
                „Kommt zum Gebet"
              </p>
              <div className="mx-auto my-4 h-px w-8"
                style={{ background: 'linear-gradient(90deg, transparent, var(--app-gold), transparent)' }} />
              <p className="font-arabic text-5xl text-center leading-loose"
                style={{ color: 'var(--app-gold)', direction: 'rtl', textShadow: '0 0 30px var(--app-gold-glow)' }}>
                حَيَّ عَلَىٰ ٱلْفَلَاحِ
              </p>
              <p className="text-center text-xs mt-1"
                style={{ color: 'var(--app-text2)' }}>
                „Kommt zum Erfolg"
              </p>
            </div>
          </div>

          {/* CTA */}
          <div className="stagger-5 w-full space-y-3">
            <button
              onClick={() => router.push('/login')}
              className="btn-gold w-full text-[15px]"
            >
              Anmelden
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6"/>
              </svg>
            </button>
            <p className="text-xs text-center" style={{ color: 'var(--app-text3)' }}>
              Zugang via Code — kein Passwort nötig
            </p>
          </div>
        </div>
      </main>
    );
  }

  /* ══════════════════════════════════════
     EINGELOGGT — Home
  ══════════════════════════════════════ */
  const firstName = profile?.full_name?.split(' ')[0] || "Nutzer";
  const isAdmin = isMainAdmin(user?.email);
  const isApproved = profile?.is_approved === true;
  const missingData = !profile?.phone || !profile?.gender || !profile?.member_id;
  const emoji = profile?.gender === 'female' ? '🧕🏻' : '🧔🏻‍♂️';

  return (
    <main className="min-h-screen flex flex-col p-5 pt-safe gap-5 pb-nav-safe relative z-10"
      style={{ background: 'var(--app-bg)' }}>

      {/* Einfuehrung beim allerersten Start - zeigt sich selbst nur einmal
          pro Geraet (localStorage), rendert also fuer alle danach nichts */}
      <OnboardingTour />

      {/* ── Begruessung: offen auf dem Hintergrund, keine eigene Box - die
          naechste Karte (TodayCard) ist der einzige wirklich umrandete
          Moment auf der Seite, weil dort tatsaechlich etwas Begrenztes
          (Status + Aktionen) sitzt. Alles davor ist einfach Seiteninhalt. */}
      <div className="stagger-1 flex items-center justify-between pt-1">
        <div>
          <p className="greet-ar" style={{ fontFamily: 'var(--font-amiri)', fontSize: 15, color: 'var(--app-gold)', direction: 'rtl', margin: '0 0 1px' }}>
            <span>السلام</span> <span>عليكم</span> <span>ورحمة</span> <span>الله</span> <span>وبركاته</span>
          </p>
          <p className="greet-name-anim text-base font-semibold" style={{ color: 'var(--app-text)', margin: 0 }}>
            Salam, {firstName}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="relative w-9 h-9 shrink-0"
            title="20 Jahre Bashier Moschee"
            style={{ filter: 'drop-shadow(0 0 10px var(--app-gold-glow))' }}>
            <Image src="/jubilaeum.png" alt="20 Jahre Bashier Moschee" fill className="object-contain" />
          </div>
          <button
            onClick={() => router.push('/profile')}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-lg active:scale-[0.97] transition-transform"
            style={{ background: 'linear-gradient(135deg, var(--app-gold-dim), var(--app-card))', border: '1px solid var(--app-gold)' }}
          >
            {emoji}
          </button>
        </div>
      </div>

      {/* ── Adhan-Zitat: direkt auf der Seite, ohne Rahmen/Flaeche ── */}
      <div className="stagger-2 flex flex-col items-center gap-1.5 px-2">
        <p className="text-2xl text-center whitespace-nowrap"
          style={{ fontFamily: 'var(--font-amiri)', color: 'var(--app-gold)', direction: 'rtl', textShadow: '0 0 20px var(--app-gold-glow)' }}>
          حَيَّ عَلَىٰ ٱلصَّلَاةِ · حَيَّ عَلَىٰ ٱلْفَلَاحِ
        </p>
        <p className="text-xs text-center" style={{ color: 'var(--app-text2)' }}>
          „Kommt zum Gebet, kommt zum Erfolg"
        </p>
      </div>

      {/* ── Heute: Gebet & Fahrt ── */}
      <div className="stagger-2">
        <TodayCard
          allPrayers={allPrayers}
          nextPrayer={nextPrayer}
          selectedPrayer={selectedPrayer}
          onSelectPrayer={setSelectedPrayer}
          isApproved={isApproved}
          commitmentCount={commitmentCount}
          isCommitted={isCommitted}
          togglingCommit={togglingCommit}
          popCommit={popCommit}
          onToggleCommit={handleToggleCommitment}
          rideRequestCount={rideRequestCount}
          myRideRequest={myRideRequest}
          togglingRequest={togglingRequest}
          onToggleRequest={handleToggleRideRequest}
          driverMaybeCount={driverMaybeCount}
          myDriverMaybe={myDriverMaybe}
          togglingMaybe={togglingMaybe}
          onToggleMaybe={handleToggleDriverMaybe}
          activeDriverRide={activeDriverRide}
          activePassengerRide={activePassengerRide}
          todayRiderCount={todayRiderCount}
          availableDrivers={availableDrivers}
          onOfferRide={() => router.push('/select-prayer?role=driver')}
          onOpenDriverRide={() => router.push('/driver/dashboard')}
          onOpenPassengerRide={() => router.push(`/passenger/dashboard?rideId=${activePassengerRide?.rideId}`)}
        />
      </div>

      {/* ── Benachrichtigungen aktivieren ── */}
      {notifPerm !== 'granted' && (
        <div className="stagger-2 rounded-xl p-4 flex items-center justify-between gap-3 cursor-pointer"
          style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}
          onClick={async () => {
            if (Capacitor.isNativePlatform()) {
              if (notifPerm === 'denied') { router.push('/profile'); return; }
              const requested = await PushNotifications.requestPermissions();
              const granted = requested.receive === 'granted';
              setNotifPerm(granted ? 'granted' : 'denied');
              // Token-Speicherung uebernimmt NativePushManager.tsx ueber
              // seinen globalen 'registration'-Listener - register() hier
              // loest den nur aus.
              if (granted) await PushNotifications.register();
              return;
            }

            if (!('Notification' in window)) return;
            if (notifPerm === 'denied') { router.push('/profile'); return; }
            const result = await Notification.requestPermission();
            setNotifPerm(result);
            if (result === 'granted' && 'serviceWorker' in navigator && 'PushManager' in window) {
              try {
                const reg = await navigator.serviceWorker.register('/sw.js');
                await navigator.serviceWorker.ready;
                const sub = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
                });
                const { data: sessionData } = await supabase.auth.getSession();
                const token = sessionData?.session?.access_token;
                if (token) {
                  await fetch('/api/push-subscribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify(sub.toJSON()),
                  });
                }
              } catch (_) {}
            }
          }}>
          <div className="flex items-center gap-3">
            <Bell size={18} style={{ color: 'var(--app-gold)' }} />
            <div>
              <p className="text-sm font-bold" style={{ color: 'var(--app-gold)' }}>
                {notifPerm === 'denied' ? 'Benachrichtigungen blockiert' : 'Gebets-Erinnerungen aktivieren'}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--app-text2)' }}>
                {notifPerm === 'denied' ? 'Tippe um es in den Einstellungen zu entsperren' : '25 Min. vor jedem Gebet erinnert werden'}
              </p>
            </div>
          </div>
          <ArrowRight size={16} style={{ color: 'var(--app-gold)', flexShrink: 0 }} />
        </div>
      )}

      {/* ── Warnungen ── */}
      {missingData && (
        <div onClick={() => router.push('/profile')}
          className="stagger-2 rounded-xl p-4 flex items-start gap-3 cursor-pointer"
          style={{ background: 'rgba(240,98,146,0.1)', border: '1px solid rgba(240,98,146,0.3)' }}>
          <AlertTriangle className="shrink-0 mt-0.5" style={{ color: 'var(--app-rose)' }} size={18} />
          <div>
            <p className="text-sm font-bold" style={{ color: 'var(--app-rose)' }}>Profil unvollständig</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--app-text2)' }}>Bitte Daten vervollständigen.</p>
          </div>
        </div>
      )}

      {!isApproved && !missingData && (
        <div className="stagger-2 rounded-xl p-4 flex items-center gap-3"
          style={{ background: 'rgba(201,162,60,0.1)', border: '1px solid rgba(201,162,60,0.3)' }}>
          <Loader2 className="h-5 w-5 animate-spin shrink-0" style={{ color: 'var(--app-gold)' }} />
          <div>
            <p className="font-bold text-sm" style={{ color: 'var(--app-gold)' }}>Warte auf Freigabe</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--app-text2)' }}>Ein Admin prüft deine ID.</p>
          </div>
        </div>
      )}

      {/* ── Bento-Paar 1: Zikr + Termine ──
          Spaltenverhaeltnis 1fr/1.3fr wie im Mockup statt gleicher
          Breite - die beiden Kacheln sollen bewusst unterschiedlich
          gross wirken, nicht wie zwei haelftig geteilte Boxen. */}
      <div className="stagger-3 grid gap-3" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.3fr)' }}>
        <ZikrWidget userId={user.id} />

        <div onClick={() => router.push('/events')}
          className="app-card app-card-hover-blue p-4 cursor-pointer flex flex-col justify-between"
          style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
          {upcomingEvents.length > 0 ? (() => {
            const e = upcomingEvents[0];
            const d = new Date(e.event_date);
            return (
              <>
                <div className="inline-flex flex-col items-center self-start rounded-lg px-2 py-1 mb-2"
                  style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
                  <span className="text-[9px] font-bold uppercase" style={{ color: 'var(--app-text2)' }}>
                    {d.toLocaleDateString('de-DE', { weekday: 'short' })}
                  </span>
                  <span className="text-sm font-extrabold leading-tight" style={{ color: 'var(--app-text)' }}>
                    {d.getDate()}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold leading-snug line-clamp-2" style={{ color: 'var(--app-text)' }}>
                    {e.title}
                  </p>
                  <p className="text-[10px] mt-1" style={{ color: 'var(--app-text3)' }}>Nächster Termin</p>
                </div>
              </>
            );
          })() : (
            <>
              <Calendar size={18} style={{ color: 'var(--app-text3)' }} />
              <p className="text-xs italic" style={{ color: 'var(--app-text3)' }}>
                Keine anstehenden Termine.
              </p>
            </>
          )}
        </div>
      </div>

      {/* ── Bento-Paar 2: Namaz Lernen + Qibla ──
          Aus dem Mockup uebernommen: Lernen als kompakte Ring+Text-Zeile
          (gleiche conic-gradient-Ring-Technik wie die Abschnitts-Ringe auf
          /learn selbst, nur groesser), Qibla auf ein reines Icon mit Label
          reduziert statt der vorherigen zwei Textzeilen. Blau statt Gold
          fuer Lernen und 1.2fr/1fr-Spaltenverhaeltnis, beides exakt wie
          im Mockup. */}
      <div className="stagger-5 grid gap-3" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)' }}>
        <div
          onClick={() => router.push('/learn')}
          className="app-card p-4 flex items-center gap-2.5 cursor-pointer active:opacity-80 transition-opacity"
          style={{ background: 'var(--app-blue-dim)', border: '1px solid var(--app-blue)', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
        >
          <div className="relative w-10 h-10 rounded-full shrink-0"
            style={{ background: `conic-gradient(var(--app-blue) ${learnTotal ? (learnDone / learnTotal) * 360 : 0}deg, var(--app-border) 0deg)` }}>
            <div className="absolute inset-[3px] rounded-full flex items-center justify-center" style={{ background: 'var(--app-card)' }}>
              <span className="text-[9px] font-extrabold" style={{ color: 'var(--app-blue)' }}>
                {learnTotal ? Math.round((learnDone / learnTotal) * 100) : 0}%
              </span>
            </div>
          </div>
          <div className="min-w-0">
            <p className="font-extrabold text-[13px] leading-snug" style={{ color: 'var(--app-blue)' }}>Namaz Lernen</p>
            <p className="text-[10px] mt-0.5" style={{ color: 'var(--app-text2)' }}>{learnDone} von {learnTotal} Wörtern</p>
          </div>
        </div>

        <div
          onClick={() => router.push('/qibla')}
          className="app-card p-4 flex flex-col justify-between cursor-pointer active:opacity-80 transition-opacity"
          style={{ background: 'var(--app-emerald-dim)', border: '1px solid var(--app-emerald)', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
        >
          <div className="w-9 h-9 rounded-full flex items-center justify-center self-end shrink-0"
            style={{ border: '2px solid var(--app-emerald)' }}>
            <Compass size={18} style={{ color: 'var(--app-emerald)' }} />
          </div>
          <p className="font-extrabold text-[13px]" style={{ color: 'var(--app-emerald)' }}>Qibla</p>
        </div>
      </div>

      {/* ── Bento-Paar 3: This Week With Huzoor + Khutba/Dars (ohne Dars
          allein ueber beide Spalten, wie zuvor bei Qibla) ── */}
      <div className="stagger-5 grid grid-cols-2 gap-3">
        <a
          href="https://www.youtube.com/results?search_query=this+week+with+huzoor"
          target="_blank"
          rel="noopener noreferrer"
          className={`app-card p-4 flex flex-col items-start gap-3 active:opacity-60 transition-opacity ${!latestLesson ? 'col-span-2' : ''}`}
          style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', textDecoration: 'none' }}
        >
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: '#FF0000' }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="white"><path d="M8 5v14l11-7z"/></svg>
          </div>
          <div>
            <p className="font-extrabold text-[13px] leading-snug" style={{ color: 'var(--app-text)' }}>This Week With Huzoor</p>
            <p className="text-[10px] mt-0.5" style={{ color: 'var(--app-text3)' }}>YouTube · MTA</p>
          </div>
        </a>

        {latestLesson && (
          <div onClick={() => router.push(`/lessons/${latestLesson.id}`)}
            className="app-card app-card-hover p-4 flex flex-col items-start gap-3 cursor-pointer"
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
              <BookOpen size={20} style={{ color: 'var(--app-gold)' }} />
            </div>
            <div className="w-full">
              <p className="text-[9px] font-bold uppercase tracking-wide" style={{ color: 'var(--app-text3)' }}>
                {LESSON_KIND_LABEL[latestLesson.kind]} · {formatLessonDate(latestLesson.delivered_on)}
              </p>
              <p className="font-extrabold text-[13px] leading-snug mt-0.5 line-clamp-2" style={{ color: 'var(--app-text)' }}>
                {latestLesson.title}
              </p>
              <div className="flex items-center gap-1.5 mt-2">
                <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--app-border)' }}>
                  <div className="h-full rounded-full transition-[width] duration-500"
                    style={{
                      width: `${latestLesson.cardIds.length ? Math.round(100 * lessonLearned / latestLesson.cardIds.length) : 0}%`,
                      background: lessonLearned === latestLesson.cardIds.length && latestLesson.cardIds.length > 0 ? 'var(--app-emerald)' : 'var(--app-gold)',
                    }} />
                </div>
                <span className="text-[9px] font-bold tabular-nums shrink-0" style={{ color: 'var(--app-text2)' }}>
                  {lessonLearned}/{latestLesson.cardIds.length}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Dynamic Quick Links ── */}
      {quickLinks.length > 0 && (
        <div className="stagger-5 space-y-2">
          {quickLinks.map((link) => {
            const isYoutube = /youtube\.com|youtu\.be/i.test(link.url);
            return (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="app-card flex items-center gap-4 p-4 active:opacity-60 transition-opacity"
                style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', textDecoration: 'none' }}
              >
                {isYoutube ? (
                  <span className="shrink-0 flex items-center justify-center rounded-xl" style={{ width: 44, height: 36, background: '#FF0000' }}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="white"><path d="M8 5v14l11-7z"/></svg>
                  </span>
                ) : (
                  <span className="text-3xl shrink-0">{link.emoji || '🔗'}</span>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm" style={{ color: 'var(--app-text)' }}>{link.title}</p>
                  <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--app-text3)' }}>{link.url}</p>
                </div>
                <ArrowRight size={16} style={{ color: 'var(--app-text3)', flexShrink: 0 }} />
              </a>
            );
          })}
        </div>
      )}

      {/* ── Admin ── */}
      {isAdmin && (
        <div className="pt-4" style={{ borderTop: '1px solid var(--app-border)' }}>
          <button onClick={() => router.push('/admin')}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-3 font-semibold text-sm hover:opacity-80 transition-opacity"
            style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', color: 'var(--app-text2)' }}>
            <Settings size={16} /> Admin Bereich
          </button>
        </div>
      )}

      {/* ── Onboarding Overlay ── */}
      {showOnboarding && (() => {
        const slides = [
          {
            icon: '🕌',
            title: 'Willkommen bei Ride 2 Salah',
            text: 'Die App der Bashier Moschee für Gemeinschaftsfahrten zum Gebet.',
          },
          {
            icon: '🚗',
            title: 'Als Fahrer',
            text: 'Biete freie Plätze an. Mitbrüder oder -schwestern sehen dich und können mitfahren — du siehst ihren Standort auf der Karte.',
          },
          {
            icon: '🙋',
            title: 'Als Mitfahrer',
            text: 'Finde eine Fahrt und buche sie mit einem Tipp. Dein Standort wird geteilt damit der Fahrer dich abholen kann.',
          },
        ];
        const slide = slides[onboardingSlide];
        const isLast = onboardingSlide === slides.length - 1;
        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6"
            style={{ background: 'rgba(0,0,0,0.80)' }}>
            <div className="w-full max-w-xs rounded-3xl p-7 flex flex-col items-center text-center gap-5 animate-in zoom-in fade-in duration-300"
              style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>
              <div className="text-5xl">{slide.icon}</div>
              <div>
                <h2 className="text-xl font-extrabold" style={{ color: 'var(--app-text)' }}>{slide.title}</h2>
                <p className="text-sm mt-2 leading-relaxed" style={{ color: 'var(--app-text2)' }}>{slide.text}</p>
              </div>
              {/* Dots */}
              <div className="flex gap-2">
                {slides.map((_, i) => (
                  <div key={i} className="rounded-full transition"
                    style={{ width: i === onboardingSlide ? 20 : 8, height: 8, background: i === onboardingSlide ? 'var(--app-gold)' : 'var(--app-border)' }} />
                ))}
              </div>
              <button
                onClick={() => {
                  if (isLast) {
                    localStorage.setItem('onboarding_v1', '1');
                    setShowOnboarding(false);
                  } else {
                    setOnboardingSlide(s => s + 1);
                  }
                }}
                className="w-full rounded-2xl py-3.5 text-base font-extrabold active:opacity-70 transition-opacity"
                style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', background: 'var(--app-gold)', color: '#fff' }}
              >
                {isLast ? 'Los geht\'s →' : 'Weiter →'}
              </button>
              {!isLast && (
                <button
                  onClick={() => { localStorage.setItem('onboarding_v1', '1'); setShowOnboarding(false); }}
                  className="text-xs active:opacity-60"
                  style={{ color: 'var(--app-text3)', touchAction: 'manipulation' }}
                >
                  Überspringen
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </main>
  );
}
