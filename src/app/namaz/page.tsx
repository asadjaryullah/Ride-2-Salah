'use client';

import { useEffect, useState, useRef } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { Capacitor } from '@capacitor/core';
import { supabase } from '@/lib/supabase';
import { WidgetSync } from '@/lib/widget-sync';
import { Card } from "@/components/ui/card";
import { Loader2, Check, RotateCcw, GraduationCap, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { todayBerlin } from '@/lib/date';
import { fireConfetti } from '@/components/Confetti';

// Gleiche Keys wie in src/app/learn/page.tsx - rein lokal (localStorage),
// keine eigene DB-Tabelle dafuer.
const LEARN_WORDS_KEY = 'namaz_words_v4';
const LEARN_PROGRESS_KEY = 'namaz_learn_v4';

// --- KONFIGURATION ZIKR (unveraendert aus dem frueheren /history uebernommen) ---
const ZIKR_LIST = [
  {
    key: 'zikr1_count',
    target: 200,
    theme: { cardBg: 'rgba(240,98,146,0.07)', cardBorder: 'rgba(240,98,146,0.20)', accent: 'var(--app-rose)' },
    arabic: "سُبْحَانَ اللّٰهِ وَبِحَمْدِهِ\nسُبْحَانَ اللّٰهِ العَظِيمِ\nاللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ\nوَآلِ مُحَمَّدٍ",
    translation: "Heilig ist Allah und jeder Verehrung würdig. Erhaben ist Allah, der Größte. O Allah, schütte Deine Gnade aus über Muhammadsaw und seinen Anhängern.",
    title: "Tasbih & Salawat"
  },
  {
    key: 'zikr2_count',
    target: 100,
    theme: { cardBg: 'var(--app-blue-dim)', cardBorder: 'rgba(91,127,255,0.25)', accent: 'var(--app-blue)' },
    arabic: "أَسْتَغْفِرُ اللّٰهَ رَبِّي\nمِنْ كُلِّ ذَنْبٍ وَأَتُوبُ إِلَيْهِ",
    translation: "Ich ersuche Vergebung bei Allah, meinem Herrn, für all meine Sünden und wende mich zu Ihm in Reue.",
    title: "Istighfar"
  },
  {
    key: 'zikr3_count',
    target: 100,
    theme: { cardBg: 'var(--app-gold-dim)', cardBorder: 'rgba(201,162,60,0.30)', accent: 'var(--app-gold)' },
    arabic: "رَبِّ كُلُّ شَيْءٍ خَادِمُكَ\nرَبِّ فَاحْفَظْنِي وَانْصُرْنِي وَارْحَمْنِي",
    translation: "O mein Herr, alles ist Dein Diener. O mein Herr, beschütze mich und hilf mir und sei mir gnädig.",
    title: "Dua"
  }
];

/* Gleiches Ring-Muster wie ZikrWidget.tsx auf der Startseite - eigenes
   Lern-Widget soll sich wie ein Teil derselben App anfuehlen, nicht wie
   eine andere Komponente mit eigenem Stil. */
function ProgressRing({ percent }: { percent: number }) {
  const r = 28, stroke = 5, nr = r - stroke * 2;
  const circ = nr * 2 * Math.PI;
  const offset = circ - (percent / 100) * circ;

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: r * 2, height: r * 2 }}>
      <svg width={r * 2} height={r * 2} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={r} cy={r} r={nr} fill="transparent" stroke="rgba(128,128,128,0.12)" strokeWidth={stroke} />
        <circle cx={r} cy={r} r={nr} fill="transparent"
          stroke="var(--app-blue)" strokeWidth={stroke}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.8s ease' }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-black" style={{ color: 'var(--app-blue)' }}>
        {Math.round(percent)}%
      </span>
    </div>
  );
}

