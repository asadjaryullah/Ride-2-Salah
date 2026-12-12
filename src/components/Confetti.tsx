'use client';

/* Leichtgewichtiger Konfetti-Burst ohne zusaetzliche Abhaengigkeit (reines
   CSS/DOM, kein Canvas) - passt zum Rest der App (z.B. der Sawab-Moment in
   select-prayer/page.tsx), die schon eigene kleine CSS-Animationen statt
   einer Bibliothek nutzt. fireConfetti() ist bewusst eine imperative
   Funktion statt einer Komponente mit State: Ein einmaliger Effekt, der
   sich selbst wieder abbaut, braucht keinen React-Lifecycle.

   Faellt ueber den GANZEN Bildschirm (ueber die volle Fensterbreite
   verteilte Startpunkte knapp oberhalb des sichtbaren Bereichs, bis knapp
   unterhalb davon) statt nur an einer Stelle zu platzen - sonst wirkt es
   wie ein kleiner Spot statt wie ein echter Moment fuer die ganze Seite.

   Farbe richtet sich nach dem Anlass (z.B. Gold fuers Fahrtangebot, Emerald
   fuer Ankunft), damit der Moment farblich zum jeweiligen Kontext passt
   statt immer gleich bunt zu sein. */

const PARTICLE_COUNT = 70;

export function fireConfetti(colorVar: string = '--app-gold') {
  if (typeof window === 'undefined') return;

  const container = document.createElement('div');
  container.style.cssText = `
    position: fixed; inset: 0; z-index: 9999; pointer-events: none;
    overflow: hidden;
  `;
  document.body.appendChild(container);

  const color = getComputedStyle(document.documentElement).getPropertyValue(colorVar).trim() || '#C9A23C';
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = document.createElement('span');
    // Startpunkt ueber die ganze Fensterbreite verteilt, knapp oberhalb des
    // sichtbaren Bereichs - faellt bis knapp unterhalb raus, mit leichtem
    // seitlichem Drift statt rein senkrecht, fuer eine natuerliche Streuung.
    const startX = Math.random() * vw;
    const drift = (Math.random() - 0.5) * 120;
    const fall = vh * (0.55 + Math.random() * 0.55) + 60;
    const rotation = Math.random() * 720 - 360;
    const size = 5 + Math.random() * 6;
    const delay = Math.random() * 350;
    const duration = 1500 + Math.random() * 900;
    const isCircle = Math.random() > 0.5;
    const hueShift = Math.random() > 0.6 ? 'opacity: 0.7;' : '';

    p.style.cssText = `
      position: absolute; left: ${startX}px; top: -24px;
      width: ${size}px; height: ${size * (isCircle ? 1 : 1.8)}px;
      background: ${color}; ${hueShift}
      border-radius: ${isCircle ? '50%' : '2px'};
      animation: confetti-fall ${duration}ms cubic-bezier(0.22, 0.61, 0.36, 1) ${delay}ms forwards;
      --tx: ${drift}px; --rise: -10px; --fall: ${fall}px; --rot: ${rotation}deg;
    `;
    container.appendChild(p);
  }

  setTimeout(() => container.remove(), 2900);
}
