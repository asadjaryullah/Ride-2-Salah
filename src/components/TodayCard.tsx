'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Car, User } from 'lucide-react';

type Prayer = { id: string; name: string; time: string };

type Props = {
  allPrayers: Prayer[];
  nextPrayer: Prayer | null;
  selectedPrayer: Prayer | null;
  onSelectPrayer: (p: Prayer) => void;
  isApproved: boolean;

  commitmentCount: number;
  isCommitted: boolean;
  togglingCommit: boolean;
  popCommit: boolean;
  onToggleCommit: () => void;

  rideRequestCount: number;
  myRideRequest: string | null;
  togglingRequest: boolean;
  onToggleRequest: () => void;

  driverMaybeCount: number;
  myDriverMaybe: boolean;
  togglingMaybe: boolean;
  onToggleMaybe: () => void;

  activeDriverRide: any;
  activePassengerRide: any;
  todayRiderCount: number;
  availableDrivers: { name: string; freeSeats: number }[];

  onOfferRide: () => void;
  onOpenDriverRide: () => void;
  onOpenPassengerRide: () => void;
};

const PRAYER_ICONS: Record<string, string> = {
  Fajr: '🌅', Dhuhr: '☀️', Asr: '🌤️', Maghrib: '🌇', Isha: '🌙',
};

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function getBerlinMinutes() {
  const hhmm = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(11, 16);
  return toMinutes(hhmm);
}

/* Eine Ziffer, die wie am Flughafen-Anzeiger kippt statt sich einfach
   auszutauschen - Back-Flaeche zeigt schon den naechsten Wert (per CSS
   um 180 Grad vorgedreht), das Kippen der ganzen Karte bringt sie
   aufrecht nach vorn. Nach dem Flip wird die Drehung ohne Uebergang
   zurueckgesetzt UND gleichzeitig der neue Text auf die Vorderseite
   gesetzt, damit kein kurzes Zurueckspringen zum alten Wert sichtbar
   wird (gleiches Muster wie im Bento-Mockup, hier per Ref statt
   document.getElementById). */
function FlapDigit({ value, color }: { value: string; color: string }) {
  const flapRef = useRef<HTMLDivElement>(null);
  const digitRef = useRef<HTMLDivElement>(null);
  const [frontValue, setFrontValue] = useState(value);
  const [backValue, setBackValue] = useState(value);
  const prevValue = useRef(value);

  useEffect(() => {
    if (value === prevValue.current) return;
    setBackValue(value);
    const flap = flapRef.current;
    const digit = digitRef.current;
    if (!flap || !digit) { setFrontValue(value); prevValue.current = value; return; }
    flap.classList.add('flip');
    const t = setTimeout(() => {
      digit.style.transition = 'none';
      flap.classList.remove('flip');
      setFrontValue(value);
      void digit.offsetHeight;
      digit.style.transition = '';
      prevValue.current = value;
    }, 520);
    return () => clearTimeout(t);
  }, [value]);

  return (
    <div className="flap" ref={flapRef}>
      <div className="flap-digit" ref={digitRef}>
        <div className="flap-face flap-front font-mono-app" style={{ color }}>{frontValue}</div>
        <div className="flap-face flap-back font-mono-app" style={{ color }}>{backValue}</div>
      </div>
    </div>
  );
}

/* Split-Flap-Darstellung fuer den Countdown, wenn er als zweistellige
   Minutenzahl vorliegt ("NN Min") - bei "Xh Ym" oder "-" (siehe
   countdown-Berechnung unten) bleibt die bisherige flache Zahl, weil
   dafuer nie zwei feste Ziffern-Boxen gedacht waren. */
function FlapCountdown({ minsLeft, color }: { minsLeft: number; color: string }) {
  const padded = String(minsLeft).padStart(2, '0');
  return (
    <div className="flex items-center gap-2">
      <div className="flap-digits">
        <FlapDigit value={padded[0]} color={color} />
        <FlapDigit value={padded[1]} color={color} />
      </div>
      <span className="text-xs font-bold uppercase" style={{ color: 'var(--app-text2)' }}>Min</span>
    </div>
  );
}

