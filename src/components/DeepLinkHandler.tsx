'use client';

import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

/**
 * Faengt eingehende app.ride2salah.mobile://-Deep-Links ab (siehe
 * Info.plist CFBundleURLSchemes):
 *
 * - .../auth/callback: Ruecksprung aus dem Google-Login, schliesst die
 *   Anmeldung ab. Ohne das bliebe man nach Google im In-App-Browser
 *   haengen, weil die App selbst nie erfaehrt, dass die Anmeldung fertig
 *   ist. Nur fuer den Google-Login relevant - der E-Mail-Code-Login
 *   verlässt die App nie und braucht das nicht.
 * - .../fahrt: vom "Fahrt anbieten"-Knopf im Lock-Screen/Home-Screen-
 *   Widget (PrayerWidget.swift) - oeffnet einfach die /fahrt-Seite.
 * - .../ride-driver, .../ride-passenger?rideId=...: Tippen auf die
 *   Live Activity (Dynamic Island/Sperrbildschirm, RideLiveActivity.swift)
 *   waehrend einer laufenden Fahrt - oeffnet direkt das passende Dashboard.
 */
export default function DeepLinkHandler() {
  const router = useRouter();

  useEffect(() => {
    if (!CapacitorApp || typeof window === 'undefined') return;

    const listenerPromise = CapacitorApp.addListener('appUrlOpen', async ({ url }) => {
      await Browser.close().catch(() => {});

      if (url.includes('ride-driver')) {
        router.push('/driver/dashboard');
        return;
      }

      if (url.includes('ride-passenger')) {
        const rideIdMatch = url.match(/[?&]rideId=([^&]+)/);
        const rideId = rideIdMatch ? decodeURIComponent(rideIdMatch[1]) : null;
        router.push(rideId ? `/passenger/dashboard?rideId=${rideId}` : '/passenger/dashboard');
        return;
      }

      if (url.includes('fahrt')) {
        router.push('/fahrt');
        return;
      }

      if (!url.includes('auth/callback')) return;

      try {
        const codeMatch = url.match(/[?&]code=([^&]+)/);
        const code = codeMatch ? decodeURIComponent(codeMatch[1]) : null;
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        }
        router.push('/');
      } catch (err) {
        console.error('❌ Deep-Link-Login fehlgeschlagen:', err);
        router.push('/login');
      }
    });

    return () => {
      listenerPromise.then((handle) => handle.remove());
    };
  }, [router]);

  return null;
}