export default function ZikrPage() {
  const router = useTransitionRouter();

  const [loading, setLoading] = useState(true);
  const [zikrData, setZikrData] = useState<any>({ zikr1_count: 0, zikr2_count: 0, zikr3_count: 0 });
  const [todayLogId, setTodayLogId] = useState<string | null>(null);
  const [dailyQuote, setDailyQuote] = useState<any | null>(null);

  // Lernfortschritt "Namaz mit Uebersetzung" (/learn) - rein lokal im
  // Browser gespeichert, hier nur fuer die Fortschrittsanzeige ausgelesen.
  const [learnStats, setLearnStats] = useState({ learned: 0, total: 103 });
  useEffect(() => {
    try {
      const wordsRaw = localStorage.getItem(LEARN_WORDS_KEY);
      const total = wordsRaw ? (JSON.parse(wordsRaw).length || 103) : 103;
      const progressRaw = localStorage.getItem(LEARN_PROGRESS_KEY);
      const progress = progressRaw ? JSON.parse(progressRaw) : {};
      const learned = Object.values(progress).filter((p: any) => p?.learned).length;
      setLearnStats({ learned, total });
    } catch {}
  }, []);

  useEffect(() => {
    try {
      const cached = localStorage.getItem(`zikr_${todayBerlin()}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        setZikrData(parsed);
        syncZikrToWidget(parsed);
      }
    } catch {}

    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const today = todayBerlin();

      const [{ data: zikrLog, error: zikrErr }, { data: quotesData }] = await Promise.all([
        supabase.from('zikr_logs').select('*').eq('user_id', user.id).eq('log_date', today).maybeSingle(),
        supabase.from('daily_quotes').select('arabic, translation, source').eq('is_active', true).order('sort_order', { ascending: true }),
      ]);

      if (zikrErr) {
        console.error('zikr_logs laden:', zikrErr.message);
        toast.error('Zikr-Zaehler konnte nicht geladen werden.');
      }

      if (zikrLog) {
        let merged = zikrLog;
        try {
          const cachedRaw = localStorage.getItem(`zikr_${today}`);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            const ahead: Record<string, number> = {};
            for (const { key } of ZIKR_LIST) {
              const lokal = Number(cached?.[key] ?? 0);
              if (lokal > Number(zikrLog[key] ?? 0)) ahead[key] = lokal;
            }
            if (Object.keys(ahead).length > 0) {
              merged = { ...zikrLog, ...ahead };
              const { error } = await supabase.from('zikr_logs').update(ahead).eq('id', zikrLog.id);
              if (error) console.error('zikr_logs nachtragen:', error.message);
            }
          }
        } catch {}
        setZikrData(merged);
        setTodayLogId(merged.id);
        syncZikrToWidget(merged);
        try { localStorage.setItem(`zikr_${today}`, JSON.stringify(merged)); } catch {}
      } else {
        const { data: newLog, error: insErr } = await supabase
          .from('zikr_logs').insert({ user_id: user.id, log_date: today }).select().maybeSingle();
        if (insErr || !newLog) {
          console.error('zikr_logs anlegen:', insErr?.message);
          toast.error('Zikr-Zaehler konnte nicht angelegt werden — Zaehlen geht, Speichern noch nicht.');
        } else {
          setTodayLogId(newLog.id);
          setZikrData(newLog);
          syncZikrToWidget(newLog);
        }
      }

      if (quotesData?.length) {
        const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000);
        setDailyQuote(quotesData[dayOfYear % quotesData.length]);
      }

      setLoading(false);
    };

    load();
  }, []);

  const zikrDateKey = `zikr_${todayBerlin()}`;
  const saveLocal = (data: any) => {
    try { localStorage.setItem(zikrDateKey, JSON.stringify(data)); } catch {}
    syncZikrToWidget(data);
  };

  const onlyCounters = (data: any): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const { key } of ZIKR_LIST) out[key] = Number(data?.[key] ?? 0);
    return out;
  };

  /* Der letzte noch nicht geschriebene Stand. Ohne diesen Zwischenspeicher ging
     alles verloren, was innerhalb der 800ms Wartezeit getippt und dann durch
     Verlassen der Seite unterbrochen wurde - gleiche Logik wie urspruenglich
     im Zikr-Tab von /history. */
  const pendingRef = useRef<Record<string, number> | null>(null);
  const logIdRef = useRef<string | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => { logIdRef.current = todayLogId; }, [todayLogId]);

  // Spiegelt die Zaehlstaende fuers Lock-Screen-/Home-Screen-Widget (iOS) -
  // unabhaengig vom DB-Speichern selbst, der lokale Stand ist ohnehin schon
  // sicher richtig und das Widget braucht keine Wartezeit dafuer.
  const syncZikrToWidget = (data: Record<string, number>) => {
    if (Capacitor.getPlatform() !== 'ios') return;
    WidgetSync.setZikrCounts({
      zikr1: data.zikr1_count ?? 0,
      zikr2: data.zikr2_count ?? 0,
      zikr3: data.zikr3_count ?? 0,
      dateKey: todayBerlin(),
    }).catch(() => {});
  };

  const flushToDb = async () => {
    const payload = pendingRef.current;
    const id = logIdRef.current;
    if (!payload) return;
    if (!id) {
      toast.error('Zikr wird lokal gezaehlt, aber nicht gespeichert.');
      return;
    }
    pendingRef.current = null;
    const { error } = await supabase.from('zikr_logs').update(payload).eq('id', id);
    if (error) {
      console.error('zikr_logs speichern:', error.message);
      pendingRef.current = payload;
      toast.error('Zikr konnte nicht gespeichert werden.');
    }
  };

  const saveToDb = (newData: any) => {
    pendingRef.current = onlyCounters(newData);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(flushToDb, 800);
  };

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && pendingRef.current) {
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        void flushToDb();
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      void flushToDb();
    };
  }, []);

  const handleZikrClick = (key: string, target: number) => {
    const v = zikrData[key] || 0;
    if (v >= target) return;
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(15);
    const newData = { ...zikrData, [key]: v + 1 };
    setZikrData(newData);
    saveLocal(newData);
    saveToDb(newData);
    // Genau der Klick, der den Zaehler vollmacht - nicht bei jedem weiteren.
    if (v + 1 === target) fireConfetti('--app-rose');
  };

  const handleReset = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    toast("Zähler zurücksetzen?", {
      action: {
        label: "Zurücksetzen",
        onClick: () => {
          const newData = { ...zikrData, [key]: 0 };
          setZikrData(newData);
          saveLocal(newData);
          saveToDb(newData);
        },
      },
      cancel: { label: "Abbrechen", onClick: () => {} },
    });
  };

  const learnPercent = Math.min((learnStats.learned / learnStats.total) * 100, 100);

  return (
    <main className="min-h-screen flex flex-col items-center p-4 pt-safe pb-nav-safe" style={{ background: 'var(--app-bg)' }}>
      <div className="w-full max-w-md mb-6">
        <h1 className="text-xl font-bold" style={{ color: 'var(--app-text)' }}>Zikr</h1>
      </div>

      {loading ? (
        <div className="py-20"><Loader2 className="animate-spin" style={{ color: 'var(--app-text3)' }} /></div>
      ) : (
        <div className="w-full max-w-md space-y-6">
          {dailyQuote && (
            <div className="rounded-2xl p-4" style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
              {dailyQuote.arabic && (
                <p className="text-xl text-center leading-loose mb-2 font-bold"
                  style={{ fontFamily: 'var(--font-amiri)', direction: 'rtl', color: 'var(--app-gold)', textShadow: '0 0 20px var(--app-gold-glow)' }}>
                  {dailyQuote.arabic}
                </p>
              )}
              <p className="text-sm text-center italic leading-relaxed" style={{ color: 'var(--app-text)' }}>
                „{dailyQuote.translation}"
              </p>
              {dailyQuote.source && (
                <p className="text-xs text-center mt-2 italic" style={{ color: 'var(--app-text3)' }}>
                  — {dailyQuote.source}
                </p>
              )}
            </div>
          )}

          <div className="space-y-4">
            {ZIKR_LIST.map((item) => {
              const count = zikrData[item.key] || 0;
              const isDone = count >= item.target;
              const progress = Math.min((count / item.target) * 100, 100);

              return (
                <Card
                  key={item.key}
                  onClick={() => !isDone && handleZikrClick(item.key, item.target)}
                  className={`relative overflow-hidden transition-opacity duration-150 shadow-md active:opacity-60 ${!isDone ? 'cursor-pointer' : ''}`}
                  style={{
                    background: isDone ? 'var(--app-emerald)' : item.theme.cardBg,
                    border: `1px solid ${isDone ? 'var(--app-emerald)' : item.theme.cardBorder}`,
                    cursor: isDone ? 'default' : 'pointer',
                  }}
                >
                  {isDone && <div className="absolute right-[-20px] bottom-[-20px] transform rotate-12" style={{ color: 'rgba(255,255,255,0.2)' }}><Check size={120} /></div>}
                  {!isDone && <div className="absolute bottom-0 left-0 h-1.5 transition-[width] duration-300" style={{ width: `${progress}%`, background: item.theme.accent }} />}
                  <div className="p-5 flex items-start justify-between gap-4">
                    {/* Reset-Knopf jetzt im normalen Fluss OBERHALB des
                        Zaehlers statt absolut ueber der Karte platziert -
                        er schob sich dabei bei dreistelligen Zahlen (z.B.
                        175) sichtbar ueber die erste Ziffer. Im normalen
                        Fluss kann er den Zaehler nur verdraengen, nie
                        ueberlappen. */}
                    <div className="shrink-0 min-w-[3.5rem] flex flex-col items-center gap-1 pt-1">
                      {count > 0 && !isDone && (
                        <button onClick={(e) => handleReset(e, item.key)} className="p-1 rounded-full transition shadow-sm" style={{ background: 'var(--app-surface2)', color: 'var(--app-text3)' }}>
                          <RotateCcw size={11} />
                        </button>
                      )}
                      {/* Icon-Swap mit Weichzeichner statt hartem Schnitt, sobald
                          der Zaehler voll ist - gleiches Muster wie auf /learn. */}
                      <div className="relative w-full" style={{ height: '2.75rem' }}>
                        <div
                          className="absolute inset-0 flex flex-col items-center justify-center transition-all duration-300"
                          style={{ opacity: isDone ? 0 : 1, filter: isDone ? 'blur(5px)' : 'none', transform: isDone ? 'scale(0.6)' : 'scale(1)' }}
                        >
                          <span className="text-3xl font-black" style={{ color: item.theme.accent }}>{count}</span>
                          <span className="text-[9px] font-bold uppercase" style={{ color: 'var(--app-text3)' }}>{`von ${item.target}`}</span>
                        </div>
                        <div
                          className="absolute inset-0 flex flex-col items-center justify-center transition-all duration-300"
                          style={{ opacity: isDone ? 1 : 0, filter: isDone ? 'none' : 'blur(5px)', transform: isDone ? 'scale(1)' : 'scale(0.6)' }}
                        >
                          <Check size={28} style={{ color: '#fff' }} />
                          <span className="text-[9px] font-bold uppercase" style={{ color: 'rgba(255,255,255,0.7)' }}>FERTIG</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex-1 flex flex-col items-end text-right">
                      <p className="text-sm font-bold mb-2" style={{ color: isDone ? 'rgba(255,255,255,0.7)' : 'var(--app-text3)' }}>{item.title}</p>
                      <p className="text-xl font-bold leading-loose" style={{ fontFamily: 'var(--font-amiri)', direction: 'rtl', lineHeight: '1.8', color: isDone ? '#fff' : 'var(--app-text)' }}>
                        {item.arabic}
                      </p>
                      <p className="text-xs mt-3 italic leading-relaxed text-right w-full" style={{ color: isDone ? 'rgba(255,255,255,0.7)' : 'var(--app-text2)' }}>{item.translation}</p>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* NAMAZ MIT UEBERSETZUNG - Lernfortschritt */}
          <div
            onClick={() => router.push('/learn')}
            className="rounded-2xl p-4 flex items-center gap-4 cursor-pointer active:scale-[0.97] transition-transform"
            style={{ background: 'var(--app-blue-dim)', border: '1px solid var(--app-blue)' }}
          >
            <ProgressRing percent={learnPercent} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 mb-0.5">
                <GraduationCap size={14} style={{ color: 'var(--app-blue)' }} />
                <p className="font-bold text-sm" style={{ color: 'var(--app-blue)' }}>Namaz mit Übersetzung</p>
              </div>
              <p className="text-xs" style={{ color: 'var(--app-text2)' }}>
                {learnStats.learned} von {learnStats.total} Wörtern auswendig gelernt
              </p>
            </div>
            <ChevronRight size={18} className="shrink-0" style={{ color: 'var(--app-blue)' }} />
          </div>
        </div>
      )}
    </main>
  );
}
