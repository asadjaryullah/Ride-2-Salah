'use client';

import { useEffect, useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { ArrowLeft, Compass, AlertTriangle, Loader2 } from 'lucide-react';
import { getCurrentPosition } from '@/lib/geolocation';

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

  // Drehung des Pfeils relativ zur Bildschirm-Oberkante: 0 Grad heisst "der
  // Pfeil zeigt genau dahin, wo das Handy gerade hinzeigt" - stimmt das mit
  // der Qibla-Peilung ueberein, zeigt der Pfeil nach oben = Nutzer schaut
  // Richtung Kaaba. Ohne Kompass bleibt die Drehung einfach auf der reinen
  // Peilung ab Norden stehen (Pfeil zeigt dann relativ zu "oben = Norden").
  const rotation = bearing != null ? (bearing - (heading ?? 0) + 360) % 360 : 0;
  const facingQibla = heading != null && Math.min(rotation, 360 - rotation) < 5;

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
          <div className="relative" style={{ width: 256, height: 256 }}>
            <div className="absolute inset-0 rounded-full" style={{ border: '1px solid var(--app-border)', background: 'var(--app-surface2)' }} />

            {/* Bewusst KEINE festen N/O/S/W-Beschriftungen mehr: Waeren sie
                fest am Kreis (N immer oben), waere das falsch, sobald sich
                nur der Pfeil dreht - zwei widerspruechliche Modelle
                gleichzeitig. Richtig waere entweder beides fest (dann
                dreht sich gar nichts) oder beides drehend (kompletter
                Kompass-Dreh wie in einer echten Kompass-App) - fuer den
                eigentlichen Zweck hier (Handy drehen, bis Pfeil nach oben
                zeigt) reicht der Pfeil allein, ohne diese Verwirrung. */}

            <div
              className="absolute inset-0 flex items-start justify-center"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: compassState === 'active' ? 'transform 150ms linear' : 'none',
              }}
            >
              <div className="flex flex-col items-center" style={{ paddingTop: 16 }}>
                <div style={{
                  width: 0, height: 0,
                  borderLeft: '9px solid transparent',
                  borderRight: '9px solid transparent',
                  borderBottom: `20px solid ${facingQibla ? 'var(--app-emerald)' : 'var(--app-gold)'}`,
                  transition: 'border-bottom-color 200ms ease-out',
                }} />
                <div style={{
                  width: 3, height: 86,
                  background: facingQibla ? 'var(--app-emerald)' : 'var(--app-gold)',
                  transition: 'background-color 200ms ease-out',
                }} />
              </div>
            </div>

            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-11 h-11 rounded-lg flex items-center justify-center text-xl"
                style={{ background: 'var(--app-gold-dim)', border: '1px solid var(--app-gold)' }}>
                🕋
              </div>
            </div>
          </div>

          {compassState === 'active' ? (
            <p className="text-sm font-semibold transition-colors duration-200" style={{ color: facingQibla ? 'var(--app-emerald)' : 'var(--app-text2)' }}>
              {facingQibla ? '✓ Du schaust Richtung Qibla' : 'Dreh dich, bis der Pfeil nach oben zeigt'}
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
