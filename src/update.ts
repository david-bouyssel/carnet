/* Le service worker installe seul chaque nouvelle version et prend aussitôt la
   main, mais la page ouverte garde l'ancien code jusqu'à son rechargement. */

export const version: string = import.meta.env.VITE_VERSION || 'dev';

/** La page d'accueil gardée sur l'appareil lance-t-elle un autre code que celui-ci ? */
async function outdated() {
  if (!navigator.serviceWorker.controller) return false;
  const mine = document.querySelector('script[type=module][src]')?.getAttribute('src');
  const r = await fetch(import.meta.env.BASE_URL);
  return !!mine && r.ok && !(await r.text()).includes(mine);
}

/** Appelle « found » quand une version plus récente est prête, puis à chaque retour dans Carnet. */
export function watch(found: () => void) {
  if (!('serviceWorker' in navigator)) return;
  let stale = false;
  const check = async () => { try { if (stale || await outdated()) { stale = true; found(); } } catch { /* réessayé au prochain passage */ } };
  // Une application rappelée depuis l'arrière-plan ne se recharge pas : il faut demander.
  const ask = () => { navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => { /* hors connexion */ }); };
  navigator.serviceWorker.addEventListener('controllerchange', () => void check());
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (stale) found(); else ask(); });
  setInterval(() => { if (!stale) ask(); }, 3600_000);
  void check();
}
