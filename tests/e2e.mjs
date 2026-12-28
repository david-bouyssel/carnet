// Bout en bout, à lancer avec `npm run test:e2e` (émulateurs Firebase + Playwright déjà installé sur la machine).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL_ = 'http://localhost:4173/carnet/', SHOTS = process.env.SHOTS;
const UID = readFileSync('firestore.rules', 'utf8').match(/uid == '([^']+)'/)[1];
const MAIL = 'moi@example.com', PW = 'mot-de-passe-de-test';
let bad = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) bad++; };
const errs = [];

await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-carnet/accounts', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: UID, email: MAIL, password: PW }) }).then(async r => { if (!r.ok) throw new Error(await r.text()); });
const srv = spawn('npx', ['vite', 'preview', '--outDir', 'dist-emu', '--port', '4173', '--strictPort'], { stdio: 'ignore', detached: true });
for (let i = 0; i < 50; i++) { try { if ((await fetch(URL_)).ok) break; } catch { /* pas encore prêt */ } await new Promise(r => setTimeout(r, 200)); }

const b = await chromium.launch();
const watch = p => { p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Could not reach|status of 400/.test(m.text()) && errs.push(m.text())); return p; };
const ctx = async o => { const c = await b.newContext({ locale: 'fr-FR', acceptDownloads: true, ...o }); c.on('page', watch); return c; };
const login = async (p, eph) => { await p.fill('#mail', MAIL); await p.fill('#pw', PW); if (eph) await p.check('#eph'); await p.click('.login .go'); };
const card = (p, t) => p.locator('.n', { hasText: t });
const seen = async (l, ms = 8000) => { try { await l.first().waitFor({ timeout: ms }); return true; } catch { return false; } };
const gone = async (l, ms = 8000) => { try { await l.first().waitFor({ state: 'detached', timeout: ms }); return true; } catch { return false; } };
const shot = async (p, n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const synced = p => seen(p.locator('.st', { hasText: 'Synchronisé' }));

try {
  const PC = await ctx({ viewport: { width: 1200, height: 800 } }), PH = await ctx({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const pc = await PC.newPage(), ph = await PH.newPage();
  await pc.goto(URL_); await pc.fill('#mail', MAIL); await pc.fill('#pw', 'faux'); await pc.click('.login .go');
  ok('mauvais mot de passe refusé', await seen(pc.locator('#login-err', { hasText: 'incorrect' }))); await shot(pc, 'login');
  await login(pc); ok('carnet vide', await seen(pc.locator('.none', { hasText: 'Carnet vide' })));
  await ph.goto(URL_); await login(ph); await seen(ph.locator('.none'));

  await pc.fill('#new', 'https://exemple.org/pain #cuisine'); await pc.press('#new', 'Enter');
  ok('PC vers téléphone', await seen(card(ph, 'exemple.org')));
  await ph.fill('#new', 'Étagère du <b>salon</b> #maison'); await ph.click('[data-a=idea]'); await ph.click('.cmp .go');
  ok('téléphone vers PC, texte brut', await seen(card(pc, 'Étagère du <b>salon</b>')));
  await pc.fill('#q', 'etagere'); ok('recherche sans accents', await pc.locator('.n').count() === 1); await pc.click('[data-a=clearq]');
  await pc.selectOption('#sort', 'title'); ok('tri par titre', (await pc.locator('.n h3').first().innerText()).startsWith('Étagère')); 

  await card(pc, 'Étagère').locator('.acts [data-a=edit]').click(); await pc.fill('#f-title', 'Étagère murale'); await pc.fill('#f-nt', 'Bois Clair'); await pc.click('[data-a=save]');
  ok('modification et tag synchronisés', await seen(card(ph, 'Étagère murale').filter({ hasText: '#bois-clair' })));
  await card(pc, 'exemple.org').locator('[data-a=pin]').click(); ok('épingle synchronisée', await seen(ph.locator('h2', { hasText: 'Épinglé' })));
  await card(pc, 'Étagère').locator('[data-a=del]').click(); ok('suppression synchronisée', await gone(card(ph, 'Étagère')));
  await pc.click('.toast button'); ok('annulation synchronisée', await seen(card(ph, 'Étagère')));
  await pc.reload(); ok('session et tri gardés au rechargement', await seen(card(pc, 'Étagère')) && await pc.inputValue('#sort') === 'title');

  // Hors connexion
  await ph.evaluate(() => navigator.serviceWorker.ready); await ph.reload(); await seen(card(ph, 'Étagère')); await synced(ph);
  await PH.setOffline(true); await ph.fill('#new', 'Écrite en avion'); await ph.click('.cmp .go');
  ok('en attente hors connexion', await seen(card(ph, 'avion').locator('b', { hasText: 'En attente' })) && (await ph.innerText('.st')).includes('1 en attente')); await shot(ph, 'offline');
  await ph.reload(); ok('s’ouvre hors connexion, note gardée', await seen(card(ph, 'avion')) && await seen(card(ph, 'Étagère')));
  await ph.goto(URL_ + '?title=Partage%20avion&text=https%3A%2F%2Fexemple.org%2Favion'); ok('partage hors connexion', await seen(ph.locator('.sh', { hasText: 'Hors connexion' }))); await ph.click('.go[data-a=close]');
  ok('le PC ne la voit pas encore', await card(pc, 'avion').count() === 0);
  await PH.setOffline(false); ok('envoyées au retour du réseau', await seen(card(pc, 'Écrite en avion'), 20000) && await seen(card(pc, 'Partage avion'), 20000));

  // Partage Android
  await ph.goto(URL_ + '?title=Ma%20vid%C3%A9o&text=https%3A%2F%2Fexemple.org%2Fvideo'); await seen(ph.locator('.sh')); await shot(ph, 'partage');
  ok('adresse nettoyée', ph.url() === URL_); await ph.locator('.sh [data-k=cuisine]').click(); await ph.click('.go[data-a=close]');
  ok('partage avec tag sur le PC', await seen(card(pc, 'Ma vidéo').filter({ hasText: '#cuisine' }))); await ph.reload(); await seen(card(ph, 'Ma vidéo')); await synced(ph);
  ok('pas de doublon au rechargement', await card(ph, 'Ma vidéo').count() === 1 && await ph.locator('.sh').count() === 0);

  // Favori PC, vrai code du favori sur une autre page
  await pc.click('[data-a=settings]'); await pc.locator('summary', { hasText: 'Sur PC' }).click(); await shot(pc, 'reglages');
  const code = await pc.getAttribute('.fav', 'href'); await pc.keyboard.press('Escape');
  const web = await PC.newPage(); await web.route('http://page.test/**', r => r.fulfill({ contentType: 'text/html', body: '<title>Une &amp; page</title><p>phrase choisie</p>' })); await web.goto('http://page.test/a?b=1');
  await web.locator('p').click({ clickCount: 3 });
  let [pop] = await Promise.all([PC.waitForEvent('page'), web.evaluate(c => { (0, eval)(c); }, code.slice(11))]);
  ok('favori : fenêtre', await seen(pop.locator('.sh')) && await pop.inputValue('#f-title') === 'Une & page' && (await pop.inputValue('#f-text')).includes('phrase')); await shot(pop, 'favori');
  await Promise.all([pop.waitForEvent('close'), pop.click('.go[data-a=close]')]); ok('favori : enregistré', await seen(card(ph, 'Une & page')));

  // Sauvegarde
  await pc.click('[data-a=settings]'); const [dl] = await Promise.all([pc.waitForEvent('download'), pc.click('[data-a=export]')]);
  const json = readFileSync(await dl.path(), 'utf8'), total = JSON.parse(json).length; ok('export', total === 6 && /^carnet-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()));
  await pc.click('.sh [data-a=import]'); await pc.fill('#f-raw', 'zzz'); await pc.click('[data-a=doimport]'); ok('import invalide refusé', await seen(pc.locator('.sh .err')));
  await pc.setInputFiles('#file', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(json) }); await pc.waitForFunction(() => document.querySelector('#f-raw').value.length > 50); await pc.click('[data-a=doimport]'); await synced(pc);
  ok('réimport sans doublon', await pc.locator('.n').count() === total); await shot(pc, 'pc');

  // Ne rien garder
  const PRO = await ctx({ viewport: { width: 1000, height: 700 } }), pro = await PRO.newPage(); await pro.goto(URL_); await login(pro, true); ok('PC pro : notes visibles', await seen(card(pro, 'Ma vidéo')));
  const web2 = await PRO.newPage(); await web2.route('http://page.test/**', r => r.fulfill({ contentType: 'text/html', body: '<title>Vue au bureau</title>x' })); await web2.goto('http://page.test/');
  [pop] = await Promise.all([PRO.waitForEvent('page'), web2.evaluate(c => { (0, eval)(c); }, code.slice(11))]);
  ok('PC pro : favori sans reconnexion', await seen(pop.locator('.sh', { hasText: 'Enregistré' }))); await pop.fill('#f-nt', 'bureau'); await Promise.all([pop.waitForEvent('close'), pop.click('.go[data-a=close]')]);
  ok('PC pro : note et tag reçus partout', await seen(card(ph, 'Vue au bureau').filter({ hasText: '#bureau' })) && await card(pro, 'Vue au bureau').count() === 1);
  const left = await pro.evaluate(async () => ({ dbs: (await indexedDB.databases()).map(d => d.name).filter(n => n.startsWith('firestore/')), ls: JSON.stringify(localStorage) + JSON.stringify(sessionStorage) }));
  await pro.close(); const pro2 = await PRO.newPage(); await pro2.goto(URL_); ok('PC pro : rien gardé après fermeture', await seen(pro2.locator('#login-form')) && left.dbs.length === 0 && !/bureau|vidéo|moi@/.test(left.ls));
  await pro2.goto(URL_ + '?win=1&title=Sans%20onglet&url=https%3A%2F%2Fexemple.org'); ok('favori sans onglet : demande la connexion', await seen(pro2.locator('.err', { hasText: 'Sans onglet' }))); await login(pro2, true); ok('puis enregistre', await seen(pro2.locator('.sh', { hasText: 'Enregistré' })) && await seen(card(ph, 'Sans onglet')));

  // Déconnexion
  await pc.click('[data-a=settings]'); await pc.click('[data-a=logout]'); ok('déconnexion', await seen(pc.locator('#login-form'))); await pc.waitForTimeout(500);
  const rest = await pc.evaluate(async () => { const out = []; for (const d of await indexedDB.databases()) if (d.name.startsWith('firestore/')) { const db = await new Promise((r, j) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = j; }); for (const s of db.objectStoreNames) if (/remoteDocuments|documentMutations/.test(s)) out.push(await new Promise(r => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => r(q.result); })); db.close(); } return out; });
  ok('copie locale effacée', rest.every(x => x === 0)); await login(pc); ok('reconnexion', await seen(card(pc, 'Ma vidéo')));
  for (const p of [pc, ph]) ok('sans débordement', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await ph.emulateMedia({ colorScheme: 'dark' }); await shot(ph, 'tel-sombre');
  const m = await pc.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json()); ok('manifest : partage', m.share_target.params.text === 'text' && m.icons.length === 3);
} catch (e) { console.error(e); bad++; }
await b.close(); process.kill(-srv.pid);
console.log('erreurs console', errs, 'échecs', bad);
process.exit(bad || errs.length ? 1 : 0);
