'use client';

import { useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';

/* Die eigentliche Umschalt-Logik (data-theme-Attribut + localStorage)
   existierte schon vorher fuer das Flash-of-wrong-theme-Vermeiden beim
   Start (siehe layout.tsx Inline-Script) und wird bereits ueberall
   reaktiv verarbeitet - BottomNav.tsx/StatusBarManager.tsx beobachten
   das Attribut per MutationObserver und ziehen Status-Bar sowie die
   native Bottom-Bar automatisch nach. Hier fehlte bisher nur die
   Bedienoberflaeche, die das Attribut tatsaechlich setzt. */
type ThemeChoice = 'system' | 'light' | 'dark';
const STORAGE_KEY = 'r2s-theme';

const OPTIONS: { id: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { id: 'system', label: 'System', Icon: Monitor },
  { id: 'light', label: 'Hell', Icon: Sun },
  { id: 'dark', label: 'Dunkel', Icon: Moon },
];

export default function ThemeSettings() {
  const [choice, setChoice] = useState<ThemeChoice>('system');

  useEffect(() => {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') setChoice(attr);
  }, []);

  const apply = (next: ThemeChoice) => {
    setChoice(next);
    const root = document.documentElement;
    if (next === 'system') {
      localStorage.removeItem(STORAGE_KEY);
      root.removeAttribute('data-theme');
    } else {
      localStorage.setItem(STORAGE_KEY, next);
      root.setAttribute('data-theme', next);
    }
  };

  return (
    <div className="flex gap-2">
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = choice === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => apply(id)}
            aria-pressed={active}
            className="flex-1 flex flex-col items-center gap-1.5 py-2.5 rounded-xl active:scale-[0.96]"
            style={{
              touchAction: 'manipulation',
              WebkitTapHighlightColor: 'transparent',
              background: active ? 'var(--app-gold-dim)' : 'var(--app-card)',
              border: `1px solid ${active ? 'var(--app-gold)' : 'var(--app-border)'}`,
              transition: 'background-color 150ms ease-out, border-color 150ms ease-out, transform 150ms ease-out',
            }}
          >
            <Icon size={18} style={{ color: active ? 'var(--app-gold)' : 'var(--app-text2)' }} />
            <span className="text-[11px] font-semibold" style={{ color: active ? 'var(--app-gold)' : 'var(--app-text2)' }}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
