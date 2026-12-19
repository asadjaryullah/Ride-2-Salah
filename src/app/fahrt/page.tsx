'use client';

import { useEffect, useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { Card } from "@/components/ui/card";
import { Car, Navigation, ChevronRight, User, Clock } from "lucide-react";
import { supabase } from '@/lib/supabase';
import { currentPrayerDay } from '@/lib/date';
import { Skeleton } from '@/components/Skeleton';

type Prayer = { id: string; name: string; time: string };
type Driver = { name: string; freeSeats: number };
type ActiveRide = { kind: 'driver' } | { kind: 'passenger'; rideId: string };

function minutesUntil(time: string): number {
  const [h, m] = time.split(':').map(Number);
  const now = new Date();
  const nowBerlin = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
  const target = new Date(nowBerlin);
  target.setHours(h, m, 0, 0);
  return Math.round((target.getTime() - nowBerlin.getTime()) / 60000);
}

function formatCountdown(mins: number): string {
  if (mins < 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0) return `noch ${h} Std ${m} Min`;
  return `noch ${m} Min`;
}

export default function FahrtPage() {
  const router = useTransitionRouter();

  const [loading, setLoading] = useState(true);
  const [prayers, setPrayers] = useState<Prayer[]>([]);
  const [selected, setSelected] = useState<Prayer | null>(null);
  const [activeRide, setActiveRide] = useState<ActiveRide | null>(null);
  const [nowHHMM, setNowHHMM] = useState('');
  const [drivers, setDrivers] = useState<Driver[]>([]);

  useEffect(() => {
    const update = () => setNowHHMM(new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false }));
    update();
    const interval = setInterval(update, 30_000);
    return () => clearInterval(interval);
  }, []);

  // Heute schon eine Rolle gewaehlt? Dann oben als eigene Kachel anzeigen,
  // statt den Tab direkt ins volle Dashboard springen zu lassen (vorher in
  // BottomNav.tsx) - Antippen der Kachel oeffnet weiterhin die volle Seite.
  useEffect(() => {
    const loadActiveRide = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const today = currentPrayerDay();
      const [{ data: driverRide }, { data: booking }] = await Promise.all([
        supabase.from('rides').select('id').eq('driver_id', user.id).eq('status', 'active').eq('ride_date', today).limit(1).maybeSingle(),
        supabase.from('bookings').select('ride_id, rides!inner(status, ride_date)').eq('passenger_id', user.id).eq('status', 'accepted').eq('rides.status', 'active').eq('rides.ride_date', today).limit(1).maybeSingle(),
      ]);
      if (driverRide) setActiveRide({ kind: 'driver' });
      else if (booking) setActiveRide({ kind: 'passenger', rideId: booking.ride_id });
      else setActiveRide(null);
    };
    loadActiveRide();
  }, []);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase.from('prayer_times').select('id,name,time').order('sort_order', { ascending: true });
      if (data?.length) {
        setPrayers(data);
        const nowHHMMInit = new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false });
        const next = data.find(p => p.time > nowHHMMInit) || data[0];
        setSelected(next);
      }
      setLoading(false);
    };
    load();
  }, []);

  // Verfuegbare Fahrten fuers ausgewaehlte Gebet - gleiche Gender-Filterung
  // wie in passenger/list/page.tsx und TodayCard.
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;

    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      let gender = 'male';
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('gender').eq('id', user.id).single();
        if (profile?.gender) gender = profile.gender;
      }

      const today = currentPrayerDay();
      const { data: ridesData } = await supabase
        .from('rides')
        .select('id,driver_name,seats')
        .eq('prayer_id', selected.id)
        .eq('status', 'active')
        .eq('ride_date', today)
        .eq('driver_gender', gender);

      if (!ridesData?.length) { if (!cancelled) setDrivers([]); return; }

      const rideIds = ridesData.map(r => r.id);
      const { data: bookings } = await supabase.from('bookings').select('ride_id').in('ride_id', rideIds).eq('status', 'accepted');

      const list = ridesData.map(r => {
        const taken = bookings?.filter(b => b.ride_id === r.id).length ?? 0;
        return { name: r.driver_name || 'Fahrer', freeSeats: Math.max(r.seats - taken, 0) };
      });
      if (!cancelled) setDrivers(list);
    };

    load();
    const interval = setInterval(load, 15000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [selected]);

  const nextIndex = prayers.findIndex(p => p.time > nowHHMM);
  const nextPrayerId = nextIndex === -1 ? prayers[0]?.id : prayers[nextIndex].id;
  const mins = selected ? minutesUntil(selected.time) : 0;
  const isNext = selected?.id === nextPrayerId;

  return (
    <main className="min-h-screen flex flex-col items-center p-4 pt-safe pb-nav-safe" style={{ background: 'var(--app-bg)' }}>
      <div className="w-full max-w-md mb-6">
        <h1 className="text-xl font-bold" style={{ color: 'var(--app-text)' }}>Fahrt</h1>
      </div>

      {loading ? (
        <div className="w-full max-w-md space-y-6">
          <Skeleton className="h-24 w-full" />
          <div className="grid grid-cols-5 gap-3">
            <Skeleton className="col-span-3 h-28" />
            <Skeleton className="col-span-2 h-28" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
      ) : (
        <div className="w-full max-w-md space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
          {/* AKTIVE FAHRT - eigene Kachel statt direktem Sprung ins Dashboard */}
          {activeRide && (
            activeRide.kind === 'driver' ? (
              <button onClick={() => router.push('/driver/dashboard')}
                className="w-full flex items-center justify-between gap-3 rounded-2xl p-4 text-left active:scale-[0.97] transition-transform"
                style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 mb-0.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ background: 'var(--app-gold)' }} />
                      <span className="relative inline-flex rounded-full h-2 w-2" style={{ background: 'var(--app-gold)' }} />
                    </span>
                    <span className="text-[9px] font-bold" style={{ color: 'var(--app-gold)' }}>Fahrt läuft</span>
                  </span>
                  <p className="font-extrabold text-base leading-tight" style={{ color: 'var(--app-gold)' }}>Du bist Fahrer</p>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--app-text2)' }}>Navigation &amp; Mitfahrer ansehen</p>
                </div>
                <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
                  <Car size={20} style={{ color: 'var(--app-gold)' }} />
                </span>
              </button>
            ) : (
              <button onClick={() => router.push(`/passenger/dashboard?rideId=${activeRide.rideId}`)}
                className="w-full flex items-center justify-between gap-3 rounded-2xl p-4 text-left active:scale-[0.97] transition-transform"
                style={{ background: 'var(--app-emerald-dim)', border: '1px solid var(--app-emerald)', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 mb-0.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ background: 'var(--app-emerald)' }} />
                      <span className="relative inline-flex rounded-full h-2 w-2" style={{ background: 'var(--app-emerald)' }} />
                    </span>
                    <span className="text-[9px] font-bold" style={{ color: 'var(--app-emerald)' }}>Fahrt läuft</span>
                  </span>
                  <p className="font-extrabold text-base leading-tight" style={{ color: 'var(--app-emerald)' }}>Du fährst mit</p>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--app-text2)' }}>Fahrer-Standort &amp; Details</p>
                </div>
                <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'var(--app-emerald-dim)', border: '1px solid var(--app-emerald)' }}>
                  <User size={20} style={{ color: 'var(--app-emerald)' }} />
                </span>
              </button>
            )
          )}

          {/* AKTUELLES GEBET */}
          {selected && (
            <Card className="p-4 rounded-2xl relative overflow-hidden" style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
              <Clock
                size={110}
                className="absolute pointer-events-none select-none"
                style={{
                  right: -22, top: -28, color: 'var(--app-gold)', opacity: 0.1,
                  WebkitMaskImage: 'linear-gradient(135deg, black, transparent 70%)',
                  maskImage: 'linear-gradient(135deg, black, transparent 70%)',
                }}
              />
              <div className="relative z-10 flex items-center justify-between mb-3">
                <div>
                  <p className="text-xs font-semibold" style={{ color: 'var(--app-gold)' }}>
                    {isNext ? 'Nächstes Gebet' : 'Ausgewählt'}
                  </p>
                  <p className="text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>{selected.name}</p>
                </div>
                {mins >= 0 && (
                  <div className="text-right">
                    <p className="text-sm font-bold" style={{ color: 'var(--app-gold)' }}>{formatCountdown(mins)}</p>
                    <p className="text-xs" style={{ color: 'var(--app-text2)' }}>{selected.time} Uhr</p>
                  </div>
                )}
              </div>

              <div className="relative z-10 flex gap-1 pt-3" style={{ borderTop: '1px solid var(--app-border)' }}>
                {prayers.map((p) => {
                  const active = p.id === selected.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setSelected(p)}
                      className="flex-1 py-1.5 rounded-lg text-center active:scale-[0.97] transition-transform"
                      style={{
                        touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                        background: active ? 'var(--app-gold)' : 'transparent',
                      }}
                    >
                      <span className="block text-[9px] font-bold uppercase" style={{ color: active ? '#fff' : 'var(--app-text3)' }}>{p.name}</span>
                      <span className="block text-[10px] font-bold" style={{ color: active ? '#fff' : 'var(--app-text2)' }}>{p.time}</span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {/* ROLLEN-AUSWAHL - bewusst ungleich breit (3/2 statt 1/1) und mit
              maskierter Hintergrund-Glyphe, gleiches Motiv wie die Namaz-
              Lernen-Kacheln (/learn) - sonst wirkt ein Zwillingspaar
              gleich grosser Boxen schnell nach generischem KI-Raster. */}
          <div className="grid grid-cols-5 gap-3">
            <button
              onClick={() => router.push('/select-prayer?role=driver')}
              className="col-span-3 rounded-2xl p-5 text-left relative overflow-hidden active:scale-[0.97] transition-transform"
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}
            >
              <Car
                size={84}
                className="absolute pointer-events-none select-none"
                style={{
                  right: -16, bottom: -20, color: 'var(--app-gold)', opacity: 0.12,
                  WebkitMaskImage: 'linear-gradient(135deg, black, transparent 70%)',
                  maskImage: 'linear-gradient(135deg, black, transparent 70%)',
                }}
              />
              <div className="relative z-10">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: 'rgba(201,162,60,0.2)', border: '1px solid var(--app-gold)' }}>
                  <Car size={20} style={{ color: 'var(--app-gold)' }} />
                </div>
                <p className="font-extrabold text-[15px]" style={{ color: 'var(--app-gold)' }}>Fahrer</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--app-text2)' }}>Plätze anbieten</p>
              </div>
            </button>

            <button
              onClick={() => router.push('/select-prayer?role=passenger')}
              className="col-span-2 rounded-2xl p-4 text-left relative overflow-hidden active:scale-[0.97] transition-transform"
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', background: 'var(--app-blue-dim)', border: '1px solid var(--app-blue)' }}
            >
              <Navigation
                size={60}
                className="absolute pointer-events-none select-none"
                style={{
                  right: -10, bottom: -14, color: 'var(--app-blue)', opacity: 0.12,
                  WebkitMaskImage: 'linear-gradient(135deg, black, transparent 70%)',
                  maskImage: 'linear-gradient(135deg, black, transparent 70%)',
                }}
              />
              <div className="relative z-10">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: 'rgba(91,127,255,0.15)', border: '1px solid var(--app-blue)' }}>
                  <Navigation size={20} style={{ color: 'var(--app-blue)' }} />
                </div>
                <p className="font-extrabold text-[15px]" style={{ color: 'var(--app-blue)' }}>Mitfahrer</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--app-text2)' }}>Fahrt finden</p>
              </div>
            </button>
          </div>

          {/* VERFUEGBARE FAHRTEN */}
          <div className="space-y-2">
            <h2 className="text-base font-bold" style={{ color: 'var(--app-text2)' }}>
              Fahrten zum {selected?.name ?? '...'}
            </h2>

            {drivers.length === 0 ? (
              <p className="text-xs italic" style={{ color: 'var(--app-text3)' }}>
                Noch niemand angemeldet — sei der Erste!
              </p>
            ) : (
              drivers.map((d, i) => (
                <Card
                  key={i}
                  onClick={() => selected && router.push(`/passenger/list?prayer=${selected.id}&time=${selected.time}&name=${encodeURIComponent(selected.name)}`)}
                  className="flex items-center gap-3 p-3 rounded-xl cursor-pointer active:scale-[0.97] transition-transform"
                  style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}
                >
                  <div className="p-2 rounded-full" style={{ background: 'var(--app-gold-dim)' }}>
                    <Car size={16} style={{ color: 'var(--app-gold)' }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm truncate" style={{ color: 'var(--app-text)' }}>{d.name}</p>
                    <p className="text-xs" style={{ color: 'var(--app-text3)' }}>
                      {d.freeSeats > 0 ? `${d.freeSeats} ${d.freeSeats === 1 ? 'Platz' : 'Plätze'} frei` : 'Voll besetzt'}
                    </p>
                  </div>
                  <ChevronRight size={16} style={{ color: 'var(--app-text3)' }} />
                </Card>
              ))
            )}
          </div>
        </div>
      )}
    </main>
  );
}
