'use client';

import { useState, useEffect, useRef } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { supabase } from '@/lib/supabase';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  User, Phone, Save, Loader2, Calendar, BadgeInfo, Lock, MessageSquareWarning, List, LogOut, Trash2, AlertTriangle,
  Settings, BarChart2, TrendingUp, Car, Footprints, ChevronLeft, ChevronRight, Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import LocationSettings from '@/components/LocationSettings';
import MosqueGeofenceSettings from '@/components/MosqueGeofenceSettings';
import ThemeSettings from '@/components/ThemeSettings';
import { openWhatsAppChat } from '@/lib/share';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { fireConfetti } from '@/components/Confetti';

const ADMIN_WHATSAPP = "+4915904273761";

export default function ProfilePage() {
  const router = useTransitionRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'settings' | 'stats'>('stats');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteCountdown, setDeleteCountdown] = useState(10);

  useEffect(() => {
    if (!showDeleteConfirm || deleteCountdown <= 0) return;
    const timer = setTimeout(() => setDeleteCountdown(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [showDeleteConfirm, deleteCountdown]);

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const res = await fetch('/api/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Konto konnte nicht gelöscht werden.');
      }
      await supabase.auth.signOut();
      router.replace('/login');
    } catch (err: any) {
      toast.error(err?.message || 'Konto konnte nicht gelöscht werden.');
      setDeletingAccount(false);
      setShowDeleteConfirm(false);
    }
  };

  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    gender: 'male',
    memberId: ''
  });
  const [userId, setUserId] = useState<string | null>(null);
  const [isGenderLocked, setIsGenderLocked] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.push('/login'); return; }

        setUserId(user.id);

        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();

        if (profile) {
          setFormData({
            fullName: profile.full_name || '',
            phone: profile.phone || '',
            gender: profile.gender || 'male',
            memberId: profile.member_id || ''
          });
          if (profile.gender) setIsGenderLocked(true);
        }
      } catch (err) {
        console.error("Fehler beim Laden:", err);
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, [router]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('profiles').upsert({
        id: userId,
        full_name: formData.fullName,
        phone: formData.phone,
        gender: formData.gender,
        member_id: formData.memberId
      });
      if (error) throw error;
      toast.success("Profil gespeichert!");
      router.refresh();
      router.push('/');
    } catch (error: any) {
      toast.error("Fehler: " + error.message);
    } finally {
      setSaving(false);
    }
  };

  const openCalendar = (apiUrl: string) => {
    const host = window.location.host;
    const isAndroid = /Android/i.test(navigator.userAgent);
    const httpsUrl = `https://${host}${apiUrl}`;
    const url = isAndroid
      ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(httpsUrl)}`
      : `webcal://${host}${apiUrl}`;
    if (isAndroid && Capacitor.isNativePlatform()) Browser.open({ url });
    else window.open(url, '_blank');
  };

  const initials = (formData.fullName || '?')
    .trim()
    .split(/\s+/)
    .map(p => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--app-bg)' }}>
        <Loader2 className="animate-spin h-8 w-8" style={{ color: 'var(--app-text2)' }} />
      </div>
    );
  }

  return (
    <main className="min-h-screen flex flex-col items-center p-4 pt-safe pb-nav-safe" style={{ background: 'var(--app-bg)' }}>

      {/* PROFIL-HEADER */}
      <div className="w-full max-w-sm flex flex-col items-center mb-6 mt-4">
        <div
          className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-black mb-3"
          style={{ background: 'var(--app-gold-dim)', color: 'var(--app-gold)', border: '2px solid var(--app-gold)' }}
        >
          {initials}
        </div>
        <h2 className="text-lg font-bold" style={{ color: 'var(--app-text)' }}>{formData.fullName || 'Dein Profil'}</h2>
        {formData.memberId && (
          <p className="text-xs font-semibold" style={{ color: 'var(--app-text3)' }}>ID {formData.memberId}</p>
        )}
      </div>

      {/* REITER */}
      <div className="w-full max-w-sm flex gap-1 mb-4">
        {([
          { id: 'stats', Icon: BarChart2, label: 'Statistik' },
          { id: 'settings', Icon: Settings, label: 'Einstellungen' },
        ] as const).map(({ id, Icon, label }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className="flex-1 py-2.5 px-2 text-sm font-bold rounded-2xl transition flex flex-col items-center gap-1"
            style={activeTab === id
              ? { background: 'var(--app-text)', color: 'var(--app-bg)' }
              : { background: 'var(--app-surface2)', color: 'var(--app-text2)', border: '1px solid var(--app-border)' }
            }
          >
            <Icon size={17} />
            <span className="text-[10px] uppercase tracking-wide">{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'settings' ? (
        <div className="w-full max-w-sm rounded-2xl overflow-hidden" style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>

          <div className="p-6 pb-2">
            <h2 className="text-lg font-bold" style={{ color: 'var(--app-text)' }}>Profil bearbeiten</h2>
            <p className="text-sm mt-0.5" style={{ color: 'var(--app-text2)' }}>Hier kannst du deine Daten ändern.</p>
          </div>

          <div className="p-6">
            <form onSubmit={handleSave} className="space-y-4">

              {/* GESCHLECHT */}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <label className="text-xs font-bold uppercase ml-1" style={{ color: 'var(--app-text2)' }}>Geschlecht</label>
                  {isGenderLocked && (
                    <span className="text-[10px] flex items-center gap-1" style={{ color: 'var(--app-text3)' }}>
                      <Lock size={10} /> Festgelegt
                    </span>
                  )}
                </div>
                <div className={`grid grid-cols-2 gap-2 ${isGenderLocked ? 'opacity-60 cursor-not-allowed' : ''}`}>
                  <div
                    onClick={() => !isGenderLocked && setFormData({...formData, gender: 'male'})}
                    className="rounded-xl border-2 p-3 text-center transition flex flex-col items-center gap-1"
                    style={{
                      borderColor: formData.gender === 'male' ? 'var(--app-gold)' : 'var(--app-border)',
                      background: formData.gender === 'male' ? 'var(--app-gold-dim)' : 'var(--app-card)',
                      color: formData.gender === 'male' ? 'var(--app-gold)' : 'var(--app-text2)',
                      cursor: isGenderLocked ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span className="text-xl">🧔🏻‍♂️</span>
                    <span className="text-sm font-bold">Bruder</span>
                  </div>
                  <div
                    onClick={() => !isGenderLocked && setFormData({...formData, gender: 'female'})}
                    className="rounded-xl border-2 p-3 text-center transition flex flex-col items-center gap-1"
                    style={{
                      borderColor: formData.gender === 'female' ? 'var(--app-rose)' : 'var(--app-border)',
                      background: formData.gender === 'female' ? 'rgba(240,98,146,0.12)' : 'var(--app-card)',
                      color: formData.gender === 'female' ? 'var(--app-rose)' : 'var(--app-text2)',
                      cursor: isGenderLocked ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span className="text-xl">🧕🏻</span>
                    <span className="text-sm font-bold">Schwester</span>
                  </div>
                </div>
              </div>

              {/* ID NUMMER */}
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase ml-1" style={{ color: 'var(--app-text2)' }}>ID-Nummer</label>
                <div className="relative">
                  <BadgeInfo className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--app-text3)' }} />
                  <Input value={formData.memberId} onChange={(e) => setFormData({...formData, memberId: e.target.value})} className="pl-9" placeholder="z.B. 12345" />
                </div>
              </div>

              {/* NAME */}
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase ml-1" style={{ color: 'var(--app-text2)' }}>Name</label>
                <div className="relative">
                  <User className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--app-text3)' }} />
                  <Input value={formData.fullName} onChange={(e) => setFormData({...formData, fullName: e.target.value})} className="pl-9" placeholder="Dein Name" />
                </div>
              </div>

              {/* HANDY */}
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase ml-1" style={{ color: 'var(--app-text2)' }}>Handynummer</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--app-text3)' }} />
                  <Input value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} className="pl-9" type="tel" placeholder="0176..." />
                </div>
              </div>

              <button type="submit" className="btn-gold w-full mt-4" disabled={saving}>
                {saving ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />}
                Speichern
              </button>
            </form>

            {/* EINSTELLUNGEN */}
            <div className="mt-8 pt-6 space-y-6" style={{ borderTop: '1px solid var(--app-border)' }}>

              {/* DARSTELLUNG */}
              <div>
                <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--app-text)' }}>Darstellung</h3>
                <p className="text-xs mb-3" style={{ color: 'var(--app-text2)' }}>Hell, dunkel, oder automatisch nach Systemeinstellung.</p>
                <ThemeSettings />
              </div>

              {/* PUSH */}
              <div>
                <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--app-text)' }}>Benachrichtigungen</h3>
                <p className="text-xs" style={{ color: 'var(--app-text2)' }}>Push-Benachrichtigungen werden beim ersten Öffnen der App aktiviert.</p>
              </div>

              {/* GPS */}
              <div>
                <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--app-text)' }}>GPS / Standort</h3>
                <p className="text-xs mb-3" style={{ color: 'var(--app-text2)' }}>Wird benötigt, damit Fahrer und Mitfahrer sich finden.</p>
                <LocationSettings />
              </div>

              {/* ANKUNFTSERKENNUNG (iOS-Geofencing) */}
              <div>
                <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--app-text)' }}>Automatische Ankunftserkennung</h3>
                <p className="text-xs mb-3" style={{ color: 'var(--app-text2)' }}>
                  Erfasst deinen Besuch in der Moschee automatisch in der Statistik - auch wenn die App geschlossen ist.
                </p>
                <MosqueGeofenceSettings />
              </div>

              {/* KALENDER */}
              <div>
                <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--app-text)' }}>Kalender</h3>
                <p className="text-xs mb-3" style={{ color: 'var(--app-text2)' }}>Wähle, was du im Handy-Kalender sehen möchtest.</p>

                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity hover:opacity-80"
                    style={{ background: 'rgba(251,146,60,0.12)', border: '1px solid rgba(251,146,60,0.3)', color: '#c2410c' }}
                    onClick={() => openCalendar('/api/calendar-events')}
                  >
                    <Calendar size={18} /> Veranstaltungen (Abo)
                  </button>

                  <button
                    type="button"
                    className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity hover:opacity-80"
                    style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text2)' }}
                    onClick={() => openCalendar('/api/calendar')}
                  >
                    <Calendar size={18} /> Gebetszeiten (Abo)
                  </button>

                  <button
                    type="button"
                    className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity hover:opacity-80"
                    style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text2)' }}
                    onClick={() => router.push('/events')}
                  >
                    <List size={18} /> Liste ansehen (Web)
                  </button>
                </div>
              </div>

              {/* SUPPORT */}
              <div className="pt-4" style={{ borderTop: '1px dashed var(--app-border)' }}>
                <h3 className="text-sm font-bold mb-2" style={{ color: 'var(--app-text)' }}>Hilfe & Support</h3>
                <button
                  type="button"
                  onClick={() => openWhatsAppChat(ADMIN_WHATSAPP.replace(/[^0-9]/g, ''), "Salam, ich habe einen Fehler in der App gefunden:")}
                  className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity hover:opacity-80"
                  style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text2)' }}
                >
                  <MessageSquareWarning size={18} /> Fehler melden (WhatsApp)
                </button>
              </div>

              {/* ABMELDEN */}
              <div className="pt-4" style={{ borderTop: '1px dashed var(--app-border)' }}>
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity hover:opacity-80"
                  style={{ background: 'rgba(240,98,146,0.08)', border: '1px solid rgba(240,98,146,0.25)', color: 'var(--app-rose)' }}
                  onClick={async () => {
                    await supabase.auth.signOut();
                    router.replace('/login');
                  }}
                >
                  <LogOut size={18} /> Abmelden
                </button>
              </div>

              {/* KONTO LÖSCHEN */}
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => { setDeleteCountdown(10); setShowDeleteConfirm(true); }}
                  className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity hover:opacity-80"
                  style={{ background: 'rgba(240,98,146,0.08)', border: '1px solid rgba(240,98,146,0.25)', color: 'var(--app-rose)' }}
                >
                  <Trash2 size={18} /> Konto löschen
                </button>
              </div>

            </div>
          </div>
        </div>
      ) : (
        <StatsTab />
      )}

      {/* ── KONTO LÖSCHEN: Bestaetigung ──
          Gleiches Bottom-Sheet-Muster wie "Termin bearbeiten" in
          admin/page.tsx, hier mit deutlicher Warnung statt eines
          Formulars - Apple verlangt einen Bestaetigungsschritt vor dem
          endgueltigen Loeschen (Guideline 5.1.1(v)). */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-end"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => !deletingAccount && setShowDeleteConfirm(false)}
        >
          <div
            className="w-full rounded-t-3xl animate-in slide-in-from-bottom-4 duration-300"
            style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-center pt-4 pb-2">
              <div className="w-10 h-1 rounded-full" style={{ background: 'var(--app-border)' }} />
            </div>

            <div className="px-6 pb-2 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle size={22} className="shrink-0 mt-0.5" style={{ color: 'var(--app-rose)' }} />
                <div>
                  <h3 className="text-base font-extrabold" style={{ color: 'var(--app-text)' }}>Konto wirklich löschen?</h3>
                  <p className="text-sm mt-1" style={{ color: 'var(--app-text2)' }}>
                    Dein Profil, alle Zusagen, Fahrten, Zikr- und Besuchsdaten werden unwiderruflich gelöscht.
                    Das kann nicht rückgängig gemacht werden.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={deletingAccount || deleteCountdown > 0}
                className="w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-opacity active:scale-[0.97] transition-transform disabled:opacity-60"
                style={{ background: 'var(--app-rose)', color: '#fff' }}
              >
                {deletingAccount
                  ? <><Loader2 size={16} className="animate-spin" /> Wird gelöscht…</>
                  : deleteCountdown > 0
                  ? <>Ja, endgültig löschen ({deleteCountdown})</>
                  : <><Trash2 size={16} /> Ja, Konto endgültig löschen</>}
              </button>

              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deletingAccount}
                className="w-full py-3 rounded-xl text-sm font-semibold active:scale-[0.97] transition-transform disabled:opacity-60"
                style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text3)' }}
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/* Statistik - 1:1 aus dem frueheren /history uebernommen (Zeilen ~683-745),
   nur der Ort auf dem Screen aendert sich: vorher hinter einer unnoetigen
   Tab-Leiste auf /history, jetzt als Reiter direkt im Profil. */
