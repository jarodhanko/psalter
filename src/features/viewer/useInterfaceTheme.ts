import { createContext, useEffect, useLayoutEffect, useState } from 'react';

type InterfaceTheme = 'classic' | 'hymnal';
const key = 'psalter.interface-theme.v1';

function readTheme(): InterfaceTheme {
  try {
    const stored = localStorage.getItem(key);
    return stored === 'classic' ? 'classic' : 'hymnal';
  } catch { return 'hymnal'; }
}

export function useInterfaceTheme() {
  const [theme, setTheme] = useState(readTheme);
  const [storageNotice, setStorageNotice] = useState('');

  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent('psalter-shell-theme', { detail: theme }));
  }, [theme]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) {
        setTheme(readTheme());
        setStorageNotice('');
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function chooseTheme(next: InterfaceTheme) {
    setTheme(next);
    try {
      localStorage.setItem(key, next);
      setStorageNotice('');
    } catch {
      setStorageNotice('Theme applied for this visit. This browser could not save it.');
    }
  }
  return { theme, chooseTheme, storageNotice };
}

export const PrintedHymnalContext = createContext(false);