/* Ersetzt den reinen Tap-Button "Fahrt anbieten": Ziehen nach rechts
   bestaetigt statt eines normalen Tap-Buttons, Ping-Pong-Hinweis
   pendelt leicht, solange man es noch nicht probiert hat - gleiches
   Muster wie im Bento-Mockup, hier per Ref statt document.getElementById. */
function SwipeToOffer({ onConfirm }: { onConfirm: () => void }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  const confirmedRef = useRef(false);
  const stateRef = useRef({ dragging: false, startX: 0, currentX: 0, maxX: 0 });

  useEffect(() => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;
    const label = track.querySelector<HTMLSpanElement>('.swipe-label');

    const computeMax = () => { stateRef.current.maxX = track.clientWidth - thumb.offsetWidth - 8; };
    const resetThumb = () => {
      stateRef.current.currentX = 0;
      thumb.style.transform = 'translateX(0px)';
      if (label) label.style.opacity = '1';
    };

    const onPointerDown = (e: PointerEvent) => {
      // Verhindert, dass der native SwipeNavigator (document-weite
      // Wisch-Erkennung fuer den Tab-Wechsel) dieses Ziehen als
      // Seiten-Wisch interpretiert - genau das hat vorher dazu gefuehrt,
      // dass ein Wisch hier faelschlich zu "Termine" navigiert hat.
      e.stopPropagation();
      if (confirmedRef.current) return;
      computeMax();
      stateRef.current.dragging = true;
      stateRef.current.startX = e.clientX - stateRef.current.currentX;
      thumb.classList.remove('hint');
      thumb.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      e.stopPropagation();
      if (!stateRef.current.dragging) return;
      const maxX = stateRef.current.maxX;
      const x = Math.max(0, Math.min(maxX, e.clientX - stateRef.current.startX));
      stateRef.current.currentX = x;
      thumb.style.transform = `translateX(${x}px)`;
      if (label) label.style.opacity = String(Math.max(0, 1 - (x / maxX) * 1.3));
    };
    const endDrag = (e: PointerEvent) => {
      e.stopPropagation();
      if (!stateRef.current.dragging) return;
      stateRef.current.dragging = false;
      const maxX = stateRef.current.maxX;
      if (maxX > 0 && stateRef.current.currentX >= maxX * 0.82) {
        stateRef.current.currentX = maxX;
        thumb.style.transform = `translateX(${maxX}px)`;
        confirmedRef.current = true;
        setConfirmed(true);
        if (label) { label.textContent = 'Fahrt angeboten'; label.style.opacity = '1'; }
        onConfirm();
      } else {
        resetThumb();
        setTimeout(() => { if (!confirmedRef.current) thumb.classList.add('hint'); }, 300);
      }
    };

    thumb.addEventListener('pointerdown', onPointerDown);
    thumb.addEventListener('pointermove', onPointerMove);
    thumb.addEventListener('pointerup', endDrag);
    thumb.addEventListener('pointercancel', endDrag);
    return () => {
      thumb.removeEventListener('pointerdown', onPointerDown);
      thumb.removeEventListener('pointermove', onPointerMove);
      thumb.removeEventListener('pointerup', endDrag);
      thumb.removeEventListener('pointercancel', endDrag);
    };
  }, [onConfirm]);

  return (
    <div className={`swipe-track${confirmed ? ' confirmed' : ''}`} ref={trackRef}>
      <span className="swipe-label">Nach rechts wischen zum Anbieten</span>
      <div className="swipe-thumb hint" ref={thumbRef} style={{ touchAction: 'none', WebkitTapHighlightColor: 'transparent' }}>
        <ArrowRight size={18} />
      </div>
    </div>
  );
}

