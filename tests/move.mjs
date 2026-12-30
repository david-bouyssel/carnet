// Passage de l'ancienne adresse à la nouvelle, à lancer avec `npm run test:e2e`.
// Temporaire : à supprimer avec l'ancienne adresse.
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright';

const OLD = 'http://localhost:4174/carnet/', NEW = 'http://localhost:4175/', UID = 'demenageur', MAIL = 'demenage@example.com', PW = 'mot-de-passe-de-test';
let bad = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) bad++; };
const admin = (url, method, body) => fetch(url, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => { if (!r.ok) throw new Error(await r.text()); });
await admin('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-carnet/accounts', 'POST', { localId: UID, email: MAIL, password: PW });
await admin(`http://127.0.0.1:8080/v1/projects/demo-carnet/databases/(default)/documents/proprietaires/${UID}`, 'PATCH', {});
const build = (dir, env) => execFileSync('npx', ['vite', 'build', '--mode', 'emu', '--outDir', dir], { stdio: 'ignore', env: { ...process.env, ...env } });
// --bypass-lock : Vite refuse sinon deux serveurs pour le même projet.
const serve = (dir, port, env) => spawn('npx', ['vite', 'preview', '--outDir', dir, '--port', port, '--strictPort', '--bypass-lock'], { stdio: 'ignore', detached: true, env: { ...process.env, ...env } });
build('dist-ancien', { CARNET_BASE: '/carnet/' }); build('dist-nouveau', {});
const srv = [serve('dist-ancien', '4174', { CARNET_BASE: '/carnet/' }), serve('dist-nouveau', '4175', {})];
for (const u of [OLD, NEW]) for (let i = 0; i < 50; i++) { try { if ((await fetch(u)).ok) break; } catch { /* pas encore prêt */ } await new Promise(r => setTimeout(r, 200)); }

const b = await chromium.launch(), seen = async (l, ms = 8000) => { try { await l.first().waitFor({ timeout: ms }); return true; } catch { return false; } };
try {
  const C = await b.newContext({ locale: 'fr-FR', viewport: { width: 390, height: 800 } }), p = await C.newPage(); p.setDefaultTimeout(8000);
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };
  const card = (q, t) => q.locator('.n', { hasText: t }), login = async q => { await q.fill('#mail', MAIL); await q.fill('#pw', PW); await q.click('.login .go'); };
  const synced = q => seen(q.locator('.st', { hasText: 'Synchronisé' }));
  await p.goto(OLD); await login(p); await seen(p.locator('.none')); await p.fill('#new', 'Avant le déménagement'); await p.click('.cmp .go'); await synced(p); await p.evaluate(() => navigator.serviceWorker.ready);
  ok('avant : pas de message', await p.locator('#up .toast').count() === 0);

  // La version qui annonce le déménagement remplace l'ancienne, comme une mise à jour ordinaire.
  build('dist-ancien', { CARNET_BASE: '/carnet/', VITE_DEMENAGE: NEW });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await seen(p.locator('[data-a=update]'), 15000); await p.click('[data-a=update]');
  ok('message après la mise à jour, session gardée', await seen(p.locator('#up .toast', { hasText: 'déménagé' })) && await seen(card(p, 'Avant le déménagement'))); await shot('demenage');

  await p.fill('#new', 'Pas finie'); await p.click('[data-a=move]'); await shot('demenage-panneau'); await p.click('[data-a=moveYes]');
  ok('refusé pendant une saisie', await seen(p.locator('.sh .err', { hasText: 'en cours de saisie' })) && await p.inputValue('#new') === 'Pas finie');
  await p.click('.sh footer [data-a=close]'); await C.setOffline(true); await p.click('.cmp .go'); await seen(card(p, 'Pas finie'));
  await p.click('[data-a=move]'); await p.click('[data-a=moveYes]'); ok('refusé hors connexion, note gardée', await seen(p.locator('.sh .err', { hasText: 'pas encore envoyées' })) && await card(p, 'Pas finie').count() === 1);
  await C.setOffline(false); await p.click('.sh footer [data-a=close]'); await synced(p);

  await p.click('[data-a=move]'); await p.click('[data-a=moveYes]'); ok('écran de renvoi, sans connexion possible', await seen(p.locator('a.go'), 15000) && await p.locator('#login-form').count() === 0); await shot('demenage-fin');
  const left = await p.evaluate(async () => { let n = 0; for (const d of await indexedDB.databases()) if (d.name.startsWith('firestore/')) { const db = await new Promise((r, j) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = j; }); for (const s of db.objectStoreNames) if (/remoteDocuments|documentMutations/.test(s)) n += await new Promise(r => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => r(q.result); }); db.close(); } return n; });
  ok('copie locale effacée', left === 0); await p.reload(); ok('session fermée à l’ancienne adresse', await seen(p.locator('a.go')));
  await p.click('a.go'); await seen(p.locator('#login-form')); ok('arrivée à la nouvelle adresse', p.url() === NEW); await login(p);
  ok('toutes les notes y sont', await seen(card(p, 'Avant le déménagement')) && await seen(card(p, 'Pas finie')) && await p.locator('#up .toast').count() === 0);
} catch (e) { console.error(e); bad++; }
await b.close(); for (const s of srv) process.kill(-s.pid);
console.log('déménagement : échecs', bad); process.exit(bad ? 1 : 0);