// Monatsziele fuer die Ring-Anzeige - feste Richtwerte statt einstellbarer
// Ziele, um den Umfang klein zu halten; koennen spaeter editierbar werden,
// falls gewuenscht.
const VISIT_GOAL = 10;
const ZIKR_GOAL = 20;
const LEARN_GOAL = 30;
const RING_R_OUTER = 50;
const RING_R_MID = 38;
const RING_R_INNER = 26;
const RING_C_OUTER = 2 * Math.PI * RING_R_OUTER;
const RING_C_MID = 2 * Math.PI * RING_R_MID;
const RING_C_INNER = 2 * Math.PI * RING_R_INNER;

function ringDash(value: number, goal: number, circumference: number) {
  const pct = goal > 0 ? Math.min(value / goal, 1) : 0;
  return `${(pct * circumference).toFixed(1)} ${circumference.toFixed(1)}`;
}

function StatsTab() {
  const [loading, setLoading] = useState(true);
  const [allRides, setAllRides] = useState<any[]>([]);
  // Wie viele EINZELNE Gebete (Fajr/Dhuhr/Asr/Maghrib/Isha) an einem Tag
  // GPS-bestaetigt wurden - getrennt von allRides/visitDates, die pro Tag
  // bewusst nur EINEN Eintrag halten (fuer die Tage-basierte Monatszahl und
  // die Fahrer/Mitfahrer/Zu-Fuss-Einordnung). Ohne diese separate Zaehlung
  // zeigte der Kalender-Ring selbst bei mehreren Gebeten am selben Tag immer
  // nur "1x", weil die Quelle dafuer schon auf einen Eintrag pro Tag
  // zusammengefasst war, bevor ueberhaupt gezaehlt wurde.
  const [dailyPrayerCounts, setDailyPrayerCounts] = useState<Record<string, number>>({});
  const [eventVisits, setEventVisits] = useState<{ date: string }[]>([]);
  const [zikrDays, setZikrDays] = useState<{ date: string }[]>([]);
  const [learnedWordCount, setLearnedWordCount] = useState(0);
  // Ziel-Ringe und Kalenderansicht als zwei Seiten einer wischbaren
  // Karte statt eines Pfeils zum Auf-/Zuklappen - "Kalender neben den
  // Ringen", nicht darunter versteckt.
  const [statsPage, setStatsPage] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth === 0) return;
    setStatsPage(Math.round(el.scrollLeft / el.clientWidth));
  };
  const [viewDate, setViewDate] = useState(new Date());

  useEffect(() => {
    // Namaz-Lernen-Fortschritt liegt nur lokal (localStorage, siehe
    // src/app/learn/page.tsx), nicht in Supabase - direkt hier mitlesen
    // statt eine zweite Datenquelle dafuer anzulegen.
    try {
      const saved = localStorage.getItem('namaz_learn_v4');
      if (saved) {
        const progress = JSON.parse(saved) as Record<string, { learned?: boolean }>;
        setLearnedWordCount(Object.values(progress).filter(p => p?.learned).length);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      // mosque_visits ist die einzige Quelle fuer tatsaechliche Anwesenheit
      // (GPS-bestaetigt, siehe MosqueDetector.tsx/MosqueGeofencePlugin.swift)
      // - eine abgeschlossene Fahrt oder Buchung allein zaehlt NICHT mehr
      // automatisch als Besuch, weil sie das nicht zuverlaessig belegt (z.B.
      // nur abgesetzt, nicht selbst mitgegangen). Fahrer/Mitfahrer dienen nur
      // noch dazu, einen bestaetigten Besuchstag zusaetzlich zu beschriften.
      const { data: visitData } = await supabase.from('mosque_visits').select('visit_date').eq('user_id', user.id);
      const visitDates = new Set((visitData ?? []).map(v => v.visit_date));

      // Pro Tag zaehlen statt nur "war da" (Set) - mosque_visits hat eine
      // eigene Zeile je Gebet (eindeutig ueber user_id+prayer_name+visit_date,
      // siehe MosqueDetector.tsx), ein Tag mit 3 bestaetigten Gebeten liefert
      // hier also 3 Zeilen mit demselben visit_date.
      const prayerCounts: Record<string, number> = {};
      for (const v of visitData ?? []) {
        prayerCounts[v.visit_date] = (prayerCounts[v.visit_date] ?? 0) + 1;
      }
      setDailyPrayerCounts(prayerCounts);

      const { data: driverData } = await supabase.from('rides').select('ride_date').eq('driver_id', user.id).eq('status', 'completed');
      const driverDates = new Set((driverData ?? []).map(r => r.ride_date));

      const { data: myBookings } = await supabase.from('bookings').select('ride_id').eq('passenger_id', user.id);
      let passengerDates = new Set<string>();
      if (myBookings?.length) {
        const rideIds = myBookings.map(b => b.ride_id);
        const { data: completedRides } = await supabase.from('rides').select('ride_date').in('id', rideIds).eq('status', 'completed');
        passengerDates = new Set((completedRides ?? []).map(r => r.ride_date));
      }

      const confirmedVisits = Array.from(visitDates).map(date => ({
        date,
        role: driverDates.has(date) ? ('driver' as const) : passengerDates.has(date) ? ('passenger' as const) : ('walk-in' as const),
      }));

      // Termin-Anwesenheit (Tanzeem-Events) separat gezaehlt, nicht mit in
      // "Gebete" gemischt - ein Termin ist kein Gebet, auch wenn beides
      // GPS-bestaetigte Anwesenheit ist.
      const { data: eventVisitData } = await supabase.from('event_visits').select('visit_date').eq('user_id', user.id);
      setEventVisits((eventVisitData ?? []).map(v => ({ date: v.visit_date })));

      // Zikr-Tage: Tage, an denen mindestens einer der drei Zaehler
      // tatsaechlich hochgezaehlt wurde (0/0/0-Zeilen zaehlen nicht als
      // "praktiziert") - gleiche Tabelle wie ZikrWidget auf der Startseite.
      const { data: zikrLogData } = await supabase
        .from('zikr_logs')
        .select('log_date,zikr1_count,zikr2_count,zikr3_count')
        .eq('user_id', user.id);
      const practicedDays = (zikrLogData ?? [])
        .filter(z => (z.zikr1_count ?? 0) > 0 || (z.zikr2_count ?? 0) > 0 || (z.zikr3_count ?? 0) > 0)
        .map(z => ({ date: z.log_date }));
      setZikrDays(practicedDays);

      setAllRides(confirmedVisits);
      setLoading(false);
    };
    load();
  }, []);

  const nextMonth = () => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1));
  const prevMonth = () => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1));

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const monthName = viewDate.toLocaleString('de-DE', { month: 'long' });
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let startDay = new Date(year, month, 1).getDay();
  startDay = startDay === 0 ? 6 : startDay - 1;

  const currentMonthRides = allRides.filter(r => {
    const [y, m] = r.date.split('-');
    return parseInt(y) === year && parseInt(m) === month + 1;
  });
  const totalCount = currentMonthRides.length;
  const driverCount = currentMonthRides.filter(r => r.role === 'driver').length;
  const passengerCount = currentMonthRides.filter(r => r.role === 'passenger').length;
  const walkInCount = currentMonthRides.filter(r => r.role === 'walk-in').length;

  const eventCount = eventVisits.filter(v => {
    const [y, m] = v.date.split('-');
    return parseInt(y) === year && parseInt(m) === month + 1;
  }).length;

  const zikrDayCount = zikrDays.filter(v => {
    const [y, m] = v.date.split('-');
    return parseInt(y) === year && parseInt(m) === month + 1;
  }).length;

  /* Konfetti nur GENAU einmal pro Monat und Ziel, dauerhaft gemerkt in
     localStorage statt in einem Ref - ein Ref vergisst beim naechsten
     Aufruf der Profil-Seite wieder, dass schon gefeiert wurde, und wuerde
     den Effekt bei jedem erneuten Oeffnen auslösen, obwohl das Ziel schon
     laenger erreicht ist. Ausserdem nur fuer den echten aktuellen Monat -
     beim Durchblaettern vergangener Monate im Kalender soll gar nichts
     feuern, das waere nur ein Rueckblick, kein neu erreichtes Ziel. */
  useEffect(() => {
    if (loading) return;
    const today = new Date();
    if (year !== today.getFullYear() || month !== today.getMonth()) return;
    const monthKey = `${year}-${month}`;

    const celebrateOnce = (storageKey: string, reached: boolean, colorVar: string) => {
      if (!reached) return;
      const full = `confetti_${storageKey}_${monthKey}`;
      if (localStorage.getItem(full)) return;
      localStorage.setItem(full, '1');
      fireConfetti(colorVar);
    };
    celebrateOnce('visit_goal', totalCount >= VISIT_GOAL, '--app-emerald');
    celebrateOnce('zikr_goal', zikrDayCount >= ZIKR_GOAL, '--app-rose');
    celebrateOnce('learn_goal', learnedWordCount >= LEARN_GOAL, '--app-blue');
  }, [loading, year, month, totalCount, zikrDayCount, learnedWordCount]);

  const getDailyCount = (day: number) => {
    const dayStr = day.toString().padStart(2, '0');
    const fullDate = `${year}-${(month + 1).toString().padStart(2, '0')}-${dayStr}`;
    return dailyPrayerCounts[fullDate] ?? 0;
  };

  const getRingStyle = (count: number) => {
    const p = Math.min(count * 20, 100);
    let c = 'var(--app-border)';
    if (count >= 5) c = 'var(--app-emerald)';
    else if (count >= 3) c = 'var(--app-blue)';
    else if (count > 0) c = 'var(--app-gold)';
    return { background: `conic-gradient(${c} ${p}%, var(--app-surface2) 0)` };
  };

  if (loading) {
    return <div className="py-10"><Loader2 className="animate-spin mx-auto" style={{ color: 'var(--app-text3)' }} /></div>;
  }

  return (
    <div className="w-full max-w-sm space-y-6 animate-in fade-in duration-300">
      {/* Bento-Behandlung wie /fahrt und /learn: eigene Tonfarbe statt
          neutraler Karte, maskierte Hintergrund-Glyphe. Die Zahl selbst
          bekommt denselben OKLCH-Verlauf wie die Ziel-Ringe darunter
          (Textfarbe statt Ringfarbe), damit beide Statistik-Elemente
          sich konsistent "gradient" statt "platter Volltonfarbe" anfuehlen. */}
      <Card className="col-span-2 p-5 shadow-xl rounded-3xl flex justify-between items-center relative overflow-hidden" style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
        <TrendingUp
          size={120}
          className="absolute pointer-events-none select-none"
          style={{
            right: -24, bottom: -30, color: 'var(--app-gold)', opacity: 0.12,
            WebkitMaskImage: 'linear-gradient(135deg, black, transparent 70%)',
            maskImage: 'linear-gradient(135deg, black, transparent 70%)',
          }}
        />
        <div className="relative z-10">
          <p className="text-xs uppercase font-bold tracking-widest mb-1" style={{ color: 'var(--app-gold)' }}>{monthName}</p>
          <div className="flex items-baseline gap-2">
            <span
              className="text-5xl font-black"
              style={{
                backgroundImage: 'linear-gradient(135deg, color-mix(in oklch, var(--app-gold) 55%, white), var(--app-gold))',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
              }}
            >{totalCount}</span>
            <span className="text-sm font-medium" style={{ color: 'var(--app-text2)' }}>Gebete</span>
          </div>
        </div>
        <div className="p-3 rounded-full relative z-10" style={{ background: 'var(--app-surface2)', color: 'var(--app-gold)' }}><TrendingUp size={32} /></div>
      </Card>

      <div>
        <div
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
          style={{ scrollbarWidth: 'none' }}
        >
          <div className="shrink-0 snap-start w-full px-0.5">
            <div className="p-5 rounded-3xl flex flex-col items-center gap-4 shadow-sm" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
              <svg width="140" height="140" viewBox="0 0 120 120" style={{ transform: 'rotate(-90deg)' }}>
                {/* Erster echter OKLCH-Testfall (siehe Chat): Verlauf statt
                    Volltonfarbe je Ring, heller Start ueber color-mix in
                    oklch (nicht srgb) gemischt - oklch interpoliert
                    perzeptuell gleichmaessiger, daher wirkt der Uebergang
                    weicher statt ueber einen muddy mittleren Farbton zu
                    laufen, wie es srgb-Mixing oft tut. */}
                <defs>
                  <linearGradient id="goalGradientEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="color-mix(in oklch, var(--app-emerald) 50%, white)" />
                    <stop offset="100%" stopColor="var(--app-emerald)" />
                  </linearGradient>
                  <linearGradient id="goalGradientRose" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="color-mix(in oklch, var(--app-rose) 50%, white)" />
                    <stop offset="100%" stopColor="var(--app-rose)" />
                  </linearGradient>
                  <linearGradient id="goalGradientBlue" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="color-mix(in oklch, var(--app-blue) 50%, white)" />
                    <stop offset="100%" stopColor="var(--app-blue)" />
                  </linearGradient>
                </defs>
                <circle cx="60" cy="60" r={RING_R_OUTER} fill="none" stroke="var(--app-surface2)" strokeWidth="9" />
                <circle cx="60" cy="60" r={RING_R_OUTER} fill="none" stroke="url(#goalGradientEmerald)" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={ringDash(totalCount, VISIT_GOAL, RING_C_OUTER)} style={{ transition: 'stroke-dasharray 0.6s cubic-bezier(0.23,1,0.32,1)' }} />
                <circle cx="60" cy="60" r={RING_R_MID} fill="none" stroke="var(--app-surface2)" strokeWidth="9" />
                <circle cx="60" cy="60" r={RING_R_MID} fill="none" stroke="url(#goalGradientRose)" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={ringDash(zikrDayCount, ZIKR_GOAL, RING_C_MID)} style={{ transition: 'stroke-dasharray 0.6s cubic-bezier(0.23,1,0.32,1)' }} />
                <circle cx="60" cy="60" r={RING_R_INNER} fill="none" stroke="var(--app-surface2)" strokeWidth="9" />
                <circle cx="60" cy="60" r={RING_R_INNER} fill="none" stroke="url(#goalGradientBlue)" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={ringDash(learnedWordCount, LEARN_GOAL, RING_C_INNER)} style={{ transition: 'stroke-dasharray 0.6s cubic-bezier(0.23,1,0.32,1)' }} />
              </svg>
              <div className="w-full flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: 'var(--app-emerald)' }} />
                  <span className="flex-1 text-sm font-semibold" style={{ color: 'var(--app-text)' }}>Moschee-Besuche</span>
                  <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--app-emerald)' }}>{totalCount}/{VISIT_GOAL}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: 'var(--app-rose)' }} />
                  <span className="flex-1 text-sm font-semibold" style={{ color: 'var(--app-text)' }}>Zikr-Tage</span>
                  <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--app-rose)' }}>{zikrDayCount}/{ZIKR_GOAL}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: 'var(--app-blue)' }} />
                  <span className="flex-1 text-sm font-semibold" style={{ color: 'var(--app-text)' }}>Namaz Lernen</span>
                  <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--app-blue)' }}>{learnedWordCount}/{LEARN_GOAL}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="shrink-0 snap-start w-full px-0.5">
            <div className="p-6 shadow-sm rounded-3xl h-full" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
              <div className="flex justify-between items-center mb-6">
                <Button variant="ghost" size="icon" onClick={prevMonth} className="rounded-full"><ChevronLeft className="h-6 w-6" /></Button>
                <div className="text-center">
                  <h2 className="text-lg font-bold" style={{ color: 'var(--app-text)' }}>{monthName}</h2>
                  <p className="text-xs font-bold uppercase" style={{ color: 'var(--app-text3)' }}>{year}</p>
                </div>
                <Button variant="ghost" size="icon" onClick={nextMonth} className="rounded-full"><ChevronRight className="h-6 w-6" /></Button>
              </div>

              <div className="grid grid-cols-7 gap-y-5 gap-x-1">
                {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => (
                  <div key={d} className="text-center text-[10px] font-bold uppercase" style={{ color: 'var(--app-text3)' }}>{d}</div>
                ))}
                {Array.from({ length: startDay }).map((_, i) => (<div key={`empty-${i}`} />))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const count = getDailyCount(dayNum);
                  const todayD = new Date();
                  const isToday = year === todayD.getFullYear() && month === todayD.getMonth() && dayNum === todayD.getDate();
                  return (
                    <div key={dayNum} className="flex flex-col items-center gap-0.5">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition ${isToday ? 'ring-2 ring-offset-1' : ''}`}
                        style={{ ...getRingStyle(count), ...(isToday ? { outline: '2px solid var(--app-text)', outlineOffset: '1px' } : {}) }}
                      >
                        <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shadow-sm" style={{ background: 'var(--app-card)', color: 'var(--app-text)' }}>{dayNum}</div>
                      </div>
                      <span className="text-[8px] font-medium h-2.5 leading-none" style={{ color: 'var(--app-text3)' }}>{count > 0 ? `${count}×` : ''}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-center items-center gap-1.5 mt-3">
          {[0, 1].map(i => (
            <span
              key={i}
              className="rounded-full transition-all"
              style={{
                width: statsPage === i ? '16px' : '6px',
                height: '6px',
                background: statsPage === i ? 'var(--app-text)' : 'var(--app-border)',
              }}
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="p-4 flex flex-col items-center justify-center gap-2 rounded-2xl shadow-sm" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
          <div className="p-2 rounded-full" style={{ background: 'var(--app-gold-dim)', color: 'var(--app-gold)' }}><Car size={18} /></div>
          <span className="text-2xl font-black" style={{ color: 'var(--app-text)' }}>{driverCount}</span>
          <span className="text-[10px] uppercase font-bold tracking-wide" style={{ color: 'var(--app-text3)' }}>Fahrer</span>
        </div>
        <div className="p-4 flex flex-col items-center justify-center gap-2 rounded-2xl shadow-sm" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
          <div className="p-2 rounded-full" style={{ background: 'var(--app-blue-dim)', color: 'var(--app-blue)' }}><User size={18} /></div>
          <span className="text-2xl font-black" style={{ color: 'var(--app-text)' }}>{passengerCount}</span>
          <span className="text-[10px] uppercase font-bold tracking-wide" style={{ color: 'var(--app-text3)' }}>Mitfahrer</span>
        </div>
        <div className="p-4 flex flex-col items-center justify-center gap-2 rounded-2xl shadow-sm" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
          <div className="p-2 rounded-full" style={{ background: 'var(--app-emerald-dim)', color: 'var(--app-emerald)' }}><Footprints size={18} /></div>
          <span className="text-2xl font-black" style={{ color: 'var(--app-text)' }}>{walkInCount}</span>
          <span className="text-[10px] uppercase font-bold tracking-wide" style={{ color: 'var(--app-text3)' }}>Besucher</span>
        </div>
        <div className="p-4 flex flex-col items-center justify-center gap-2 rounded-2xl shadow-sm" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
          <div className="p-2 rounded-full" style={{ background: 'rgba(167,139,250,0.14)', color: '#a78bfa' }}><Calendar size={18} /></div>
          <span className="text-2xl font-black" style={{ color: 'var(--app-text)' }}>{eventCount}</span>
          <span className="text-[10px] uppercase font-bold tracking-wide" style={{ color: 'var(--app-text3)' }}>Termine</span>
        </div>
        <div className="p-4 flex flex-col items-center justify-center gap-2 rounded-2xl shadow-sm" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
          <div className="p-2 rounded-full" style={{ background: 'var(--app-rose-dim)', color: 'var(--app-rose)' }}><Sparkles size={18} /></div>
          <span className="text-2xl font-black" style={{ color: 'var(--app-text)' }}>{zikrDayCount}</span>
          <span className="text-[10px] uppercase font-bold tracking-wide" style={{ color: 'var(--app-text3)' }}>Zikr-Tage</span>
        </div>
      </div>

    </div>
  );
}
