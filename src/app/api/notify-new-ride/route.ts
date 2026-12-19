import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendPushToGender, sendPushToUser } from "@/lib/webpush";
import { currentPrayerDay } from "@/lib/date";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRAYER_LABEL: Record<string, string> = {
  fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha", jummah: "Jumu'ah",
};

export async function POST(req: Request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
    if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    const { prayer_id, driver_name, seats, driver_gender } = await req.json().catch(() => ({}));
    const gender = driver_gender || "male";
    const prayerLabel = PRAYER_LABEL[prayer_id] || prayer_id || "Gebet";
    const name = (driver_name || "Ein Fahrer").trim();
    const seatText = seats && seats > 1 ? `${seats} freie Plätze` : "1 freier Platz";

    const logs: string[] = [];

    // Der Fahrer selbst braucht kein "fahr mit" für die eigene Fahrt.
    // Den Hauptadmin schliesst sendPushToGender jetzt selbst mit ein,
    // unabhaengig von Geschlecht und Teiladmin-Flags - vorher stand der
    // Lookup dafuer hier einzeln, siehe src/lib/webpush.ts.
    const sentToGroup = await sendPushToGender(
      gender,
      {
        title: `🚗 ${name} fährt zum ${prayerLabel}`,
        body: `${seatText} — jetzt mitfahren!`,
        url: `/passenger/list?prayer=${prayer_id}`,
      },
      [],
      logs,
      [userData.user.id]
    );

    // Notify waiting passengers personally - currentPrayerDay() statt des
    // reinen Kalendertags, sonst wuerden nach Mitternacht angelegte
    // Warteliste-Eintraege fuer ein nach Ischaa angebotenes Fajr nicht mehr
    // gefunden (sie tragen noch das Datum des Vortags). Siehe dort.
    const todayStr = currentPrayerDay();
    const { data: waitingReqs } = await supabase.from('ride_requests')
      .select('user_id').eq('prayer_id', prayer_id).eq('request_date', todayStr).eq('status', 'waiting');
    let sentToWaiting = 0;
    if (waitingReqs && waitingReqs.length > 0) {
      for (const waitingReq of waitingReqs) {
        if (waitingReq.user_id === userData.user.id) continue;
        sentToWaiting += await sendPushToUser(waitingReq.user_id, {
          title: `🚗 Alhamdulillah! Fahrt zum ${prayerLabel}!`,
          body: `${name} fährt — jetzt Platz sichern!`,
          url: `/passenger/list?prayer=${prayer_id}`,
        }, logs);
      }
    }

    // Zahlen zurückgeben, damit der Aufrufer merkt wenn niemand erreicht wurde
    return NextResponse.json({
      success: true,
      sent: sentToGroup + sentToWaiting,
      sentToGroup,
      sentToWaiting,
      logs,
    });
  } catch (e: any) {
    console.error("notify-new-ride:", e?.message);
    return NextResponse.json({ error: e?.message || "server_error" }, { status: 500 });
  }
}
