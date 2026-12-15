import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { detectLocale, dictionaries } from './i18n';
import { runSmokeCheck } from './smoke';
import './styles.css';

const locale = detectLocale(navigator.languages);
document.documentElement.lang = locale;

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

createRoot(root).render(
  <StrictMode>
    <App t={dictionaries[locale]} onReady={showWindow} />
  </StrictMode>,
);
