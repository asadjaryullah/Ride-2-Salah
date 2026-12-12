/* Platzhalter-Balken fuer Ladezustaende, die die spaetere Seitenform schon
   andeuten (statt eines zentrierten Spinners, der nichts ueber den
   kommenden Inhalt verraet). Pulsiert sanft ueber die Oberflaechenfarbe. */
export function Skeleton({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`animate-pulse rounded-2xl ${className}`}
      style={{ background: 'var(--app-surface2)', ...style }}
    />
  );
}
