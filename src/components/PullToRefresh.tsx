'use client';

import { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { hapticTap } from '@/lib/haptics';

const TRIGGER_DISTANCE = 32;
const MAX_PULL = 48;

/**
 * Zieht man ganz oben nach unten, laedt die Seite neu - klassisches
 * natives Muster. Reagiert nur, wenn man tatsaechlich ganz oben startet,
 * damit es normales Scrollen nicht stoert. Prueft standardmaessig
 * window.scrollY (fuer Seiten, die als Ganzes scrollen, z.B. die
 * Startseite); uebergibt man scrollRef, wird stattdessen dessen
 * scrollTop geprueft - fuer Seiten mit einem eigenen inneren Scroll-
 * Container (z.B. das Bottom-Sheet-Panel auf den Fahrt-Seiten), auf dem
 * window.scrollY sonst nie ueber 0 steigt.
 */
export default function PullToRefresh({
  onRefresh,
  children,
  scrollRef,
  contentClassName = 'flex flex-col gap-5',
}: {
  onRefresh: () => void;
  children: React.ReactNode;
  scrollRef?: React.RefObject<HTMLElement | null>;
  contentClassName?: string;
}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef(0);
  const dragging = useRef(false);

  const handlePointerDown = (e: React.PointerEvent) => {
    const scrollTop = scrollRef?.current ? scrollRef.current.scrollTop : window.scrollY;
    if (scrollTop > 0 || refreshing) return;
    dragging.current = true;
    startY.current = e.clientY;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const dy = e.clientY - startY.current;
    if (dy <= 0) { setPull(0); return; }
    /* Echtes Gummiband statt linear bis zum harten Anschlag bei MAX_PULL:
       vorher blieb der Finger weiter in Bewegung, waehrend der Inhalt
       abrupt stehenblieb, sobald MAX_PULL erreicht war - das hat sich
       wie ein kaputter Mechanismus angefuehlt ("nickt" nach unten weg
       statt zu bremsen). Diese Formel (gleiche Kurve wie UIScrollViews
       natives Ueberziehen) naehert sich MAX_PULL nur asymptotisch an,
       der Widerstand nimmt also mit zunehmender Zugdistanz spuerbar zu,
       statt irgendwann einfach "einzufrieren". */
    const RESISTANCE = 0.55;
    setPull((dy * MAX_PULL * RESISTANCE) / (MAX_PULL + RESISTANCE * dy));
  };

  const handlePointerUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (pull >= TRIGGER_DISTANCE) {
      hapticTap();
      setRefreshing(true);
      setPull(TRIGGER_DISTANCE);
      onRefresh();
      setTimeout(() => { setRefreshing(false); setPull(0); }, 900);
    } else {
      setPull(0);
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{
          height: pull,
          transition: dragging.current ? 'none' : 'height 0.35s cubic-bezier(0.32, 0.72, 0, 1)',
        }}
      >
        <RefreshCw
          size={18}
          className={refreshing ? 'animate-spin' : ''}
          style={{
            color: 'var(--app-gold)',
            opacity: Math.min(pull / TRIGGER_DISTANCE, 1),
            transform: refreshing ? undefined : `rotate(${pull * 3}deg)`,
          }}
        />
      </div>
      {/* Eigener Container fuer den Inhalt, getrennt vom Pull-Indikator
          oben - sonst wuerde dessen eigener Abstand auch dann eine Luecke
          erzeugen, wenn der Indikator eingeklappt (height: 0) ist. */}
      <div className={contentClassName}>
        {children}
      </div>
    </div>
  );
}
