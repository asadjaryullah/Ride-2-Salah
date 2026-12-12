'use client';

/* Leichtgewichtiger Konfetti-Burst ohne zusaetzliche Abhaengigkeit (reines
   CSS/DOM, kein Canvas) - passt zum Rest der App (z.B. der Sawab-Moment in
   select-prayer/page.tsx), die schon eigene kleine CSS-Animationen statt
   einer Bibliothek nutzt. fireConfetti() ist bewusst eine imperative
   Funktion statt einer Komponente mit State: Ein einmaliger Effekt, der
   sich selbst wieder abbaut, braucht keinen React-Lifecycle.

   Farbe richtet sich nach dem Anlass (z.B. Gold fuers Fahrtangebot, Emerald
   fuer Ankunft), damit der Moment farblich zum jeweiligen Kontext passt
   statt immer gleich bunt zu sein. */

const PARTICLE_COUNT = 28;

export function fireConfetti(colorVar: string = '--app-gold') {
  if (typeof window === 'undefined') return;

  const container = document.createElement('div');
  container.style.cssText = `
    position: fixed; inset: 0; z-index: 9999; pointer-events: none;
    overflow: hidden;
  `;
  document.body.appendChild(container);

  const color = getComputedStyle(document.documentElement).getPropertyValue(colorVar).trim() || '#C9A23C';

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = document.createElement('span');
    // Faecher nach links/rechts, vorher nach oben, dann unter Schwerkraft
    // wieder herunter - tx/ty direkt in px vorgerechnet, weil CSS-Keyframes
    // keine Trigonometrie koennen.
    const angleRad = ((Math.random() - 0.5) * 140 * Math.PI) / 180;
    const distance = 60 + Math.random() * 140;
    const tx = Math.sin(angleRad) * distance;
    const rise = -(40 + Math.random() * 60);
    const fall = 140 + Math.random() * 120;
    const rotation = Math.random() * 720 - 360;
    const size = 5 + Math.random() * 5;
    const delay = Math.random() * 120;
    const duration = 900 + Math.random() * 500;
    const isCircle = Math.random() > 0.5;
    const hueShift = Math.random() > 0.6 ? 'opacity: 0.7;' : '';

    p.style.cssText = `
      position: absolute; left: 50%; top: 18%;
      width: ${size}px; height: ${size * (isCircle ? 1 : 1.8)}px;
      background: ${color}; ${hueShift}
      border-radius: ${isCircle ? '50%' : '2px'};
      animation: confetti-fall ${duration}ms cubic-bezier(0.17, 0.84, 0.44, 1) ${delay}ms forwards;
      --tx: ${tx}px; --rise: ${rise}px; --fall: ${fall}px; --rot: ${rotation}deg;
    `;
    container.appendChild(p);
  }

  setTimeout(() => container.remove(), 1700);
}
