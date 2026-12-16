'use client';

import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useTransitionRouter } from 'next-view-transitions';
import { APIProvider, Map, useMapsLibrary, useMap, AdvancedMarker, Pin } from '@vis.gl/react-google-maps';
import { Card } from "@/components/ui/card";
import { Loader2, Navigation, User, Phone, CheckSquare, MapPin, MessageCircle, XCircle, ArrowLeft, RotateCcw, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { todayBerlin } from '@/lib/date';
import { shareText, openWhatsAppChat } from '@/lib/share';
import { watchPosition, clearWatch } from '@/lib/geolocation';
import { Capacitor } from '@capacitor/core';
import { RideLiveActivity } from '@/lib/ride-live-activity';
import PullToRefresh from '@/components/PullToRefresh';

// Grobe ETA-Schaetzung ohne zusaetzlichen Directions-API-Aufruf: ca. 30 km/h
// Durchschnittsgeschwindigkeit im Ort angenommen (500m/Minute) - reicht fuer
// die Dynamic-Island-Anzeige, muss keine exakte Routen-Zeit sein.
function estimateEtaMinutes(distanceMeters: number) {
  return Math.max(0, Math.round(distanceMeters / 500));
}

const MAP_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
const MOSQUE_LOCATION = { lat: 49.685590, lng: 8.593480 };

// Hilfsfunktion: Abstand berechnen
function getDistanceInMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI/180;
  const φ2 = lat2 * Math.PI/180;
  const Δφ = (lat2-lat1) * Math.PI/180;
  const Δλ = (lon2-lon1) * Math.PI/180;

  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ/2) * Math.sin(Δλ/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

const contactPassengerOnWhatsApp = (phone: string, name: string) => {
  if (!phone) return;
  const cleanNumber = phone.replace(/[^0-9]/g, '').replace(/^0/, '49');
  openWhatsAppChat(cleanNumber, `Salam Alaikum ${name}, ich bin gleich da! 🚗`);
};

// Route zeichnen
function Directions({ userLocation }: { userLocation: {lat: number, lng: number} | null }) {
  const map = useMap();
  const routesLibrary = useMapsLibrary('routes');
  const [ds, setDs] = useState<google.maps.DirectionsService | null>(null);
  const [dr, setDr] = useState<google.maps.DirectionsRenderer | null>(null);

  useEffect(() => {
    if (!routesLibrary || !map) return;
    setDs(new routesLibrary.DirectionsService());
    setDr(new routesLibrary.DirectionsRenderer({
      map,
      suppressMarkers: true,
      polylineOptions: { strokeColor: '#5B7FFF', strokeWeight: 5 }
    }));
  }, [routesLibrary, map]);

  useEffect(() => {
    if (!ds || !dr || !userLocation) return;
    ds.route({
      origin: userLocation,
      destination: MOSQUE_LOCATION,
      travelMode: google.maps.TravelMode.DRIVING,
    }).then((res) => dr.setDirections(res));
  }, [ds, dr, userLocation]);

  return null;
}

export default function DriverDashboard() {
  const router = useTransitionRouter();
  const [startPoint, setStartPoint] = useState<{lat: number, lng: number} | null>(null);
  const [currentPos, setCurrentPos] = useState<{lat: number, lng: number} | null>(null);
  const [passengers, setPassengers] = useState<any[]>([]);
  const [rideId, setRideId] = useState<string | null>(null);
  const [noRide, setNoRide] = useState(false);
  const [loadingEnd, setLoadingEnd] = useState(false);
  const [ridePrayerName, setRidePrayerName] = useState('');

  // Dialog & Undo
  const [confirmType, setConfirmType] = useState<'end' | 'cancel' | null>(null);
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoCountdown, setUndoCountdown] = useState(5);
  const undoIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const undoCancelledRef = useRef(false);

  const rideEndedRef = useRef(false);
  const gpsErrorShownRef = useRef(false);
  // Das Info-Panel unten ist ein eigener Scroll-Container (overflow-y-auto),
  // nicht die Seite selbst - PullToRefresh muss deshalb dessen scrollTop
  // pruefen statt window.scrollY, das hier nie ueber 0 steigt.
  const infoPanelRef = useRef<HTMLDivElement>(null);
  const liveActivityStartedRef = useRef(false);
  const lastLiveActivityUpdateRef = useRef(0);
  // Letzte an die Live Activity gesendeten Werte (ausser Mitfahrer-Zahl) -
  // damit fetchPassengers() unten sofort ein update() mit der neuen Zahl
  // schicken kann, ohne auf den naechsten 8s-GPS-Takt warten zu muessen.
  const lastLiveActivityEtaRef = useRef(0);
  const lastLiveActivityStageRef = useRef<0 | 1 | 2>(0);
  const lastLiveActivityStatusRef = useRef('Fahrt gestartet');

  // Refs für Notification-Logik
  const previousCountRef = useRef(0);
  const isFirstLoadRef = useRef(true);
  /* Richtung der letzten Aenderung. Bewusst kein Boolean mit Timer: Ein Timer
     wuerde die Klasse spaeter zurueckschalten, und ein Klassenwechsel startet
     die Animation erneut - die Zahl wuerde ein zweites Mal zucken. So bleibt
     die Klasse stehen, bis sich die Zahl wirklich wieder aendert. */
  const [countDelta, setCountDelta] = useState<'up' | 'down' | null>(null);

  // Live-Passenger-Ref für GPS-Closure + bereits benachrichtigte Passagiere
  const passengersRef = useRef<any[]>([]);
  const notifiedApproachRef = useRef<Set<string>>(new Set());
  const notifiedEtaRef = useRef<Set<string>>(new Set());
  const notifiedDepartureRef = useRef(false);

  // Cleanup undo interval on unmount
  useEffect(() => {
    return () => {
      if (undoIntervalRef.current) clearInterval(undoIntervalRef.current);
    };
  }, []);

  // 1. Eigene Fahrt laden
  useEffect(() => {
    const fetchRide = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const today = todayBerlin();

      const { data: ride } = await supabase
        .from('rides')
        .select('*')
        .eq('driver_id', user.id)
        .eq('status', 'active')
        .eq('ride_date', today)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (ride) {
        setRideId(ride.id);
        if (ride.start_lat) setStartPoint({ lat: ride.start_lat, lng: ride.start_lon });
        if (ride.prayer_id) {
          const { data: prayer } = await supabase.from('prayer_times').select('name').eq('id', ride.prayer_id).single();
          if (prayer) setRidePrayerName(prayer.name);
        }
      } else {
        // Kein stiller Rauswurf auf die Startseite — sonst wirkt es, als haette
        // das Antippen der eigenen Fahrt einfach nicht funktioniert.
        setNoRide(true);
      }
    };
    fetchRide();
  }, [router]);

  // 2. Passagiere laden & Benachrichtigen
  useEffect(() => {
    if (!rideId) return;

    const fetchPassengers = async () => {
      const { data } = await supabase
        .from('bookings')
        .select('*')
        .eq('ride_id', rideId)
        .eq('status', 'accepted');

      if (data) {
        setPassengers(data);
        passengersRef.current = data;

        // Check: Neue Buchung oder Stornierung?
        const currentCount = data.length;
        const prevCount = previousCountRef.current;
        if (!isFirstLoadRef.current) {
          // Mitfahrer-Zahl in der Live Activity sofort nachziehen, nicht
          // erst beim naechsten 8s-GPS-Takt - die anderen Felder bleiben
          // unveraendert (letzter bekannter Stand aus den Refs).
          if (currentCount !== prevCount && liveActivityStartedRef.current) {
            RideLiveActivity.update({
              statusText: lastLiveActivityStatusRef.current,
              etaMinutes: lastLiveActivityEtaRef.current,
              stage: lastLiveActivityStageRef.current,
              passengerCount: currentCount,
            }).catch(() => {});
          }
          if (currentCount > prevCount) {
            setCountDelta('up');
            const newPassenger = data[data.length - 1];
            const name = newPassenger?.passenger_name || "Jemand";
            if (Notification.permission === "granted") {
              new Notification("Neuer Mitfahrer! 🙋‍♂️", { body: `${name} hat gerade deine Fahrt gebucht.`, icon: "/icon.png" });
            } else {
              toast.success(`${name} hat deine Fahrt gebucht! 🙋`);
            }
          } else if (currentCount < prevCount) {
            setCountDelta('down');
            if (Notification.permission === "granted") {
              new Notification("Mitfahrer abgesprungen ⚠️", { body: "Ein Mitfahrer hat seine Buchung storniert.", icon: "/icon.png" });
            } else {
              toast.warning("Ein Mitfahrer hat seine Buchung storniert.");
            }
          }
        }
        previousCountRef.current = currentCount;
        isFirstLoadRef.current = false;
      }
    };

    fetchPassengers();
    const interval = setInterval(fetchPassengers, 10000);
    return () => clearInterval(interval);
  }, [rideId]);

  // 3. Fahrt tatsächlich beenden (nach Bestätigung + Undo-Zeit)
  const executeEndRide = async () => {
    if (!rideId || rideEndedRef.current) return;
    rideEndedRef.current = true;
    setLoadingEnd(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/complete-ride', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ ride_id: rideId }),
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Fehler');
      RideLiveActivity.end({
        statusText: 'Angekommen',
        etaMinutes: 0,
        stage: 2,
        passengerCount: passengersRef.current.length,
      }).catch(() => {});
      router.push('/arrival');
    } catch (err: any) {
      toast.error("Fehler: " + err.message);
      setLoadingEnd(false);
      rideEndedRef.current = false;
    }
  };

  // Undo-Countdown starten (5s bis executeEndRide)
  const startUndoCountdown = () => {
    setUndoVisible(true);
    setUndoCountdown(5);
    undoCancelledRef.current = false;
    let count = 5;
    undoIntervalRef.current = setInterval(() => {
      count--;
      setUndoCountdown(count);
      if (count <= 0) {
        if (undoIntervalRef.current) clearInterval(undoIntervalRef.current);
        setUndoVisible(false);
        if (!undoCancelledRef.current) executeEndRide();
      }
    }, 1000);
  };

  const handleUndo = () => {
    undoCancelledRef.current = true;
    if (undoIntervalRef.current) clearInterval(undoIntervalRef.current);
    setUndoVisible(false);
  };

  // Fahrt beenden: manuell → Confirm Dialog, auto (Geofencing) → direkt Undo-Toast
  const handleEndRide = (auto = false) => {
    if (rideEndedRef.current) return;
    if (auto) {
      startUndoCountdown();
    } else {
      setConfirmType('end');
    }
  };

  // 4. Fahrt ABSAGEN (Stornieren)
  const executeCancelRide = async () => {
    setConfirmType(null);
    setLoadingEnd(true);
    await supabase.from('bookings').delete().eq('ride_id', rideId);
    const { error } = await supabase.from('rides').delete().eq('id', rideId);
    if (!error) {
      RideLiveActivity.end().catch(() => {});
      router.push('/');
    } else {
      toast.error("Fehler beim Stornieren: " + error.message);
      setLoadingEnd(false);
    }
  };

  // 5. GPS Tracking & Live-Update in DB
  useEffect(() => {
    if (!rideId || rideEndedRef.current) return;

    /* watchPosition() liefert die Watcher-ID in der nativen App per Promise
       statt sofort synchron wie im Browser (siehe lib/geolocation.ts) - ein
       Ref haelt sie fest, damit das Aufraeumen unten die richtige ID findet,
       auch wenn der Effekt schon vor Ankunft der ID wieder abgebaut wird. */
    let cancelled = false;
    let watcherId: string | number | null = null;

    watchPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCurrentPos({ lat, lng });

        // Position in DB speichern (für Mitfahrer sichtbar machen)
        await supabase
          .from('rides')
          .update({ current_lat: lat, current_lon: lng })
          .eq('id', rideId);

        // Geofencing: Moschee erreicht
        const distance = getDistanceInMeters(lat, lng, MOSQUE_LOCATION.lat, MOSQUE_LOCATION.lng);
        if (distance < 150) {
          handleEndRide(true);
        }

        const { data: { session } } = await supabase.auth.getSession();

        // Dynamic Island / Sperrbildschirm - hoechstens alle 8s aktualisieren,
        // nicht bei jedem (deutlich haeufigeren) GPS-Takt.
        const now = Date.now();
        if (now - lastLiveActivityUpdateRef.current > 8000) {
          lastLiveActivityUpdateRef.current = now;
          const etaMinutes = estimateEtaMinutes(distance);
          lastLiveActivityEtaRef.current = etaMinutes;
          if (!liveActivityStartedRef.current) {
            liveActivityStartedRef.current = true;
            lastLiveActivityStageRef.current = 0;
            lastLiveActivityStatusRef.current = 'Fahrt gestartet';
            RideLiveActivity.start({
              role: 'driver',
              prayerName: ridePrayerName || 'Gebet',
              rideId: rideId || '',
              statusText: lastLiveActivityStatusRef.current,
              etaMinutes,
              stage: 0,
              passengerCount: passengersRef.current.length,
            }).then((result) => {
              // start() loest nie ab (reject), sondern meldet ein
              // Fehlschlagen ueber {started:false, reason} - ohne diese
              // Auswertung verschwindet der Grund bisher komplett lautlos.
              if (!result?.started) {
                console.error('Live Activity nicht gestartet:', result?.reason);
                toast.error('Live Activity nicht gestartet: ' + (result?.reason || 'unbekannt'));
              }
            }).catch((err) => {
              console.error('Live Activity start() fehlgeschlagen:', err);
            });

            // Einmalige Push an alle Mitfahrer, sobald der Fahrer wirklich
            // losfaehrt (erster GPS-Fix nach Fahrtstart).
            if (!notifiedDepartureRef.current) {
              notifiedDepartureRef.current = true;
              fetch('/api/notify-departed', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${session?.access_token ?? ''}`,
                },
                body: JSON.stringify({
                  ride_id: rideId,
                  driver_name: passengersRef.current[0]?.driver_name ?? '',
                }),
              }).catch((e) => console.error('notify-departed: keine Verbindung', e));
            }
          } else {
            lastLiveActivityStageRef.current = 1;
            lastLiveActivityStatusRef.current = 'Fahrt läuft';
            RideLiveActivity.update({
              statusText: lastLiveActivityStatusRef.current,
              etaMinutes,
              stage: 1,
              passengerCount: passengersRef.current.length,
            }).catch(() => {});
          }
        }

        // Heads-up-Push pro Mitfahrer: ca. 3 Minuten ETA zur Abholstelle.
        for (const p of passengersRef.current) {
          if (!p.pickup_lat || !p.pickup_lon) continue;
          if (notifiedEtaRef.current.has(p.passenger_id)) continue;
          const etaToPassenger = estimateEtaMinutes(getDistanceInMeters(lat, lng, p.pickup_lat, p.pickup_lon));
          if (etaToPassenger <= 3) {
            try {
              const res = await fetch('/api/notify-eta', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${session?.access_token ?? ''}`,
                },
                body: JSON.stringify({
                  ride_id: rideId,
                  passenger_id: p.passenger_id,
                  driver_name: p.driver_name ?? '',
                }),
              });
              if (res.ok) {
                notifiedEtaRef.current.add(p.passenger_id);
              } else {
                console.error('notify-eta:', res.status, await res.text().catch(() => ''));
              }
            } catch (e) {
              console.error('notify-eta: keine Verbindung', e);
            }
          }
        }

        // Proximity push: 500 m zur Abholstelle → einmalige Benachrichtigung pro Passagier
        for (const p of passengersRef.current) {
          if (!p.pickup_lat || !p.pickup_lon) continue;
          if (notifiedApproachRef.current.has(p.passenger_id)) continue;
          const dist = getDistanceInMeters(lat, lng, p.pickup_lat, p.pickup_lon);
          if (dist <= 500) {
            /* Erst nach erfolgreicher Antwort als benachrichtigt merken.
               Vorher wurde der Mitfahrer sofort markiert und die Anfrage
               fire-and-forget abgeschickt: Schlug sie fehl, galt er trotzdem
               als informiert und wurde nie wieder versucht — er stand dann
               vergeblich an der Straße. Jetzt greift der nächste GPS-Takt. */
            try {
              const res = await fetch('/api/notify-approaching', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${session?.access_token ?? ''}`,
                },
                body: JSON.stringify({
                  ride_id: rideId,
                  passenger_id: p.passenger_id,
                  driver_name: p.driver_name ?? '',
                }),
              });
              if (res.ok) {
                notifiedApproachRef.current.add(p.passenger_id);
              } else {
                console.error('notify-approaching:', res.status, await res.text().catch(() => ''));
              }
            } catch (e) {
              console.error('notify-approaching: keine Verbindung', e);
            }
          }
        }
      },
      (err) => {
        if (err.code !== err.TIMEOUT && !gpsErrorShownRef.current) {
          gpsErrorShownRef.current = true;
          toast.error("GPS nicht verfügbar. Bitte GPS aktivieren.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    ).then((id) => {
      if (cancelled) clearWatch(id);
      else watcherId = id;
    });

    return () => {
      cancelled = true;
      if (watcherId !== null) clearWatch(watcherId);
    };
    /* handleEndRide steht bewusst NICHT in den Abhaengigkeiten: Die Funktion
       arbeitet ausschliesslich mit Refs und Zustands-Setzern, ist also nie
       veraltet. Nimmt man sie auf, wird der GPS-Waechter bei jedem Rendern
       abgebaut und neu gestartet - das kostet Akku und unterbricht die Ortung
       mitten in der Fahrt. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rideId]);

  if (noRide) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 gap-4" style={{ background: 'var(--app-bg)' }}>
        <div className="w-full max-w-md rounded-2xl p-6 text-center"
          style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>
          <p className="text-lg font-extrabold" style={{ color: 'var(--app-text)' }}>
            Keine aktive Fahrt
          </p>
          <p className="text-sm mt-2" style={{ color: 'var(--app-text2)' }}>
            Für heute ist keine Fahrt von dir eingetragen. Vielleicht wurde sie
            schon beendet oder abgesagt.
          </p>
          <div className="flex flex-col gap-2 mt-5">
            <Button className="w-full" onClick={() => router.push('/select-prayer?role=driver')}>
              Neue Fahrt anbieten
            </Button>
            <Button variant="outline" className="w-full" onClick={() => router.push('/')}>
              Zur Startseite
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col relative" style={{ background: 'var(--app-bg)' }}>

      {/* Zurück-Button - top per env(safe-area-inset-top) statt fix, da die
          Karte darunter bewusst randlos bis unter die Dynamic Island geht
          (seit viewport-fit=cover) und der Knopf sonst darunter sitzen
          wuerde. */}
      <div className="absolute left-4 z-50" style={{ top: 'calc(1rem + env(safe-area-inset-top))' }}>
        <Button
          size="icon"
          className="rounded-full shadow-md h-10 w-10"
          style={{ background: 'var(--app-surface2)', color: 'var(--app-text)', border: '1px solid var(--app-border)' }}
          onClick={() => router.push('/')}
        >
          <ArrowLeft className="h-6 w-6" />
        </Button>
      </div>

      {/* KARTE */}
      <div className="h-[55vh] w-full relative">
        <APIProvider apiKey={MAP_API_KEY}>
          <Map defaultCenter={MOSQUE_LOCATION} defaultZoom={14} disableDefaultUI={true} mapId="DEMO_MAP_ID">
            <Directions userLocation={startPoint} />
            <AdvancedMarker position={MOSQUE_LOCATION} title="Moschee"><div className="text-3xl">🕌</div></AdvancedMarker>

            {startPoint && (
              <AdvancedMarker position={startPoint} title="Start">
                 <Pin background={'#666'} glyphColor={'#fff'} borderColor={'#888'} scale={0.8} />
              </AdvancedMarker>
            )}

            {currentPos && (
              <AdvancedMarker position={currentPos} title="Ich">
                 <div className="w-4 h-4 rounded-full border-2 shadow-lg animate-pulse" style={{ background: 'var(--app-blue)', borderColor: 'white' }}></div>
              </AdvancedMarker>
            )}

            {passengers.map((p) => (
              p.pickup_lat && p.pickup_lon && (
                <AdvancedMarker
                  key={p.id}
                  position={{ lat: p.pickup_lat, lng: p.pickup_lon }}
                  title={p.passenger_name}
                >
                  <div className="p-1.5 rounded-full border-2 shadow-md" style={{ background: 'var(--app-blue)', borderColor: 'white' }}>
                    <User size={16} color="white" />
                  </div>
                </AdvancedMarker>
              )
            ))}
          </Map>
        </APIProvider>
      </div>

      {/* INFO UNTEN */}
      <div ref={infoPanelRef} className="flex-1 p-6 -mt-6 rounded-t-3xl z-10 shadow-up overflow-y-auto overscroll-contain pb-10" style={{ background: 'var(--app-surface2)' }}>
        <div className="w-12 h-1 rounded-full mx-auto mb-6" style={{ background: 'var(--app-border)' }}></div>

        <PullToRefresh onRefresh={() => window.location.reload()} scrollRef={infoPanelRef} contentClassName="">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold" style={{ color: 'var(--app-text)' }}>Aktive Fahrt</h1>
          <span className="text-xs font-bold px-2 py-1 rounded-full animate-pulse" style={{ background: 'var(--app-emerald-dim)', color: 'var(--app-emerald)' }}>
            GPS AKTIV
          </span>
        </div>

        {/* key sorgt dafuer, dass React die Zahl neu einhaengt und die
            Animation erneut laeuft - sonst spielt sie nur beim ersten Mal. */}
        <h3 className="text-sm font-semibold mb-3" style={{ color: 'var(--app-text2)' }}>
          Abholungen (
          <span
            key={passengers.length}
            className={`inline-block tabular-nums ${countDelta === 'up' ? 'animate-pop' : 'animate-count-in'}`}
          >
            {passengers.length}
          </span>
          )
        </h3>

        {passengers.length === 0 ? (
          <p className="text-sm mb-6 p-4 rounded-xl text-center border border-dashed" style={{ color: 'var(--app-text3)', background: 'var(--app-card)', borderColor: 'var(--app-border)' }}>
            Noch keine Mitfahrer gebucht.
          </p>
        ) : (
          <div className="space-y-3 mb-8">
            {passengers.map((p, i) => (
              <div key={p.id} className="flex justify-between items-center p-3 rounded-xl animate-in slide-in-from-right duration-300" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', animationDelay: `${i * 60}ms`, animationFillMode: 'both' }}>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-full shadow-sm" style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>
                    <MapPin size={18} style={{ color: 'var(--app-blue)' }}/>
                  </div>
                  <div>
                    <p className="font-bold" style={{ color: 'var(--app-text)' }}>{p.passenger_name}</p>
                    <p className="text-xs" style={{ color: 'var(--app-text2)' }}>
                       {p.seats_booked > 1 ? `${p.seats_booked} Personen` : '1 Person'} warten
                    </p>
                    {currentPos && p.pickup_lat && p.pickup_lon && (() => {
                      const dist = Math.round(getDistanceInMeters(currentPos.lat, currentPos.lng, p.pickup_lat, p.pickup_lon));
                      return (
                        <p className="text-xs font-bold mt-0.5" style={{ color: dist < 300 ? 'var(--app-emerald)' : 'var(--app-text3)' }}>
                          📍 {dist < 1000 ? `${dist} m` : `${(dist / 1000).toFixed(1)} km`} entfernt
                        </p>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex gap-2">
                  {p.passenger_phone ? (
                    <Button
                      size="icon"
                      onClick={() => contactPassengerOnWhatsApp(p.passenger_phone, p.passenger_name)}
                      className="bg-green-500 hover:bg-green-600 rounded-full h-10 w-10 shadow-sm text-white"
                    >
                      <MessageCircle size={18} />
                    </Button>
                  ) : (
                    <Button size="icon" disabled className="rounded-full h-10 w-10" style={{ background: 'var(--app-surface2)', color: 'var(--app-text3)', opacity: 0.4 }}>
                      <MessageCircle size={18} />
                    </Button>
                  )}
                  {p.passenger_phone ? (
                    <a href={`tel:${p.passenger_phone}`}>
                      <Button size="icon" variant="outline" className="rounded-full h-10 w-10"
                        style={{ color: 'var(--app-emerald)', borderColor: 'var(--app-emerald)', background: 'var(--app-emerald-dim)' }}>
                        <Phone size={18} />
                      </Button>
                    </a>
                  ) : (
                    <Button size="icon" disabled className="rounded-full h-10 w-10" style={{ background: 'var(--app-surface2)', color: 'var(--app-text3)', opacity: 0.4 }}>
                      <Phone size={18} />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {/* Utility buttons: side by side */}
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="outline"
              className="h-11 rounded-xl text-sm"
              style={{ borderColor: 'var(--app-blue)', color: 'var(--app-blue)', background: 'var(--app-blue-dim)' }}
              onClick={() => {
                 const origin = `${startPoint?.lat},${startPoint?.lng}`;
                 const destination = `${MOSQUE_LOCATION.lat},${MOSQUE_LOCATION.lng}`;
                 const waypoints = passengers.map(p => `${p.pickup_lat},${p.pickup_lon}`).join('|');
                 const webUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&waypoints=${waypoints}&travelmode=driving`;
                 if (Capacitor.getPlatform() === 'ios') {
                   // Universal Links (https://maps.google.com/...) werden von
                   // iOS nicht zuverlaessig direkt an die Maps-App
                   // weitergereicht, wenn sie aus einer FREMDEN App heraus per
                   // UIApplication.open() geoeffnet werden (genau das macht
                   // Capacitors WKWebView-Delegate fuer window.open) - iOS
                   // zeigt dann zuerst Safari, das erst per Smart-Banner zur
                   // App wechselt. Das offizielle comgooglemaps://-Schema
                   // umgeht Universal Links komplett und oeffnet die
                   // installierte App direkt, ganz ohne Zwischenschritt.
                   window.location.href = `comgooglemaps://?saddr=${origin}&daddr=${destination}&waypoints=${waypoints}&directionsmode=driving`;
                   // Unbekanntes URL-Schema (App nicht installiert) loest
                   // weder Fehler noch sichtbare Reaktion aus - nach kurzer
                   // Wartezeit auf die Web-Variante zurueckfallen.
                   setTimeout(() => { window.open(webUrl, '_blank'); }, 500);
                 } else {
                   window.open(webUrl, '_blank');
                 }
              }}
            >
              <Navigation className="mr-1.5" size={17} /> Navigation
            </Button>

            <Button
              variant="outline"
              className="h-11 rounded-xl text-sm"
              style={{ borderColor: '#25D366', color: '#25D366', background: 'rgba(37,211,102,0.08)' }}
              onClick={() => {
                const prayer = ridePrayerName || 'Gebet';
                const freeSeats = passengers.length > 0 ? '' : '\nNoch Plätze frei!';
                // Adresse der laufenden Seite, damit der geteilte Link auch nach
                // einem Domainwechsel stimmt
                const msg = `🚗 Ich fahre gleich zum ${prayer}!${freeSeats}\nJetzt mitbuchen: ${window.location.origin}`;
                shareText(msg);
              }}
            >
              <Share2 className="mr-1.5" size={17} /> WhatsApp
            </Button>
          </div>

          <Button
            className="w-full h-12 text-lg rounded-xl"
            style={{ background: 'var(--app-text)', color: 'var(--app-bg)' }}
            onClick={() => handleEndRide(false)}
            disabled={loadingEnd || undoVisible}
          >
            {loadingEnd ? <Loader2 className="animate-spin mr-2"/> : <CheckSquare className="mr-2" size={20} />}
            Fahrt beenden
          </Button>

          <Button
            variant="ghost"
            className="w-full"
            style={{ color: 'var(--app-rose)' }}
            onClick={() => setConfirmType('cancel')}
            disabled={loadingEnd || undoVisible}
          >
            <XCircle className="mr-2" size={18} /> Fahrt absagen
          </Button>
        </div>
        </PullToRefresh>

      </div>

      {/* CONFIRM DIALOG (Bottom Sheet) */}
      {confirmType && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end animate-in fade-in duration-150" onClick={() => setConfirmType(null)}>
          <div className="w-full rounded-t-3xl p-6 space-y-3 animate-in slide-in-from-bottom-4 duration-300 ease-out" style={{ background: 'var(--app-surface2)' }} onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-1 rounded-full mx-auto mb-2" style={{ background: 'var(--app-border)' }}></div>
            <h3 className="text-lg font-bold text-center" style={{ color: 'var(--app-text)' }}>
              {confirmType === 'end' ? 'Fahrt beenden?' : 'Fahrt absagen?'}
            </h3>
            <p className="text-sm text-center pb-2" style={{ color: 'var(--app-text2)' }}>
              {confirmType === 'end'
                ? 'Die Fahrt wird als abgeschlossen markiert.'
                : 'Die Fahrt und alle Buchungen werden gelöscht.'}
            </p>
            <Button
              className="w-full h-12 rounded-xl"
              style={confirmType === 'cancel'
                ? { background: '#dc2626', color: '#fff' }
                : { background: 'var(--app-text)', color: 'var(--app-bg)' }
              }
              onClick={() => {
                if (confirmType === 'end') {
                  setConfirmType(null);
                  startUndoCountdown();
                } else {
                  executeCancelRide();
                }
              }}
            >
              {confirmType === 'end' ? 'Ja, beenden' : 'Ja, absagen'}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setConfirmType(null)}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}

      {/* UNDO TOAST */}
      {undoVisible && (
        <div className="fixed bottom-8 left-4 right-4 rounded-2xl p-4 z-50 shadow-2xl animate-in slide-in-from-bottom-2 duration-200 ease-out" style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)' }}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm font-bold" style={{ color: 'var(--app-text)' }}>Fahrt wird beendet...</p>
              <p className="text-xs" style={{ color: 'var(--app-text3)' }}>Rückgängig in {undoCountdown}s</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 gap-1"
              style={{ borderColor: 'var(--app-border)', color: 'var(--app-text2)' }}
              onClick={handleUndo}
            >
              <RotateCcw size={14} /> Rückgängig
            </Button>
          </div>
          <div className="h-1 rounded-full overflow-hidden" style={{ background: 'var(--app-surface1)' }}>
            <div
              className="h-full rounded-full"
              style={{
                width: `${(undoCountdown / 5) * 100}%`,
                background: 'var(--app-rose)',
                transition: 'width 1s linear',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
