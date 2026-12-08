import { useSyncExternalStore } from 'react';

export type View = 'globe' | 'table';

/** Which page is shown, from the URL hash (`#/table`), so views can be linked and use Back. */
export function useView(): View {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange);
      return () => window.removeEventListener('hashchange', onChange);
    },
    () => (window.location.hash === '#/table' ? 'table' : 'globe'),
  );
}

export function goTo(view: View) {
  window.location.hash = view === 'table' ? '#/table' : '#/';
}
