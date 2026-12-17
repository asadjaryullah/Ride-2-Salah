'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTransitionRouter } from 'next-view-transitions';
import { todayBerlin } from '@/lib/date';

export default function ZikrWidget({ userId }: { userId: string }) {
  const router = useTransitionRouter();
  const [data, setData] = useState({ zikr1: 0, zikr2: 0, zikr3: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchZikr = async () => {
      const today = todayBerlin();
      const { data } = await supabase.from('zikr_logs').select('*').eq('user_id', userId).eq('log_date', today).maybeSingle();
      if (data) {
        setData({
          zikr1: Math.min((data.zikr1_count / 200) * 100, 100),
          zikr2: Math.min((data.zikr2_count / 100) * 100, 100),
          zikr3: Math.min((data.zikr3_count / 100) * 100, 100),
        });
      }
      setLoading(false);
    };
    fetchZikr();
  }, [userId]);

  if (loading) {
    return (
      <div className="h-24 w-full rounded-2xl animate-pulse"
        style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }} />
    );
  }

  return (
    <div
      onClick={() => router.push('/namaz')}
      /* h-full + flex-col justify-center: die Kachel wird von ihrer
         Grid-Reihe auf die Hoehe der Termine-Kachel daneben gestreckt
         (mehr Inhalt dort) - ohne das hier haengen die drei Ringe oben
         fest und lassen darunter sichtbar Luft, wirkt unsymmetrisch.
         Jetzt sitzen sie mittig in der gesamten verfuegbaren Hoehe. */
      className="w-full h-full rounded-[18px] p-4 cursor-pointer app-card-hover-emerald active:scale-[0.97] flex flex-col justify-center"
      style={{
        background: 'var(--app-surface2)',
        border: '1px solid var(--app-border)',
        transition: 'border-color 0.2s ease-out, box-shadow 0.2s ease-out, transform 0.15s ease-out',
      }}
    >
      {/* "Zikr"-Ueberschrift wieder da (ohne sie wusste man nicht, was die
          Kachel zeigt) - Ring-Beschriftung (Tasbih/Istighfar/Dua) bleibt
          bewusst weg, genau wie im Mockup. */}
      <p className="text-sm font-bold mb-3" style={{ color: 'var(--app-text)' }}>Zikr</p>
      <div className="flex justify-between items-center">
        <Ring color="var(--app-rose)" percent={data.zikr1} />
        <Ring color="var(--app-blue)" percent={data.zikr2} />
        <Ring color="var(--app-gold)" percent={data.zikr3} />
      </div>
    </div>
  );
}

function Ring({ color, percent }: { color: string; percent: number }) {
  const r = 20, stroke = 4, nr = r - stroke * 2;
  const circ = nr * 2 * Math.PI;
  const offset = circ - (percent / 100) * circ;

  return (
    <div className="relative flex items-center justify-center" style={{ width: r * 2, height: r * 2 }}>
      <svg width={r * 2} height={r * 2} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={r} cy={r} r={nr} fill="transparent"
          stroke="rgba(128,128,128,0.12)" strokeWidth={stroke} />
        <circle cx={r} cy={r} r={nr} fill="transparent"
          stroke={color} strokeWidth={stroke}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.8s ease' }} />
      </svg>
      {/* absolute + ein Flex-Elternteil zentrieren sich nicht gegenseitig
          (justify-content/align-items wirken nur auf Elemente im
          normalen Fluss) - bisher stand der Text dadurch nicht wirklich
          mittig, bei "100%" (ein Zeichen mehr als sonst) reichte das, um
          die fuehrende "1" aus dem sichtbaren Bereich zu schieben:
          "00%" statt "100%". Explizite Zentrierung behebt das fuer jede
          Textlaenge. */}
      {/* Farbe jetzt wie der Ring selbst statt generischem Grau - bei 0%
          war die blasse --app-text2-Farbe auf dem ebenfalls blassen
          Ring-Hintergrund kaum zu lesen ("verdeckt" wirkend). */}
      <span
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[9px] font-extrabold whitespace-nowrap"
        style={{ color }}
      >
        {Math.round(percent)}%
      </span>
    </div>
  );
}