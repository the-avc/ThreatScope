import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Theme } from '../lib/theme';

const THEME_KEY = 'threatscope:theme';

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Storage can be blocked; fall back to the system preference.
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Dark / light theme: starts from the saved choice or the system setting, then remembers. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Not critical.
    }
  }, [theme]);

  return [theme, setTheme] as const;
}

/** An on/off preference remembered in this browser (e.g. the bloom glow). */
export function useStoredFlag(key: string, defaultValue: boolean) {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'true' || saved === 'false') return saved === 'true';
    } catch {
      // Storage can be blocked; use the default.
    }
    return defaultValue;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Not critical.
    }
  }, [key, value]);

  return [value, setValue] as const;
}

/** A number preference remembered in this browser (e.g. the animation speed). */
export function useStoredNumber(key: string, defaultValue: number, min: number, max: number) {
  const [value, setValue] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(key));
      if (localStorage.getItem(key) !== null && saved >= min && saved <= max) return saved;
    } catch {
      // Storage can be blocked; use the default.
    }
    return defaultValue;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Not critical.
    }
  }, [key, value]);

  return [value, setValue] as const;
}

const motionQuery = '(prefers-reduced-motion: reduce)';

/** True when the user asked the OS for reduced motion. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(motionQuery);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(motionQuery).matches,
  );
}
