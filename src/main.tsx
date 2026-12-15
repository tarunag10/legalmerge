import { StrictMode, useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Guide from './Guide';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  LEGACY_THEME_KEY,
  THEME_STORAGE_KEY,
  nextThemePreference,
  readStoredTheme,
  resolveTheme,
  type ThemePreference,
} from './lib/theme';
import './styles/app.css';

function getStoredTheme(): ThemePreference {
  try {
    return readStoredTheme(window.localStorage);
  } catch {
    return 'system';
  }
}

function getSystemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function Root() {
  const [page, setPage] = useState<'home' | 'guide'>('home');
  const [theme, setTheme] = useState<ThemePreference>(getStoredTheme);
  const [systemDark, setSystemDark] = useState(getSystemDark);
  const resolvedTheme = resolveTheme(theme, systemDark);
  const previousPage = useRef<'home' | 'guide' | null>(null);

  // Follow the operating system setting while the preference is "system".
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const dark = resolvedTheme === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      localStorage.removeItem(LEGACY_THEME_KEY);
    } catch {
      // The theme still applies for this tab.
    }
  }, [theme, resolvedTheme]);

  // After a page switch, start keyboard and screen-reader focus at the main content.
  // The first render leaves focus alone, so a new page load starts at the skip link.
  useEffect(() => {
    if (previousPage.current === page) return;
    const firstRender = previousPage.current === null;
    previousPage.current = page;
    if (!firstRender) {
      document.getElementById('main-content')?.focus({ preventScroll: true });
    }
  }, [page]);

  const navigate = (p: 'home' | 'guide') => {
    setPage(p);
    window.scrollTo(0, 0);
  };

  const cycleTheme = () => setTheme((current) => nextThemePreference(current));

  if (page === 'guide')
    return (
      <Guide
        onNavigate={navigate}
        theme={theme}
        resolvedTheme={resolvedTheme}
        onCycleTheme={cycleTheme}
      />
    );
  return (
    <App
      onNavigate={navigate}
      theme={theme}
      resolvedTheme={resolvedTheme}
      onCycleTheme={cycleTheme}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
