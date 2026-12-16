import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { detectLocale, dictionaries, type Locale } from './i18n';
import { runSmokeCheck } from './smoke';
import './styles.css';

// Langue choisie dans les Paramètres, sinon celle du système.
const LOCALE_KEY = 'lockiq.locale';
const stored = localStorage.getItem(LOCALE_KEY);
const initialLocale: Locale =
  stored === 'fr' || stored === 'en' ? stored : detectLocale(navigator.languages);
document.documentElement.lang = initialLocale;

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

// La fenêtre est créée cachée (tauri.conf.json) pour ne jamais montrer de fenêtre
// vide (budget P01). On l'affiche dès que React a inséré le premier rendu dans le DOM.
// Pas de requestAnimationFrame ici : une webview cachée peut suspendre le rendu
// (WebKitGTK) et la fenêtre ne s'afficherait jamais. Filet de sécurité : 1 s.
let shown = false;
function showWindow() {
  if (shown || !isTauri()) return;
  shown = true;
  void getCurrentWindow()
    .show()
    .then(() => runSmokeCheck());
}
setTimeout(showWindow, 1000);

function Root() {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  return (
    <App
      t={dictionaries[locale]}
      onReady={showWindow}
      locale={locale}
      onLocale={(l) => {
        localStorage.setItem(LOCALE_KEY, l);
        document.documentElement.lang = l;
        setLocale(l);
      }}
    />
  );
}

createRoot(root).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
