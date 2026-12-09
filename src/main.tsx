import { StrictMode, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Guide from './Guide'
import { ErrorBoundary } from './components/ErrorBoundary'
import './styles/app.css'

const getInitialDarkMode = () => {
  if (typeof window === 'undefined') return false;
  const stored = localStorage.getItem('legalmerge_darkmode');
  if (stored !== null) return stored === 'true';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

function Root() {
  const [page, setPage] = useState<'home' | 'guide'>('home')
  const [darkMode, setDarkMode] = useState(getInitialDarkMode)

  useEffect(() => {
    localStorage.setItem('legalmerge_darkmode', String(darkMode));
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
  }, [darkMode]);

  const navigate = (p: 'home' | 'guide') => {
    setPage(p)
    window.scrollTo(0, 0)
  }

  if (page === 'guide') return <Guide onNavigate={navigate} darkMode={darkMode} onToggleDarkMode={() => setDarkMode(!darkMode)} />
  return <App onNavigate={navigate} darkMode={darkMode} onToggleDarkMode={() => setDarkMode(!darkMode)} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
)
