'use client';

import { useEffect, useState } from 'react';
import { Button } from "@/components/ui/button";
import { MapPin, Check, XCircle, AlertTriangle } from "lucide-react";
import { Capacitor } from '@capacitor/core';
import { AppSettings } from '@/lib/app-settings';
import { MosqueGeofence } from '@/lib/mosque-geofence';

/* Nur auf iOS: die native Regionsueberwachung (MosqueGeofencePlugin.swift)
   hat kein Android-Gegenstueck. Ergaenzt MosqueDetector.tsx (laeuft nur
   waehrend die App offen ist) um echte Hintergrund-Erkennung - weckt die
   App per iOS-Geofencing auch dann, wenn sie komplett beendet wurde. */
export default function MosqueGeofenceSettings() {
  const [status, setStatus] = useState<{ enabled: boolean; authorization: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'ios') return;
    MosqueGeofence.status().then(setStatus).catch(() => setStatus(null));
  }, []);

  if (Capacitor.getPlatform() !== 'ios') return null;
  if (!status) return null;

  const handleEnable = async () => {
    setBusy(true);
    try {
      await MosqueGeofence.enable();
      setStatus(await MosqueGeofence.status());
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    try {
      await MosqueGeofence.disable();
      setStatus(await MosqueGeofence.status());
    } finally {
      setBusy(false);
    }
  };

  if (status.enabled && status.authorization === 'authorizedAlways') {
    return (
      <div className="flex flex-col gap-2 w-full">
        <div className="flex items-center gap-2 text-green-700 bg-green-50 p-3 rounded-lg border border-green-200 w-full">
          <Check size={18} />
          <span className="text-sm font-medium">Hintergrund-Erkennung aktiv</span>
        </div>
        <Button variant="outline" onClick={handleDisable} disabled={busy} className="w-full justify-start gap-2">
          Deaktivieren
        </Button>
      </div>
    );
  }

  if (status.authorization === 'denied') {
    return (
      <div className="flex flex-col gap-2 text-red-600 bg-red-50 p-3 rounded-lg border border-red-200 w-full">
        <div className="flex items-center gap-2 font-bold text-sm">
          <XCircle size={18} />
          <span>Zugriff blockiert</span>
        </div>
        <p className="text-xs text-red-800">
          Standortzugriff wurde verweigert. Erlaube ihn in den Einstellungen, um die Hintergrund-Erkennung zu nutzen.
        </p>
        <Button variant="outline" onClick={() => AppSettings.open()} className="w-full justify-start gap-2 border-red-300 text-red-700">
          <MapPin size={18} /> Einstellungen öffnen
        </Button>
      </div>
    );
  }

  if (status.enabled && status.authorization !== 'authorizedAlways') {
    return (
      <div className="flex flex-col gap-2 text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200 w-full">
        <div className="flex items-center gap-2 font-bold text-sm">
          <AlertTriangle size={18} />
          <span>Noch nicht vollständig aktiv</span>
        </div>
        <p className="text-xs text-amber-800">
          Dafür muss der Standortzugriff auf „Immer erlauben" stehen - geh in die Einstellungen und wähle das aus.
        </p>
        <Button variant="outline" onClick={() => AppSettings.open()} className="w-full justify-start gap-2 border-amber-300 text-amber-800">
          <MapPin size={18} /> Einstellungen öffnen
        </Button>
      </div>
    );
  }

  return (
    <Button variant="outline" onClick={handleEnable} disabled={busy} className="w-full justify-start gap-2 border-slate-300 text-slate-700">
      <MapPin size={18} /> Hintergrund-Erkennung aktivieren
    </Button>
  );
}
