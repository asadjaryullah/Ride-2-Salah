import { registerPlugin } from '@capacitor/core';

/* iOS: AppleSignInPlugin.swift. Natives "Sign in with Apple" statt eines
   generischen Web-OAuth-Flows - Apple verlangt fuer App-Store-Richtlinie
   4.8 ("wer Google-Login anbietet, muss auch Sign in with Apple
   anbieten, mit gleichwertigem Datenschutz") ausdruecklich diese native
   Erfahrung. identityToken + nonce gehen direkt an
   supabase.auth.signInWithIdToken - Supabase prueft den Token selbst bei
   Apple, kein eigener Server-Code noetig. */
interface AppleSignInPlugin {
  signIn(): Promise<{
    identityToken: string;
    nonce: string;
    email: string;
    fullName: string;
    userIdentifier: string;
  }>;
}

export const AppleSignIn = registerPlugin<AppleSignInPlugin>('AppleSignIn');
