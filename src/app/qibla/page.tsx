'use client';

import { useEffect, useRef, useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { ArrowLeft, Compass, AlertTriangle, Loader2 } from 'lucide-react';
import { getCurrentPosition } from '@/lib/geolocation';
import { hapticSuccess } from '@/lib/haptics';

// Praezise Koordinaten der Kaaba (Mekka) - Standardwert, den auch andere
// Qibla-Rechner verwenden.
const KAABA = { lat: 21.4224779, lng: 39.8251832 };

function toRad(deg: number) { return (deg * Math.PI) / 180; }
function toDeg(rad: number) { return (rad * 180) / Math.PI; }

// Grosskreis-Peilung (initial bearing) von (lat, lng) zur Kaaba - Standard-
// formel fuer die kuerzeste Route auf der Kugel, nicht die simple (falsche)
// geradlinige Peilung auf einer flachen Karte.
function qiblaBearing(lat: number, lng: number): number {
  const phi1 = toRad(lat);
  const phi2 = toRad(KAABA.lat);
  const deltaLambda = toRad(KAABA.lng - lng);
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function compassLabel(deg: number) {
  const dirs = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

type Status = 'locating' | 'ready' | 'location-denied';
type CompassState = 'idle' | 'active' | 'denied' | 'unsupported';

export default function QiblaPage() {
  const router = useTransitionRouter();
  const [status, setStatus] = useState<Status>('locating');
  const [bearing, setBearing] = useState<number | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [compassState, setCompassState] = useState<CompassState>('idle');

  useEffect(() => {
    getCurrentPosition(
      (pos) => {
        setBearing(qiblaBearing(pos.coords.latitude, pos.coords.longitude));
        setStatus('ready');
      },
      () => setStatus('location-denied')
    );
  }, []);

  // Laeuft nur, solange der Kompass aktiv ist - sauberes An-/Abmelden des
  // Listeners statt eines global immer laufenden Handlers.
  useEffect(() => {
    if (compassState !== 'active') return;
    const handler = (e: DeviceOrientationEvent) => {
      // webkitCompassHeading (iOS/WKWebView): echte Kompass-Peilung, schon
      // um die magnetische Missweisung korrigiert - deutlich zuverlaessiger
      // als die Umrechnung aus alpha, die nur als Rueckfallebene dient.
      const wk = (e as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      const h = typeof wk === 'number' ? wk : e.alpha != null ? (360 - e.alpha) % 360 : null;
      if (h != null) setHeading(h);
    };
    window.addEventListener('deviceorientation', handler);
    return () => window.removeEventListener('deviceorientation', handler);
  }, [compassState]);

  const enableCompass = async () => {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (!DOE) {
      setCompassState('unsupported');
      return;
    }
    if (typeof DOE.requestPermission === 'function') {
      try {
        const result = await DOE.requestPermission();
        if (result !== 'granted') {
          setCompassState('denied');
          return;
        }
      } catch {
        setCompassState('denied');
        return;
      }
    }
    setCompassState('active');
  };

  // Ohne aktiven Kompass bleibt die Scheibe einfach bei "N oben" stehen
  // (effectiveHeading 0) - die Kaaba-Marke sitzt dann an ihrer Peilung
  // relativ zu echtem Norden, bis der Kompass aktiviert wird.
  const effectiveHeading = heading ?? 0;
  // Winkel zwischen "wohin das Handy zeigt" (fester Zeiger oben) und der
  // Kaaba-Marke auf der Scheibe - 0 heisst beide decken sich = Richtung Qibla.
  const rotation = bearing != null ? (bearing - effectiveHeading + 360) % 360 : 0;
  const facingQibla = heading != null && Math.min(rotation, 360 - rotation) < 5;

  // Nur beim Hineindrehen EINMAL spuerbar bestaetigen (steigende Flanke),
  // nicht bei jedem Render waehrend man schon genau richtig steht - sonst
  // wuerde es durchgehend vibrieren, solange man die Haltung haelt.
  const wasFacingQibla = useRef(false);
  useEffect(() => {
    if (facingQibla && !wasFacingQibla.current) {
      hapticSuccess();
    }
    wasFacingQibla.current = facingQibla;
  }, [facingQibla]);

  return (
    <main className="min-h-screen flex flex-col items-center p-4 pt-safe pb-nav-safe" style={{ background: 'var(--app-bg)' }}>
      <div className="w-full max-w-md flex items-center gap-3 mb-8">
        <button
          onClick={() => router.back()}
          className="p-2 rounded-full active:scale-90"
          style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', transition: 'transform 150ms ease-out' }}
        >
          <ArrowLeft size={18} style={{ color: 'var(--app-text)' }} />
        </button>
        <h1 className="text-xl font-bold" style={{ color: 'var(--app-text)' }}>Qibla-Richtung</h1>
      </div>

      {status === 'locating' && (
        <div className="py-20"><Loader2 className="animate-spin" style={{ color: 'var(--app-text3)' }} /></div>
      )}

      {status === 'location-denied' && (
        <div className="w-full max-w-md rounded-2xl p-5 text-center flex flex-col items-center gap-2" style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>
          <AlertTriangle style={{ color: 'var(--app-rose)' }} />
          <p className="text-sm" style={{ color: 'var(--app-text2)' }}>
            Für die Qibla-Richtung brauchen wir deinen Standort. Bitte in den Handy-Einstellungen erlauben und erneut öffnen.
          </p>
        </div>
      )}

      {status === 'ready' && bearing != null && (
        <div className="w-full max-w-md flex flex-col items-center gap-7">
          {/* Echtes Kompass-Prinzip: die GANZE Scheibe (N/O/S/W + Kaaba-
              Marke) dreht sich zusammen gegen die Geraete-Peilung, sodass
              N immer zum wirklichen Norden zeigt - wie bei einer echten
              Kompass-App. Die Kaaba sitzt dabei am Rand an ihrer festen
              Peilung (bewegt sich mit der Scheibe mit); ein fester Zeiger
              oben (ausserhalb der drehenden Scheibe) markiert "dahin schaut
              das Handy gerade" - decken sich beide, schaut man Richtung Qibla. */}
          <div className="relative" style={{ width: 256, height: 256 }}>
            <div className="absolute inset-0 rounded-full" style={{ border: '1px solid var(--app-border)', background: 'var(--app-surface2)' }} />

            {/* Fester Zeiger: zeigt immer dahin, wo das Handy gerade hinzeigt */}
            <div className="absolute left-1/2 -translate-x-1/2" style={{ top: -2 }}>
              <div style={{
                width: 0, height: 0,
                borderLeft: '7px solid transparent',
                borderRight: '7px solid transparent',
                borderTop: `12px solid ${facingQibla ? 'var(--app-emerald)' : 'var(--app-text3)'}`,
                transition: 'border-top-color 200ms ease-out',
              }} />
            </div>

            {/* Drehende Scheibe */}
            <div
              className="absolute inset-0"
              style={{
                transform: `rotate(${-effectiveHeading}deg)`,
                transition: compassState === 'active' ? 'transform 150ms linear' : 'none',
              }}
            >
              <span className="absolute left-1/2 top-3 text-[11px] font-bold" style={{ transform: `translateX(-50%) rotate(${effectiveHeading}deg)`, color: 'var(--app-text3)' }}>N</span>
              <span className="absolute left-1/2 bottom-3 text-[11px] font-bold" style={{ transform: `translateX(-50%) rotate(${effectiveHeading}deg)`, color: 'var(--app-text3)' }}>S</span>
              <span className="absolute top-1/2 left-3 text-[11px] font-bold" style={{ transform: `translateY(-50%) rotate(${effectiveHeading}deg)`, color: 'var(--app-text3)' }}>W</span>
              <span className="absolute top-1/2 right-3 text-[11px] font-bold" style={{ transform: `translateY(-50%) rotate(${effectiveHeading}deg)`, color: 'var(--app-text3)' }}>O</span>

              {/* Kaaba-Marke am Rand, an ihrer festen Peilung (bearing) ab Norden */}
              <div className="absolute inset-0" style={{ transform: `rotate(${bearing}deg)` }}>
                <div className="absolute left-1/2 w-9 h-9 rounded-full flex items-center justify-center text-base"
                  style={{
                    top: 6,
                    transform: `translateX(-50%) rotate(${effectiveHeading - bearing}deg)`,
                    background: facingQibla ? 'var(--app-emerald)' : 'var(--app-gold-dim)',
                    border: `1px solid ${facingQibla ? 'var(--app-emerald)' : 'var(--app-gold)'}`,
                    transition: 'background-color 200ms ease-out, border-color 200ms ease-out',
                  }}>
                  🕋
                </div>
              </div>
            </div>

            {/* Mittelpunkt der Scheibe, rein optisch */}
            <div className="absolute left-1/2 top-1/2 w-2 h-2 rounded-full -translate-x-1/2 -translate-y-1/2" style={{ background: 'var(--app-text3)' }} />
          </div>

          {compassState === 'active' ? (
            <p className="text-sm font-semibold transition-colors duration-200" style={{ color: facingQibla ? 'var(--app-emerald)' : 'var(--app-text2)' }}>
              {facingQibla ? '✓ Du schaust Richtung Qibla' : 'Dreh dich, bis die Kaaba oben am Zeiger steht'}
            </p>
          ) : (
            <button
              onClick={enableCompass}
              className="w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.97]"
              style={{ background: 'var(--app-gold)', color: '#fff', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', transition: 'transform 150ms ease-out' }}
            >
              <Compass size={16} /> Kompass aktivieren
            </button>
          )}

          {compassState === 'denied' && (
            <p className="text-xs text-center" style={{ color: 'var(--app-text3)' }}>
              Kompasszugriff wurde abgelehnt. Die Richtung ({Math.round(bearing)}° {compassLabel(bearing)} von Norden) stimmt trotzdem - gleiche sie selbst mit einem Kompass ab.
            </p>
          )}
          {compassState === 'unsupported' && (
            <p className="text-xs text-center" style={{ color: 'var(--app-text3)' }}>
              Dieses Gerät unterstützt keinen digitalen Kompass. Die Richtung ist {Math.round(bearing)}° {compassLabel(bearing)} von Norden aus gemessen.
            </p>
          )}

          <p className="text-xs" style={{ color: 'var(--app-text3)' }}>
            {Math.round(bearing)}° {compassLabel(bearing)} von Norden · Entfernung zur Kaaba berücksichtigt den kürzesten Weg auf der Erdkugel
          </p>
        </div>
      )}
    </main>
  );
}
