import './style.css';
import { initApp } from './app';

initApp();

// Register the service worker only in production: in dev it would cache Vite
// modules cache-first and break hot reload with stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => { /* not available */ });
  });
}
