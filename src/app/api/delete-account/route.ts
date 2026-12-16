import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* Loescht das eigene Konto vollstaendig (Apple-Pflicht, Guideline 5.1.1(v)):
   erst alle eigenen Zeilen in den Tabellen, die per user_id/driver_id/
   passenger_id auf das Konto verweisen (kein FK mit ON DELETE CASCADE
   hinterlegt, siehe DB-Check - deshalb manuell, nicht automatisch ueber
   auth.admin.deleteUser), dann die Profilzeile, zuletzt das eigentliche
   Auth-Konto. Die aufrufende Person kann ausschliesslich ihr EIGENES
   Konto loeschen - die Nutzer-ID kommt nie aus dem Request-Body, sondern
   immer aus dem verifizierten Token. */
export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const userId = userData.user.id;

  try {
    await Promise.all([
      supabase.from('bookings').delete().eq('passenger_id', userId),
      supabase.from('driver_maybe').delete().eq('driver_id', userId),
      supabase.from('event_visits').delete().eq('user_id', userId),
      supabase.from('mosque_visits').delete().eq('user_id', userId),
      supabase.from('native_push_tokens').delete().eq('user_id', userId),
      supabase.from('prayer_commitments').delete().eq('user_id', userId),
      supabase.from('push_subscriptions').delete().eq('user_id', userId),
      supabase.from('ride_requests').delete().eq('user_id', userId),
      supabase.from('rides').delete().eq('driver_id', userId),
      supabase.from('zikr_logs').delete().eq('user_id', userId),
    ]);

    const { error: profileError } = await supabase.from('profiles').delete().eq('id', userId);
    if (profileError) return NextResponse.json({ error: profileError.message }, { status: 500 });

    const { error: authDeleteError } = await supabase.auth.admin.deleteUser(userId);
    if (authDeleteError) return NextResponse.json({ error: authDeleteError.message }, { status: 500 });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Unbekannter Fehler' }, { status: 500 });
  }
}