export default function TodayCard(p: Props) {
  const [minsLeft, setMinsLeft] = useState<number | null>(null);
  const shown = p.selectedPrayer ?? p.nextPrayer;

  useEffect(() => {
    if (!shown) { setMinsLeft(null); return; }
    const compute = () => {
      const diff = toMinutes(shown.time) - getBerlinMinutes();
      setMinsLeft(diff > 0 ? diff : diff + 24 * 60);
    };
    compute();
    const t = setInterval(compute, 60_000);
    return () => clearInterval(t);
  }, [shown]);

  if (!shown) {
    return (
      <div className="h-32 w-full rounded-2xl animate-pulse"
        style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }} />
    );
  }

  const isNext = !!p.nextPrayer && shown.id === p.nextPrayer.id;
  const isClose = isNext && minsLeft !== null && minsLeft <= 30;
  const countdown = minsLeft === null
    ? '—'
    : minsLeft >= 60
      ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m`
      : `${minsLeft} Min`;
  const icon = PRAYER_ICONS[shown.name] || '🕌';
  const hasActiveRide = !!(p.activeDriverRide || p.activePassengerRide);

  return (
    <div className="w-full rounded-2xl p-4 relative overflow-hidden"
      style={{
        background: isClose ? 'var(--app-emerald-dim)' : 'var(--app-surface2)',
        border: `1px solid ${isClose ? 'var(--app-emerald)' : 'var(--app-border)'}`,
        boxShadow: isClose ? '0 4px 24px rgba(34,211,138,0.15)' : 'none',
        transition: 'background-color 0.3s ease-out, border-color 0.3s ease-out, box-shadow 0.3s ease-out',
      }}>

      {/* Sitzt bewusst nur in der Kopfzeile ("Naechstes Gebet heute"), nicht
          mehr tiefer - seit dem Split-Flap-/Wisch-Griff-Umbau ist die Karte
          enger gepackt, und bei 68px ueberlappte das Wasserzeichen die
          Countdown-Zahl/Flap-Ziffern direkt (je nach Emoji-Eigenfarbe trotz
          7% Deckkraft deutlich sichtbar, z.B. beim orange-rosa "Maghrib"). */}
      <div className="absolute right-3 top-2 text-[38px] opacity-[0.08] select-none pointer-events-none leading-none">
        {icon}
      </div>

      <div className="relative z-10">
        {/* Kopf */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-sm font-semibold"
            style={{ color: isClose ? 'var(--app-emerald)' : isNext ? 'var(--app-text2)' : 'var(--app-gold)' }}>
            {isClose ? '🕌 Gleich ist Gebet' : isNext ? 'Nächstes Gebet heute' : 'Für später planen'}
          </p>
          {!isNext && p.nextPrayer && (
            <button
              onClick={() => p.onSelectPrayer(p.nextPrayer!)}
              className="text-[10px] font-bold active:opacity-60"
              style={{ color: 'var(--app-text3)', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
              ← {p.nextPrayer.name}
            </button>
          )}
        </div>

        <div className="flex items-end justify-between">
          <div>
            <p className="text-3xl font-extrabold leading-none"
              style={{ color: 'var(--app-text)', letterSpacing: '-0.03em' }}>
              {shown.name}
            </p>
            <p className="text-sm mt-1" style={{ color: 'var(--app-text2)' }}>{shown.time} Uhr</p>
          </div>
          {minsLeft !== null && minsLeft < 60 ? (
            <FlapCountdown minsLeft={minsLeft} color={isClose ? 'var(--app-emerald)' : 'var(--app-gold)'} />
          ) : (
            <p key={countdown} className="font-mono-app text-4xl font-bold leading-none tabular-nums animate-count-in"
              style={{ color: isClose ? 'var(--app-emerald)' : 'var(--app-gold)', letterSpacing: '-0.02em' }}>
              {countdown}
            </p>
          )}
        </div>

        {/* Gebetszeiten — antippbar, um für ein anderes Gebet zu planen.
            Verbundene Punkte-Schiene statt einzelner Pillen: Ring = naechstes
            Gebet, gefuellter Punkt = gerade ausgewaehlt - zeigt auf einen
            Blick, wo im Tagesablauf man gerade steht (gleiches Prinzip wie
            eine Kapitel-Fortschrittsanzeige, nur fuer den Gebetstag). */}
        {p.allPrayers.length > 0 && (
          <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--app-border)' }}>
            <div className="flex gap-1 relative">
              <div className="absolute left-[10%] right-[10%] h-px pointer-events-none" style={{ top: 9.5, background: 'var(--app-border)' }} />
              {p.allPrayers.map((pr) => {
                const active = pr.id === shown.id;
                const isTheNext = !!p.nextPrayer && pr.id === p.nextPrayer.id;
                return (
                  <button
                    key={pr.id}
                    onClick={() => p.onSelectPrayer(pr)}
                    aria-pressed={active}
                    aria-label={`${pr.name} um ${pr.time} Uhr auswählen`}
                    className="flex-1 min-w-0 flex flex-col items-center gap-1 py-1 rounded-lg relative active:scale-[0.97]"
                    style={{
                      touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                      transition: 'transform 150ms ease-out',
                    }}>
                    <span
                      className="rounded-full shrink-0"
                      style={{
                        width: 11, height: 11,
                        background: active ? 'var(--app-gold)' : 'var(--app-surface1)',
                        border: `2px solid ${active || isTheNext ? 'var(--app-gold)' : 'var(--app-border)'}`,
                        transform: active ? 'scale(1.15)' : 'scale(1)',
                        transition: 'transform 200ms ease-out, background-color 200ms ease-out, border-color 200ms ease-out',
                      }}
                    />
                    <span className="text-[9px] font-bold uppercase tracking-wide truncate max-w-full px-0.5"
                      style={{ color: active ? 'var(--app-gold)' : 'var(--app-text3)' }}>
                      {pr.name}
                    </span>
                    <span className="font-mono-app text-[11px] font-bold tabular-nums"
                      style={{ color: active ? 'var(--app-gold)' : 'var(--app-text2)' }}>
                      {pr.time}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Aktive Fahrt ersetzt die Aktionen */}
        {p.isApproved && hasActiveRide && isNext && (
          <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--app-border)' }}>
            {p.activeDriverRide && (
              <button onClick={p.onOpenDriverRide}
                className="w-full flex items-center justify-between gap-3 rounded-xl p-3 text-left active:scale-[0.97] transition-transform"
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
            )}

            {p.activePassengerRide && (
              <button onClick={p.onOpenPassengerRide}
                className={`w-full flex items-center justify-between gap-3 rounded-xl p-3 text-left active:scale-[0.97] transition-transform ${p.activeDriverRide ? 'mt-2' : ''}`}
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
            )}
          </div>
        )}

        {/* Aktionen für das gewählte Gebet */}
        {p.isApproved && !(hasActiveRide && isNext) && (
          <div className="mt-3 pt-3 flex flex-col gap-2"
            style={{ borderTop: '1px solid var(--app-border)' }}>
            {p.rideRequestCount === 0 && p.driverMaybeCount === 0 && !p.myRideRequest && p.availableDrivers.length === 0 && (
              <p className="text-[11px] text-center" style={{ color: 'var(--app-text3)' }}>
                Noch niemand für {shown.name} angemeldet — sei der Erste!
              </p>
            )}

            {/* Wer faehrt - direkt sichtbar, nicht erst nach Klick auf "Mitfahren" */}
            {p.availableDrivers.length > 0 && (
              <div className="rounded-xl p-2.5 space-y-1.5" style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--app-gold)' }}>
                  Fährt zum {shown.name}
                </p>
                {p.availableDrivers.map((d, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Car size={13} style={{ color: 'var(--app-gold)' }} />
                    <span className="text-xs font-semibold" style={{ color: 'var(--app-text)' }}>{d.name}</span>
                    <span className="text-[10px]" style={{ color: 'var(--app-text3)' }}>
                      · {d.freeSeats > 0 ? `${d.freeSeats} ${d.freeSeats === 1 ? 'Platz' : 'Plätze'} frei` : 'voll'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={p.onToggleCommit}
              disabled={p.togglingCommit}
              className={`w-full py-2.5 rounded-xl text-sm font-bold transition-colors active:scale-[0.97] ${p.popCommit ? 'animate-pop' : ''}`}
              style={{
                background: p.isCommitted ? 'var(--app-emerald)' : 'transparent',
                color: p.isCommitted ? '#fff' : 'var(--app-emerald)',
                border: '2px solid var(--app-emerald)',
                touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
              }}>
              {p.togglingCommit
                ? '...'
                : p.isCommitted
                  ? `Ich komme zum ${shown.name} ✓${p.commitmentCount > 0 ? ` · ${p.commitmentCount}` : ''}`
                  : `Ich komme zum ${shown.name}${p.commitmentCount > 0 ? ` · ${p.commitmentCount} zugesagt` : ''}`}
            </button>

            <div className="flex gap-1.5">
              <button
                onClick={p.onToggleRequest}
                disabled={p.togglingRequest}
                className="flex-1 py-2 rounded-xl text-[11px] font-bold transition-colors active:scale-[0.97]"
                style={{
                  touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                  background: p.myRideRequest ? 'var(--app-blue-dim)' : 'var(--app-surface1)',
                  border: `1px solid ${p.myRideRequest ? 'var(--app-blue)' : 'var(--app-border)'}`,
                  color: p.myRideRequest ? 'var(--app-blue)' : 'var(--app-text2)',
                }}>
                {p.togglingRequest ? '...' : p.myRideRequest ? '✓ Mitfahren' : 'Mitfahren'}
              </button>

              <button
                onClick={p.onToggleMaybe}
                disabled={p.togglingMaybe}
                className="flex-1 py-2 rounded-xl text-[11px] font-bold transition-colors active:scale-[0.97]"
                style={{
                  touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                  background: p.myDriverMaybe ? 'var(--app-gold-dim)' : 'var(--app-surface1)',
                  border: `1px solid ${p.myDriverMaybe ? 'var(--app-gold)' : 'var(--app-border)'}`,
                  color: p.myDriverMaybe ? 'var(--app-gold)' : 'var(--app-text2)',
                }}>
                {p.togglingMaybe ? '...' : p.myDriverMaybe ? '✓ Vielleicht' : 'Vielleicht'}
              </button>

            </div>

            <SwipeToOffer onConfirm={p.onOfferRide} />
          </div>
        )}

        {/* Fußzeile */}
        {p.isApproved && (p.rideRequestCount > 0 || p.driverMaybeCount > 0 || p.todayRiderCount > 0) && (
          <div className="mt-3 pt-2.5 flex items-center justify-between gap-2 flex-wrap text-[11px]"
            style={{ borderTop: '1px solid var(--app-border)' }}>
            <span className="flex items-center gap-2">
              {p.rideRequestCount > 0 && (
                <span style={{ color: 'var(--app-blue)' }}>
                  👥 {p.rideRequestCount} {p.rideRequestCount === 1 ? 'wartet' : 'warten'}
                </span>
              )}
              {p.driverMaybeCount > 0 && (
                <span style={{ color: 'var(--app-gold)' }}>
                  🚗 {p.driverMaybeCount} vielleicht
                </span>
              )}
            </span>
            {p.todayRiderCount > 0 && (
              <span style={{ color: 'var(--app-text2)' }}>
                <b style={{ color: 'var(--app-emerald)' }}>{p.todayRiderCount}</b> heute unterwegs
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
