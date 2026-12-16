import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

/* Zwei Faelle, zwei verschiedene Wege, WhatsApp zu erreichen:

   1) Eine Nachricht an eine beliebige Gruppe/Person teilen (kein fester
      Empfaenger) -> natives Teilen-Menue, der Nutzer waehlt selbst
      WhatsApp (oder etwas anderes).
   2) Einen bestimmten Kontakt direkt per WhatsApp anschreiben (fester
      Empfaenger) -> WhatsApps eigenes URL-Schema (whatsapp://) statt der
      https://wa.me-Weiterleitungsseite. wa.me oeffnete bisher ueber
      Capacitors In-App-Browser (SFSafariViewController) - von dort aus
      hat die automatische App-Weiterleitung nicht zuverlaessig gegriffen,
      der Nutzer landete auf der wa.me-Seite statt direkt in der App.
      whatsapp:// ist kein http(s)-Schema, daher faengt Capacitor die
      Navigation selbst ab und reicht sie direkt an iOS/Android zur
      Weitergabe an die installierte App weiter - ganz ohne Browser
      dazwischen. Telefonnummer muss dafuer international ohne "+"/"00"
      und ohne fuehrende Null sein (alle Aufrufstellen liefern das schon so). */

export async function shareText(text: string) {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({ text });
      return;
    } catch {
      // Nutzer hat den Teilen-Dialog abgebrochen - kein Fehlerfall
      return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

export async function openWhatsAppChat(phone: string, text: string) {
  if (Capacitor.isNativePlatform()) {
    window.location.href = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(text)}`;
    return;
  }
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
}
