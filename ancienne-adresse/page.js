// Rien n'est effacé sans un clic : un appareil oublié peut avoir des notes jamais envoyées.
// Seules les données de Carnet sont visées, car d'autres sites partagent cette adresse.
const mine = async () => (await indexedDB.databases()).map(d => d.name).filter(n => n?.startsWith('firestore/') && /\/(demo-)?carnet[^/]*\//.test(n));
const $ = id => document.getElementById(id);

navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => { /* hors connexion */ });
mine().then(l => { $('copy').hidden = !l.length; }, () => { /* navigateur sans cette liste */ });
$('wipe').onclick = async () => {
  const gone = await Promise.all((await mine()).map(n => new Promise(r => { const q = indexedDB.deleteDatabase(n); q.onsuccess = () => r(true); q.onerror = q.onblocked = () => r(false); })));
  if (gone.includes(false)) { $('done').textContent = 'Effacement impossible : ferme les autres onglets Carnet, puis réessaie.'; return; }
  for (const k of Object.keys(localStorage)) if (k.startsWith('carnet-')) localStorage.removeItem(k);
  $('copy').hidden = true; $('done').textContent = 'Ancienne copie effacée.';
};
