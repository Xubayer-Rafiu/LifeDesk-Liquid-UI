import { createRoot } from 'react-dom/client';
import { initServiceWorker } from './hooks/usePWAUpdate';
import { applyDeepElectricTheme, getStoredCustomPalettes, getStoredThemeMode } from './lib/themes';
import App from './App.tsx';
import './index.css';

// Apply saved Light, Dark, or System mode and custom palette immediately before first paint
applyDeepElectricTheme(getStoredThemeMode(), 1, getStoredCustomPalettes());

// Initialize prompt-based service worker so updates never interrupt active timers
initServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
