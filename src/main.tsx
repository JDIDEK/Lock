import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { detectLocale, dictionaries } from './i18n';
import './styles.css';

const locale = detectLocale(navigator.languages);
document.documentElement.lang = locale;

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

createRoot(root).render(
  <StrictMode>
    <App t={dictionaries[locale]} />
  </StrictMode>,
);

// La fenêtre est créée cachée (tauri.conf.json) : on l'affiche une fois le premier
// rendu peint, pour ne jamais montrer de fenêtre vide ou blanche (budget P01).
if (isTauri()) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      void getCurrentWindow().show();
    });
  });
}
