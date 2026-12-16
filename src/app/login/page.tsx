'use client';

import { useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { supabase } from '@/lib/supabase';
import { Loader2, Mail, User, Phone, BadgeInfo } from "lucide-react";
import { toast } from "sonner";
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { AppleSignIn } from '@/lib/apple-signin';

export default function LoginPage() {
  const router = useTransitionRouter();

  const [step, setStep] = useState<'input' | 'verify'>('input');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [memberId, setMemberId] = useState('');
  const [gender, setGender] = useState('male');
  const [otp, setOtp] = useState('');
  // Leiser Zusatzweg neben Google/Apple/Code-per-Email: echtes Passwort-
  // Login, hauptsaechlich fuer den Apple-Pruefaccount gedacht (Richtlinie
  // 2.1(a) verlangt ausdruecklich Benutzername+Passwort, kein Video reicht
  // als Nachweis) - bewusst als kleiner Link statt grossem Button, damit
  // normale Nutzer weiter den Code-per-Email-Weg sehen.
  const [showPasswordLogin, setShowPasswordLogin] = useState(false);
  const [pwEmail, setPwEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  // Erzwingt einen DOM-Remount des Eingabefelds bei jedem falschen Code,
  // damit die Shake-Animation auch bei wiederholt falschem Code erneut
  // abspielt statt beim zweiten Fehlversuch stumm zu bleiben.
  const [shakeKey, setShakeKey] = useState(0);

  const handleGoogleLogin = async () => {
    /* In der nativen App muss der Rücksprung auf das eigene URL-Schema
       (app.ride2salah.mobile://...) zeigen, nicht auf die normale
       Web-Adresse - sonst landet man nach Google nur im System-Browser,
       ohne dass die App davon erfährt (siehe DeepLinkHandler.tsx). Den
       Login-Bildschirm selbst öffnen wir über Capacitors In-App-Browser
       (skipBrowserRedirect), damit es sich wie Teil der App anfühlt statt
       wie ein Appwechsel. */
    if (Capacitor.isNativePlatform()) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: 'app.ride2salah.mobile://auth/callback',
          queryParams: { access_type: 'offline', prompt: 'consent' },
          skipBrowserRedirect: true,
        },
      });
      if (error) { toast.error("Google Login fehlgeschlagen: " + error.message); return; }
      if (data?.url) await Browser.open({ url: data.url });
      return;
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    });
    if (error) toast.error("Google Login fehlgeschlagen: " + error.message);
  };

  /* Natives "Sign in with Apple" (AppleSignInPlugin.swift) statt eines
     Browser-Umwegs wie bei Google - laeuft komplett innerhalb der App,
     kein Redirect/Callback noetig. App-Store-Pflicht (Richtlinie 4.8):
     wer einen Drittanbieter-Login (Google) anbietet, muss auch Sign in
     with Apple mit gleichwertigem Datenschutz anbieten. */
  const handleAppleLogin = async () => {
    try {
      const { identityToken, nonce } = await AppleSignIn.signIn();
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: identityToken,
        nonce,
      });
      if (error) throw error;
      router.push('/');
    } catch (err: any) {
      if (err?.message === 'cancelled') return; // Nutzer hat selbst abgebrochen
      toast.error("Apple Login fehlgeschlagen: " + (err?.message || 'Unbekannter Fehler'));
    }
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !fullName || !phone || !memberId) {
      setError("Bitte fülle alle Pflichtfelder (*) aus.");
      return;
    }
    setLoading(true); setError(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { data: { full_name: fullName, phone, gender, member_id: memberId } },
      });
      if (error) throw error;
      setStep('verify');
    } catch (err: any) {
      setError(err.message || "Fehler beim Senden.");
    } finally { setLoading(false); }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email, token: otp, type: 'email' });
      if (error) throw error;
      router.push('/');
    } catch (err: any) {
      setError("Der Code ist falsch oder abgelaufen.");
      setShakeKey(k => k + 1);
    } finally { setLoading(false); }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwLoading(true); setPwError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: pwEmail, password });
      if (error) throw error;
      router.push('/');
    } catch (err: any) {
      setPwError("Email oder Passwort ist falsch.");
    } finally { setPwLoading(false); }
  };

  const inputBase: React.CSSProperties = {
    width: '100%',
    background: 'var(--app-surface1)',
    border: '1px solid var(--app-border)',
    borderRadius: 12,
    padding: '13px 14px 13px 42px',
    color: 'var(--app-text)',
    fontSize: 15,
    fontFamily: 'inherit',
    outline: 'none',
    transition: 'border-color 0.2s, box-shadow 0.2s',
  };
  const onFocusGold = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = 'var(--app-gold)';
    e.target.style.boxShadow = '0 0 0 3px var(--app-gold-dim)';
  };
  const onBlurReset = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = 'var(--app-border)';
    e.target.style.boxShadow = 'none';
  };
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: 11, fontWeight: 700,
    color: 'var(--app-text2)', textTransform: 'uppercase',
    letterSpacing: '0.1em', marginBottom: 6,
  };
  const iconStyle: React.CSSProperties = {
    position: 'absolute', left: 14, top: '50%',
    transform: 'translateY(-50%)', color: 'var(--app-text3)',
    display: 'flex', pointerEvents: 'none',
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 relative overflow-hidden"
      style={{ background: 'var(--app-bg)' }}>

      {/* Back */}
      <div className="absolute top-6 left-6 z-20">
        <button onClick={() => step === 'verify' ? setStep('input') : router.push('/')}
          className="flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-xl hover:opacity-80 transition-opacity"
          style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', color: 'var(--app-text2)' }}>
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>
          Zurück
        </button>
      </div>

      {/* Card */}
      <div className="w-full max-w-sm relative z-10">
        <div className="rounded-3xl overflow-hidden"
          style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}>
          {/* Gold strip */}
          <div className="h-[3px]" style={{ background: 'linear-gradient(90deg, var(--app-gold), color-mix(in srgb, var(--app-gold) 40%, transparent))' }} />

          <div className="p-6">
            <div className="mb-6">
              <h1 className="text-2xl font-extrabold" style={{ color: 'var(--app-text)', letterSpacing: '-0.02em' }}>
                {step === 'input' ? 'Willkommen zurück' : 'Code eingeben'}
              </h1>
              <p className="text-sm mt-1.5" style={{ color: 'var(--app-text2)' }}>
                {step === 'input' ? 'Gib deine Daten ein, um loszufahren.' : `Code wurde an ${email} gesendet.`}
              </p>
            </div>

            {step === 'input' && (
              <>
                {/* Nur auf iOS: der native Plugin-Aufruf schlaegt auf
                    Android/Web ohnehin fehl, Apple's eigener Button-Stil
                    (schwarz, abgerundet) steht bewusst ueber Google, wie
                    von Apples Gestaltungsrichtlinien fuer Sign in with
                    Apple nahegelegt. */}
                {Capacitor.getPlatform() === 'ios' && (
                  <button onClick={handleAppleLogin}
                    className="w-full flex items-center justify-center gap-2.5 text-sm font-semibold rounded-2xl py-3.5 mb-3 hover:opacity-80 transition-opacity"
                    style={{ background: '#000', color: '#fff' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M16.365 1.43c0 1.14-.47 2.1-1.26 2.85-.86.81-1.87 1.26-2.86 1.19-.14-1.1.44-2.26 1.17-2.98.78-.78 1.95-1.36 2.95-1.36zm3.67 15.21c-.29.68-.63 1.3-1.03 1.89-.56.82-1.02 1.39-1.37 1.71-.54.52-1.12.79-1.74.8-.45 0-.99-.13-1.62-.4-.63-.26-1.21-.39-1.73-.39-.55 0-1.15.13-1.79.39-.65.27-1.17.41-1.56.42-.59.02-1.19-.26-1.78-.84-.37-.35-.86-.94-1.46-1.79-.65-.9-1.18-1.95-1.6-3.15-.45-1.3-.68-2.57-.68-3.8 0-1.4.3-2.62.9-3.65.48-.82 1.11-1.47 1.91-1.95.8-.48 1.66-.72 2.59-.74.47 0 1.08.15 1.84.43.76.29 1.25.43 1.46.43.16 0 .7-.17 1.6-.5.85-.31 1.57-.44 2.17-.39 1.6.13 2.81.76 3.61 1.9-1.44.87-2.15 2.08-2.14 3.65.01 1.22.46 2.23 1.34 3.03.4.37.84.66 1.33.87-.11.3-.22.59-.34.87z"/>
                    </svg>
                    Weiter mit Apple
                  </button>
                )}

                <button onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-2.5 text-sm font-semibold rounded-2xl py-3.5 mb-5 hover:opacity-80 transition-opacity"
                  style={{ background: 'var(--app-surface1)', border: '1px solid var(--app-border)', color: 'var(--app-text)' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93z"/>
                    <path fill="#EA4335" d="M12 4.61c1.61 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.7 0 3.99 2.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Weiter mit Google
                </button>

                <div className="flex items-center gap-3 mb-5">
                  <div className="flex-1 h-px" style={{ background: 'var(--app-border)' }} />
                  <span className="text-[11px] font-semibold" style={{ color: 'var(--app-text3)' }}>ODER</span>
                  <div className="flex-1 h-px" style={{ background: 'var(--app-border)' }} />
                </div>

                <form onSubmit={handleSendCode} className="space-y-3">
                  <div>
                    <label style={labelStyle}>Geschlecht *</label>
                    <div className="grid grid-cols-2 gap-2">
                      {([['male', '🧔🏻‍♂️ Bruder'], ['female', '🧕🏻 Schwester']] as [string,string][]).map(([v, lbl]) => (
                        <button type="button" key={v} onClick={() => setGender(v)}
                          className="py-3 px-2 rounded-xl font-bold text-sm transition"
                          style={{
                            background: gender === v ? (v === 'female' ? 'rgba(240,98,146,0.15)' : 'var(--app-gold-dim)') : 'var(--app-surface1)',
                            border: `1px solid ${gender === v ? (v === 'female' ? 'var(--app-rose)' : 'var(--app-gold)') : 'var(--app-border)'}`,
                            color: gender === v ? (v === 'female' ? 'var(--app-rose)' : 'var(--app-gold)') : 'var(--app-text2)',
                          }}>{lbl}</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>ID-Nummer *</label>
                    <div className="relative">
                      <span style={iconStyle}><BadgeInfo size={16} /></span>
                      <input style={inputBase} placeholder="z.B. 12345" value={memberId} onChange={e => setMemberId(e.target.value)} onFocus={onFocusGold} onBlur={onBlurReset} />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Name *</label>
                    <div className="relative">
                      <span style={iconStyle}><User size={16} /></span>
                      <input style={inputBase} placeholder="Max Mustermann" value={fullName} onChange={e => setFullName(e.target.value)} onFocus={onFocusGold} onBlur={onBlurReset} />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Handy *</label>
                    <div className="relative">
                      <span style={iconStyle}><Phone size={16} /></span>
                      <input type="tel" style={inputBase} placeholder="0176..." value={phone} onChange={e => setPhone(e.target.value)} onFocus={onFocusGold} onBlur={onBlurReset} />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Email *</label>
                    <div className="relative">
                      <span style={iconStyle}><Mail size={16} /></span>
                      <input type="email" style={inputBase} placeholder="name@beispiel.de" value={email} onChange={e => setEmail(e.target.value)} onFocus={onFocusGold} onBlur={onBlurReset} />
                    </div>
                  </div>
                  {error && <div className="p-3 rounded-xl text-sm" style={{ background: 'rgba(240,98,146,0.12)', border: '1px solid rgba(240,98,146,0.3)', color: 'var(--app-rose)' }}>{error}</div>}
                  <button type="submit" disabled={loading} className="btn-gold w-full mt-2" style={{ opacity: loading ? 0.7 : 1 }}>
                    {loading ? <Loader2 size={18} className="animate-spin" /> : 'Code anfordern ✨'}
                  </button>
                </form>

                {!showPasswordLogin ? (
                  <button type="button" onClick={() => setShowPasswordLogin(true)}
                    className="w-full text-center text-xs mt-4 hover:opacity-70 transition-opacity"
                    style={{ background: 'none', border: 'none', color: 'var(--app-text3)', cursor: 'pointer' }}>
                    Mit Email &amp; Passwort anmelden
                  </button>
                ) : (
                  <form onSubmit={handlePasswordLogin} className="space-y-3 mt-4 pt-4" style={{ borderTop: '1px solid var(--app-border)' }}>
                    <div>
                      <label style={labelStyle}>Email</label>
                      <div className="relative">
                        <span style={iconStyle}><Mail size={16} /></span>
                        <input type="email" style={inputBase} placeholder="name@beispiel.de" value={pwEmail} onChange={e => setPwEmail(e.target.value)} onFocus={onFocusGold} onBlur={onBlurReset} />
                      </div>
                    </div>
                    <div>
                      <label style={labelStyle}>Passwort</label>
                      <input type="password" style={{ ...inputBase, padding: '13px 14px' }} placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} onFocus={onFocusGold} onBlur={onBlurReset} />
                    </div>
                    {pwError && <div className="p-3 rounded-xl text-sm" style={{ background: 'rgba(240,98,146,0.12)', border: '1px solid rgba(240,98,146,0.3)', color: 'var(--app-rose)' }}>{pwError}</div>}
                    <button type="submit" disabled={pwLoading} className="btn-emerald w-full" style={{ opacity: pwLoading ? 0.7 : 1 }}>
                      {pwLoading ? <Loader2 size={18} className="animate-spin" /> : 'Anmelden'}
                    </button>
                  </form>
                )}
              </>
            )}

            {step === 'verify' && (
              <form onSubmit={handleVerifyCode} className="space-y-5">
                <div key={shakeKey} className={`rounded-2xl overflow-hidden ${error ? 'animate-shake' : ''}`} style={{ border: '1px solid var(--app-gold)', boxShadow: '0 0 24px var(--app-gold-glow)' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    placeholder="— — — — — —"
                    maxLength={6}
                    value={otp}
                    onChange={e => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setOtp(digits);
                      if (digits.length === 6 && !loading) {
                        // Auto-Submit sobald der Code vollständig ist
                        const form = e.target.form;
                        setTimeout(() => form?.requestSubmit(), 100);
                      }
                    }}
                    autoFocus className="font-mono-app"
                    style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', textAlign: 'center', fontSize: 36, fontWeight: 500, color: 'var(--app-gold)', padding: '22px 16px', letterSpacing: '0.3em' }} />
                </div>
                <p className="text-[11px] text-center" style={{ color: 'var(--app-text3)' }}>Schau in dein Email-Postfach.</p>
                {error && <div className="p-3 rounded-xl text-sm" style={{ background: 'rgba(240,98,146,0.12)', border: '1px solid rgba(240,98,146,0.3)', color: 'var(--app-rose)' }}>{error}</div>}
                <button type="submit" disabled={loading} className="btn-emerald w-full" style={{ opacity: loading ? 0.7 : 1 }}>
                  {loading ? <Loader2 size={18} className="animate-spin" /> : (
                    <><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Bestätigen &amp; Einloggen</>
                  )}
                </button>
                <button type="button" onClick={() => setStep('input')} className="w-full text-xs py-2 hover:opacity-70 transition-opacity"
                  style={{ background: 'none', border: 'none', color: 'var(--app-text2)', cursor: 'pointer' }}>
                  Falsche Email? Zurück
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
