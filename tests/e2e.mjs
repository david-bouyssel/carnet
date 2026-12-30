// Bout en bout, à lancer avec `npm run test:e2e` (émulateurs Firebase + Chromium de Playwright).
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const URL_ = 'http://localhost:4173/carnet/', SHOTS = process.env.SHOTS;
const UID = 'proprietaire';
const MAIL = 'moi@example.com', PW = 'mot-de-passe-de-test';
let bad = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) bad++; };
const errs = [];

await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-carnet/accounts', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: UID, email: MAIL, password: PW }) }).then(async r => { if (!r.ok) throw new Error(await r.text()); });
await fetch(`http://127.0.0.1:8080/v1/projects/demo-carnet/databases/(default)/documents/proprietaires/${UID}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}' }).then(async r => { if (!r.ok) throw new Error(await r.text()); });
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
  await card(pc, 'Étagère').locator('[data-a=del]').click(); ok('suppression : confirmation demandée', await seen(pc.locator('.mini .sh', { hasText: 'Étagère murale' }))); await shot(pc, 'supprimer');
  await pc.emulateMedia({ colorScheme: 'dark' }); await shot(pc, 'supprimer-sombre'); await pc.emulateMedia({ colorScheme: 'light' });
  await pc.click('.mini [data-a=close].alt'); ok('suppression refusée : note gardée', await pc.locator('.sh').count() === 0 && await card(pc, 'Étagère').count() === 1);
  await card(ph, 'Étagère').locator('h3 button').click(); await ph.fill('#f-text', 'saisie en cours'); await ph.click('[data-a=delEdit]'); await seen(ph.locator('.mini')); await shot(ph, 'supprimer-tel');
  await ph.emulateMedia({ colorScheme: 'dark' }); await shot(ph, 'supprimer-tel-sombre'); await ph.emulateMedia({ colorScheme: 'light' });
  await ph.click('.mini .alt'); ok('refus depuis « Modifier » : saisie gardée', await ph.inputValue('#f-text') === 'saisie en cours');
  await ph.click('[data-a=delEdit]'); await ph.click('[data-a=delYes]'); ok('suppression depuis « Modifier »', await gone(card(pc, 'Étagère'))); await ph.click('.toast button'); ok('annulation depuis le téléphone', await seen(card(pc, 'Étagère')));
  await card(pc, 'Étagère').locator('[data-a=del]').click(); await pc.click('[data-a=delYes]'); ok('suppression synchronisée', await gone(card(ph, 'Étagère')));
  await pc.click('.toast button'); ok('annulation synchronisée', await seen(card(ph, 'Étagère')));
  await pc.reload(); ok('session et tri gardés au rechargement', await seen(card(pc, 'Étagère')) && await pc.inputValue('#sort') === 'title');

  // Hors connexion
  await ph.evaluate(() => navigator.serviceWorker.ready); await ph.reload(); await seen(card(ph, 'Étagère')); await synced(ph);
  await PH.setOffline(true); await ph.fill('#new', 'Écrite en avion'); await ph.click('.cmp .go');
  ok('en attente hors connexion', await seen(card(ph, 'avion').locator('b', { hasText: 'En attente' })) && (await ph.innerText('.st')).includes('1 en attente')); await shot(ph, 'offline');
  await ph.reload(); ok('s’ouvre hors connexion, note gardée', await seen(card(ph, 'avion')) && await seen(card(ph, 'Étagère')));
  await ph.goto(URL_ + '?title=Partage%20avion&text=https%3A%2F%2Fexemple.org%2Favion'); ok('partage hors connexion', await seen(ph.locator('.sh', { hasText: 'Hors connexion' }))); await ph.click('.go[data-a=keep]');
  ok('le PC ne la voit pas encore', await card(pc, 'avion').count() === 0);
  await PH.setOffline(false); ok('envoyées au retour du réseau', await seen(card(pc, 'Écrite en avion'), 20000) && await seen(card(pc, 'Partage avion'), 20000));

  // Partage Android
  await ph.goto(URL_ + '?title=Ma%20vid%C3%A9o&text=https%3A%2F%2Fexemple.org%2Fvideo'); await seen(ph.locator('.sh')); await shot(ph, 'partage');
  await ph.waitForTimeout(800); ok('rien n’est écrit avant « Enregistrer »', await card(pc, 'Ma vidéo').count() === 0);
  ok('adresse nettoyée', ph.url() === URL_); await ph.locator('.sh [data-k=cuisine]').click(); await ph.click('.go[data-a=keep]');
  ok('partage avec tag sur le PC', await seen(card(pc, 'Ma vidéo').filter({ hasText: '#cuisine' }))); await ph.reload(); await seen(card(ph, 'Ma vidéo')); await synced(ph);
  ok('pas de doublon au rechargement', await card(ph, 'Ma vidéo').count() === 1 && await ph.locator('.sh').count() === 0);

  await ph.goto(URL_ + '?title=Note%20forg%C3%A9e&url=https%3A%2F%2Fexemple.org%2Fpiege'); await seen(ph.locator('.sh')); await ph.mouse.click(5, 5); ok('un toucher à côté garde la capture', await ph.locator('.sh').count() === 1);
  await ph.click('.alt[data-a=close]'); await ph.reload(); await seen(card(ph, 'Ma vidéo')); await synced(ph); ok('capture annulée : ni écrite ni reproposée', await ph.locator('.sh').count() === 0 && await card(ph, 'forgée').count() === 0 && await card(pc, 'forgée').count() === 0);

  // Favori PC, vrai code du favori sur une autre page
  await pc.click('[data-a=settings]'); await pc.locator('summary', { hasText: 'Sur PC' }).click(); await shot(pc, 'reglages');
  const code = await pc.getAttribute('.fav', 'href'); await pc.keyboard.press('Escape');
  const urls = []; PC.on('request', r => urls.push(r.url()));
  const web = await PC.newPage(); await web.route('http://page.test/**', r => r.fulfill({ contentType: 'text/html', body: '<title>Une &amp; page</title><p>phrase choisie</p>' })); await web.goto('http://page.test/a?b=1');
  await web.locator('p').click({ clickCount: 3 });
  let [pop] = await Promise.all([PC.waitForEvent('page'), web.evaluate(c => { (0, eval)(c); }, code.slice(11))]);
  ok('favori : fenêtre', await seen(pop.locator('.sh')) && await pop.inputValue('#f-title') === 'Une & page' && (await pop.inputValue('#f-text')).includes('phrase')); await shot(pop, 'favori');
  await Promise.all([pop.waitForEvent('close'), pop.click('.go[data-a=keep]')]); ok('favori : enregistré', await seen(card(ph, 'Une & page')));
  ok('favori : rien dans l’adresse', urls.includes(URL_ + '?win=1') && !urls.some(u => u.startsWith(URL_) && /page|phrase/.test(u)));

  // Sauvegarde
  await pc.click('[data-a=settings]'); const [dl] = await Promise.all([pc.waitForEvent('download'), pc.click('[data-a=export]')]);
  const json = readFileSync(await dl.path(), 'utf8'), total = JSON.parse(json).length; ok('export', total === 6 && /^carnet-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()));
  await pc.click('.sh [data-a=import]'); await pc.fill('#f-raw', 'zzz'); await pc.click('[data-a=doimport]'); ok('import invalide refusé', await seen(pc.locator('.sh .err')));
  await pc.setInputFiles('#file', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(json) }); await pc.waitForFunction(() => document.querySelector('#f-raw').value.length > 50); await pc.click('[data-a=doimport]'); await synced(pc);
  ok('réimport sans doublon', await pc.locator('.n').count() === total); await shot(pc, 'pc');

  // Favoris du navigateur
  const favs = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Barre personnelle</H3><DL><p><DT><H3>Recettes</H3><DL><p>
<DT><H3>Pains &amp; Co</H3><DL><p><DT><A HREF="https://exemple.org/pain" ADD_DATE="1600000000">Pain</A></DL><p>${Array.from({ length: 40 }, (_, i) => `<DT><A HREF="https://favori.test/${i}" ADD_DATE="1600000000">&lt;img src=x onerror=alert(1)&gt; ${i}</A>`).join('\n')}</DL><p></DL><p><DT><A HREF="javascript:alert(1)">Piège</A></DL>`;
  const pick = async (p, text) => { await p.click('[data-a=settings]'); await p.click('[data-a=marks]'); await p.setInputFiles('#marks-file', { name: 'f.html', mimeType: 'text/html', buffer: Buffer.from(text) }); };
  await pick(pc, 'zzz'); ok('favoris : autre fichier refusé', await seen(pc.locator('.sh .err')) && await pc.locator('[data-a=domarks]').isDisabled()); await pc.keyboard.press('Escape');
  await pick(pc, favs); const recap = await pc.locator('.sh ul').innerText();
  ok('favoris : aperçu sans rien écrire', /40 liens ajoutés/.test(recap) && /1 lien déjà dans Carnet reçoit/.test(recap) && /1 favori ignoré/.test(recap) && await card(pc, 'onerror').count() === 0); await shot(pc, 'favoris-apercu');
  await pc.click('[data-a=domarks]'); ok('favoris : importés partout', await seen(pc.locator('.sh', { hasText: '40 liens ajoutés, 1 lien complété' })) && await seen(ph.locator('.chips [data-k=lien]', { hasText: 'Liens 44' }), 20000)); await shot(pc, 'favoris-fini');
  ok('favoris : tags ajoutés, titre gardé', await seen(card(ph, 'exemple.org').filter({ hasText: '#recettes/pains-co' }).filter({ hasText: '#cuisine' }))); await shot(ph, 'favoris-liste-tel');
  ok('favoris : titres en texte brut', await pc.locator('.n img').count() === 0 && await card(pc, '<img src=x').count() === 40);
  await pc.click('[data-a=undomarks]'); ok('favoris : import annulé partout', await gone(ph.locator('.n', { hasText: '#recettes' }), 20000) && await pc.locator('.n').count() === total); await synced(pc);
  await PH.setOffline(true); await pick(ph, favs); await shot(ph, 'favoris-tel'); await ph.click('[data-a=domarks]'); ok('favoris : import hors connexion', await seen(ph.locator('.st', { hasText: '41 en attente' }))); await ph.click('[data-a=undomarks]'); await gone(card(ph, 'onerror')); await PH.setOffline(false); await synced(ph); await pc.waitForTimeout(1000); await gone(card(pc, 'onerror')); await synced(pc); // le PC voit passer l'import du téléphone, puis son annulation
  await pc.click('[data-a=settings]'); await shot(pc, 'reglages-favoris'); const [fav] = await Promise.all([pc.waitForEvent('download'), pc.click('[data-a=markout]')]), html = readFileSync(await fav.path(), 'utf8'); await pc.keyboard.press('Escape');
  ok('favoris : export des liens seuls', /^carnet-favoris-\d{4}-\d\d-\d\d\.html$/.test(fav.suggestedFilename()) && html.includes('<H3>cuisine</H3>') && / HREF="https:\/\/exemple\.org\/pain" /.test(html) && !/Étagère|avion<\/A>.*Écrite|Écrite en avion/.test(html));
  await pick(pc, html); await seen(pc.locator('.sh ul')); await shot(pc, 'favoris-reimport'); ok('favoris : réimport sans changement', await seen(pc.locator('.sh', { hasText: 'Rien à importer' })) && await pc.locator('[data-a=domarks]').isDisabled()); await pc.keyboard.press('Escape');
  await card(pc, 'Étagère').locator('.acts [data-a=edit]').click(); ok('date d’ajout dans la fiche', await seen(pc.locator('.sh', { hasText: /Date d’ajout : \d+ \S+ \d{4}/ }))); await shot(pc, 'fiche'); await pc.keyboard.press('Escape');

  // Date d'expiration
  const jour = d => { const t = new Date(); t.setDate(t.getDate() + d); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const premier = p => p.locator('.n h3').first().innerText(), fiche = async (p, t, d) => { await card(p, t).first().locator('h3 button').click(); if (d === '') await p.click('[data-a=noexp]'); else await p.fill('#f-expires', d); await p.click('[data-a=save]'); };
  await pc.fill('#new', 'Yaourts #cuisine'); await pc.click('[data-a=dated]'); await pc.fill('#new-exp', jour(-1)); await shot(pc, 'expiration-saisie'); await pc.click('.cmp .go');
  const rouge = p => card(p, 'Yaourts').first().locator('h3 button').evaluate(e => getComputedStyle(e).color);
  // Juste après l'import, l'affichage du PC peut encore être différé (salve d'avis, voir notes.ts) : l'attendre aussi.
  ok('date passée : en alerte et en tête partout, malgré le tri', await seen(ph.locator('.n.due', { hasText: 'Yaourts' })) && await seen(pc.locator('.n.due', { hasText: 'Yaourts' })) && await premier(ph) === 'Yaourts' && await premier(pc) === 'Yaourts' && await pc.inputValue('#sort') === 'title' && await rouge(pc) === 'rgb(179, 38, 30)');
  ok('la saisie suivante repart sans date', await pc.locator('#new-exp-row').isHidden() && await pc.inputValue('#new-exp') === ''); await shot(pc, 'expiration-pc'); await shot(ph, 'expiration-tel');
  await ph.emulateMedia({ colorScheme: 'dark' }); await shot(ph, 'expiration-tel-sombre'); await ph.emulateMedia({ colorScheme: 'light' });
  await ph.click('[data-a=dated]'); await shot(ph, 'expiration-saisie-tel'); ok('saisie avec date sans débordement', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await ph.click('[data-a=dated]');
  await pc.selectOption('#sort', 'tag'); ok('tri par tag : section Expiré en tête, une seule fois', (await pc.locator('.list h2').first().innerText()) === 'Expiré' && await card(pc, 'Yaourts').count() === 1); await pc.selectOption('#sort', 'title');
  await pc.click('[data-a=view][data-k=tree]'); ok('arbre : visible sans rien déplier', await premier(pc) === 'Yaourts' && await pc.locator('.list h2').innerText() === 'Expiré'); await shot(pc, 'expiration-arbre'); await pc.click('[data-a=view][data-k=list]');
  // Calendrier des expirations. Hier ou demain peuvent tomber dans un autre mois.
  const jourDe = (p, d) => p.locator(`[data-a=day][data-k="${d}"]`), va = async (p, d) => { if (!await jourDe(p, d).count()) await p.click(`[data-a=month][data-k="${d < jour(0) ? -1 : 1}"]`); await jourDe(p, d).click(); };
  for (const p of [pc, ph]) await p.click('[data-a=view][data-k=cal]');
  ok('calendrier : ouvert sur aujourd’hui, vide', await jourDe(pc, jour(0)).getAttribute('aria-pressed') === 'true' && await seen(pc.locator('.nil', { hasText: 'Aucune note' })) && await pc.locator('.n').count() === 0);
  await va(pc, jour(-1)); ok('calendrier : la note expirée est à sa date', await jourDe(pc, jour(-1)).locator('b').innerText() === '1' && await pc.locator('.n').count() === 1 && await seen(card(pc, 'Yaourts')) && await pc.locator('.list > h2.due').count() === 1); await shot(pc, 'calendrier-pc');
  await pc.fill('#q', 'zzz'); ok('calendrier : la recherche s’applique', await pc.locator('.grid b').count() === 0 && await seen(pc.locator('.nil', { hasText: 'Aucun résultat' }))); await pc.click('.nil button'); ok('calendrier : « Tout afficher »', await seen(card(pc, 'Yaourts')) && await pc.inputValue('#q') === '');
  await va(ph, jour(1)); await ph.click('[data-a=addday]'); ok('calendrier : saisie préparée à la date', await ph.inputValue('#new-exp') === jour(1) && await ph.evaluate(() => document.activeElement.id) === 'new'); await ph.fill('#new', 'Lait frais'); await ph.click('.cmp .go');
  ok('calendrier : note ajoutée au jour choisi', await seen(card(ph, 'Lait frais')) && await jourDe(ph, jour(1)).locator('b').innerText() === '1'); await va(pc, jour(1)); ok('calendrier : reçue sur le PC', await seen(card(pc, 'Lait frais')));
  await ph.click('[data-a=now]'); await va(ph, jour(-1)); const vue = await card(ph, 'Yaourts').boundingBox(); ok('calendrier : la note du jour touché est à l’écran du téléphone', vue && vue.y + vue.height <= 800);
  await pc.waitForTimeout(3600); await shot(ph, 'calendrier-tel'); await ph.emulateMedia({ colorScheme: 'dark' }); await shot(ph, 'calendrier-tel-sombre'); await ph.emulateMedia({ colorScheme: 'light' });
  await ph.setViewportSize({ width: 320, height: 800 }); for (let i = 0; i < 12 && !/septembre/.test(await ph.locator('.cal h2').innerText().then(t => t.toLowerCase())); i++) await ph.click('[data-a=month][data-k="1"]'); ok('calendrier : sans débordement à 320 px', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth && ['.find .seg', '.cal h2'].every(s => (e => e.scrollWidth <= e.clientWidth)(document.querySelector(s))))); await shot(ph, 'calendrier-320'); await ph.setViewportSize({ width: 390, height: 800 });
  await card(pc, 'Lait frais').locator('[data-a=del]').click(); await pc.click('[data-a=delYes]'); ok('calendrier : suppression', await gone(card(pc, 'Lait frais')) && await jourDe(pc, jour(1)).locator('b').count() === 0);
  await pc.reload(); ok('calendrier : vue gardée', await seen(pc.locator('.cal'))); for (const p of [pc, ph]) await p.click('[data-a=view][data-k=list]'); await gone(card(ph, 'Lait frais')); await synced(pc);
  await pc.click('[data-a=settings]'); const [sauve] = await Promise.all([pc.waitForEvent('download'), pc.click('[data-a=export]')]), copie = readFileSync(await sauve.path(), 'utf8'); await pc.keyboard.press('Escape');
  await card(pc, 'Yaourts').first().locator('h3 button').click(); await shot(pc, 'expiration-fiche'); await pc.locator('#f-expires').focus(); await pc.keyboard.press('Delete'); await pc.click('[data-a=save]'); ok('date incomplète signalée', await seen(pc.locator('.sh .err', { hasText: 'incomplète' }))); await pc.keyboard.press('Escape');
  await fiche(ph, 'Yaourts', jour(1)); ok('date repoussée : reprend sa place partout', await gone(pc.locator('.n.due')) && await premier(pc) !== 'Yaourts' && await seen(card(pc, 'Yaourts').locator('.exp', { hasText: 'Expire le' })));
  await card(pc, 'Yaourts').locator('[data-a=pin]').click(); await card(pc, 'Yaourts').locator('[data-a=pin][aria-pressed=true]').click(); await synced(pc); ok('une autre modification garde la date', await card(pc, 'Yaourts').locator('.exp').count() === 1);
  const VEILLE = await ctx(), veille = await VEILLE.newPage(); /* session à part : l'heure avancée périme son jeton */ await veille.goto(URL_); await login(veille); await seen(card(veille, 'Yaourts')); const avant = await veille.locator('.n.due').count(); await veille.clock.setFixedTime(new Date(Date.now() + 864e5)); await veille.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok('passe en alerte au changement de jour, Carnet ouvert', avant === 0 && await seen(veille.locator('.n.due', { hasText: 'Yaourts' }))); await VEILLE.close();
  await fiche(pc, 'Yaourts', ''); ok('date effacée partout', await gone(card(ph, 'Yaourts').locator('.exp')) && await premier(pc) !== 'Yaourts');
  await pc.click('[data-a=settings]'); await pc.click('.sh [data-a=import]'); await pc.fill('#f-raw', copie); await pc.click('[data-a=doimport]'); ok('la restauration rend la date', await seen(ph.locator('.n.due', { hasText: 'Yaourts' })));
  await pc.click('[data-a=settings]'); await pc.click('.sh [data-a=import]'); await pc.fill('#f-raw', JSON.stringify(JSON.parse(copie).map(({ expires: _, ...n }) => n))); await pc.click('[data-a=doimport]'); ok('une sauvegarde sans date l’efface', await gone(card(ph, 'Yaourts').locator('.exp')));
  await card(pc, 'Yaourts').locator('[data-a=del]').click(); await pc.click('[data-a=delYes]'); await gone(card(ph, 'Yaourts')); await synced(pc);

  // Vérification de la session qui traîne : jamais d'écran blanc
  await pc.route(/:9099/, async r => { await new Promise(x => setTimeout(x, 7000)); await r.continue().catch(() => {}); });
  await pc.reload(); ok('session lente : ouverture annoncée', await seen(pc.locator('.wait', { hasText: 'Ouverture de Carnet' }))); ok('session lente : « Réessayer » proposé', await seen(pc.locator('.wait [data-a=again]'))); await shot(pc, 'attente');
  ok('session lente : les notes arrivent ensuite', await seen(card(pc, 'Étagère')) && await pc.locator('.wait').count() === 0); await pc.unroute(/:9099/); await synced(pc);

  // Tags et arborescence
  const heads = p => p.locator('.list h2').allInnerTexts(), rows = async p => (await p.locator('.bt').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join(', ');
  await pc.selectOption('#sort', 'tag'); ok('liste groupée par tag', (await heads(pc)).join() === '#bois-clair,#cuisine,#maison,Sans tag' && await card(pc, 'Étagère').count() === 2); await shot(pc, 'par-tag');
  await pc.click('[data-a=view][data-k=tree]'); ok('arbre replié', await rows(pc) === 'bois-clair 1, cuisine 2, maison 1, Sans tag 3' && await pc.locator('.n').count() === 0);
  await pc.click('.br [data-a=retag][data-k=bois-clair]'); await pc.fill('#f-nt', 'cuisine'); ok('réunion signalée', await pc.locator('#merge').isVisible());
  await pc.fill('#f-nt', 'Maison/Bois Clair'); ok('déplacement sans réunion', await pc.locator('#merge').isHidden()); await shot(pc, 'renommer'); await pc.press('#f-nt', 'Enter');
  ok('tag déplacé sur le téléphone', await seen(card(ph, 'Étagère').filter({ hasText: '#maison/bois-clair' }))); ok('branche dépliée après déplacement', await seen(pc.locator('.sub .bt', { hasText: 'bois-clair' })));
  await pc.click('.toast button'); ok('déplacement annulé partout', await seen(card(ph, 'Étagère').locator('[data-k="bois-clair"]')) && await seen(pc.locator('.list > .br', { hasText: 'bois-clair' })));
  await pc.fill('#new', 'Tarte aux pommes #cuisine/desserts'); await pc.press('#new', 'Enter'); ok('note ajoutée visible dans l’arbre', await seen(card(pc, 'Tarte')) && (await rows(pc)).startsWith('bois-clair 1, cuisine 3, desserts 1')); await seen(card(ph, 'Tarte'));
  await ph.click('.chips [data-k=cuisine]'); ok('filtre parent avec ses sous-tags', await ph.locator('.n').count() === 3); await shot(ph, 'filtre'); await ph.click('.chips [data-k=cuisine]');
  await pc.fill('#q', 'etagere'); ok('la recherche déplie l’arbre', await card(pc, 'Étagère').count() === 2); await pc.click('.bt[data-k=maison]'); ok('repli pendant la recherche', await card(pc, 'Étagère').count() === 1); await pc.click('[data-a=clearq]');
  await pc.click('.bt[data-k=maison]'); await shot(pc, 'arbre'); await card(pc, 'Tarte').locator('[data-a=pin]').click(); ok('le focus reste sur la note', await seen(card(pc, 'Tarte').locator('[data-a=pin][aria-pressed=true]:focus')));
  await ph.click('[data-a=view][data-k=tree]'); for (const k of ['cuisine', 'cuisine/desserts', '']) await ph.click(`.bt[data-k="${k}"]`); await shot(ph, 'arbre-tel'); ok('arbre sans débordement', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await ph.emulateMedia({ colorScheme: 'dark' }); await shot(ph, 'arbre-tel-sombre'); await ph.emulateMedia({ colorScheme: 'light' }); await ph.click('[data-a=view][data-k=list]');
  await card(pc, 'Tarte').locator('[data-a=del]').click(); await pc.click('[data-a=delYes]'); await gone(card(ph, 'Tarte')); await synced(pc); await pc.reload(); ok('vue gardée, branches repliées', await seen(pc.locator('.bt')) && await pc.locator('.n').count() === 0);
  ok('aucun nom de tag gardé dans les préférences', !/cuisine|maison/.test(await pc.evaluate(() => JSON.stringify(localStorage)))); await pc.click('[data-a=view][data-k=list]'); await pc.selectOption('#sort', 'title');

  // Ne rien garder
  const PRO = await ctx({ viewport: { width: 1000, height: 700 } }), pro = await PRO.newPage(); await pro.goto(URL_); await login(pro, true); ok('PC pro : notes visibles', await seen(card(pro, 'Ma vidéo')));
  const web2 = await PRO.newPage(); await web2.route('http://page.test/**', r => r.fulfill({ contentType: 'text/html', body: '<title>Vue au bureau</title>x' })); await web2.goto('http://page.test/');
  [pop] = await Promise.all([PRO.waitForEvent('page'), web2.evaluate(c => { (0, eval)(c); }, code.slice(11))]);
  ok('PC pro : favori sans reconnexion', await seen(pop.locator('.sh', { hasText: 'Ajouter à Carnet' }))); await pop.fill('#f-nt', 'bureau'); await Promise.all([pop.waitForEvent('close'), pop.click('.go[data-a=keep]')]);
  ok('PC pro : note et tag reçus partout', await seen(card(ph, 'Vue au bureau').filter({ hasText: '#bureau' })) && await card(pro, 'Vue au bureau').count() === 1);
  const left = await pro.evaluate(async () => ({ dbs: (await indexedDB.databases()).map(d => d.name).filter(n => n.startsWith('firestore/')), ls: JSON.stringify(localStorage) + JSON.stringify(sessionStorage) }));
  await pro.close(); const pro2 = await PRO.newPage(); await pro2.goto(URL_); ok('PC pro : rien gardé après fermeture', await seen(pro2.locator('#login-form')) && left.dbs.length === 0 && !/bureau|vidéo|moi@/.test(left.ls));
  await pro2.goto(URL_ + '?win=1&title=Sans%20onglet&url=https%3A%2F%2Fexemple.org'); ok('favori sans onglet : demande la connexion', await seen(pro2.locator('.err', { hasText: 'Sans onglet' }))); await login(pro2, true); ok('ancien favori : proposé et signalé', await seen(pro2.locator('.sh .err', { hasText: 'ancien' }))); await pro2.click('.go[data-a=keep]'); ok('puis enregistre après accord', await seen(card(ph, 'Sans onglet')));

  // Page isolée (COOP) : elle ne peut pas parler à Carnet, qui s'ouvre normalement
  const iso = await PC.newPage(); await iso.route('**/isolee', r => r.fulfill({ contentType: 'text/html', headers: { 'Cross-Origin-Opener-Policy': 'same-origin' }, body: '<title>Isolee</title>x' })); await iso.goto('http://localhost:4173/isolee');
  [pop] = await Promise.all([PC.waitForEvent('page'), iso.evaluate(c => { (0, eval)(c); }, code.slice(11))]);
  ok('page isolée : Carnet s’ouvre avec un message', await seen(pop.locator('.toast', { hasText: 'bloque le favori' })) && await pop.locator('#new').count() === 1); await pop.close();

  // Dans la page d'un autre site
  const cadre = await PC.newPage(); await cadre.route('**/cadre', r => r.fulfill({ contentType: 'text/html', body: `<iframe src="${URL_}"></iframe>` })); await cadre.goto('http://localhost:4173/cadre');
  ok('refuse de s’ouvrir dans un cadre', await seen(cadre.frameLocator('iframe').locator('.box', { hasText: 'propre onglet' })) && await cadre.frameLocator('iframe').locator('#new, #pw').count() === 0); await cadre.close();

  // Déconnexion
  await pc.click('[data-a=settings]'); await pc.click('[data-a=logout]'); ok('déconnexion', await seen(pc.locator('#login-form'))); await pc.waitForTimeout(500);
  const copies = p => p.evaluate(async () => { const out = []; for (const d of await indexedDB.databases()) if (d.name.startsWith('firestore/')) { const db = await new Promise((r, j) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = j; }); for (const s of db.objectStoreNames) if (/remoteDocuments|documentMutations/.test(s)) out.push(await new Promise(r => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => r(q.result); })); db.close(); } return out; });
  const rest = await copies(pc);
  ok('copie locale effacée', rest.every(x => x === 0)); await login(pc); ok('reconnexion', await seen(card(pc, 'Ma vidéo')));

  // Téléphone perdu : session fermée à distance, deux onglets ouverts
  const LOST = await ctx(), lost = await LOST.newPage(), lost2 = await LOST.newPage(); await lost.goto(URL_); await login(lost); await seen(card(lost, 'Ma vidéo')); await synced(lost); await lost2.goto(URL_); await seen(card(lost2, 'Ma vidéo'));
  ok('copie locale présente avant', (await copies(lost)).some(x => x > 0));
  const admin = body => fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-carnet/accounts:update', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: UID, ...body }) });
  await admin({ disableUser: true }); await lost.reload(); ok('compte désactivé : connexion demandée partout', await seen(lost.locator('#login-form')) && await seen(lost2.locator('#login-form'))); await lost.waitForTimeout(1500);
  ok('compte désactivé : copie locale effacée', (await copies(lost)).every(x => x === 0)); await admin({ disableUser: false }); await login(lost); ok('reconnexion après réactivation', await seen(card(lost, 'Ma vidéo'))); await LOST.close();

  for (const p of [pc, ph]) ok('sans débordement', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await ph.emulateMedia({ colorScheme: 'dark' }); await shot(ph, 'tel-sombre');
  const m = await pc.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json()); ok('manifest : partage', m.share_target.params.text === 'text' && m.icons.length === 3);

  // Mise à jour : une vraie deuxième version remplace la première sur le serveur
  const back = p => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))), bar = p => p.locator('#up .toast'), ver = p => p.locator('#ver').innerText();
  await pro2.reload(); await login(pro2, true); await seen(card(pro2, 'Ma vidéo')); await synced(pro2);
  for (const p of [pc, ph, pro2]) await p.evaluate(() => navigator.serviceWorker.ready);
  await back(pc); await pc.waitForTimeout(1000); ok('même version : aucun message', await ver(pc) === 'dev' && await bar(pc).count() === 0);
  await PH.setOffline(true); await ph.fill('#new', 'Jamais envoyée avant la mise à jour'); await ph.click('.cmp .go'); await seen(card(ph, 'Jamais envoyée'));
  execFileSync('npx', ['vite', 'build', '--mode', 'emu', '--outDir', 'dist-emu'], { stdio: 'ignore', env: { ...process.env, VITE_VERSION: '0.1.1' } });
  await pc.fill('#new', 'Phrase en cours #cui'); await pc.click('[data-a=idea]');
  await back(pc); ok('message au retour dans l’application', await seen(bar(pc), 15000) && await ver(pc) === 'dev' && await pc.inputValue('#new') === 'Phrase en cours #cui'); await shot(pc, 'maj-pc');
  await pc.click('[data-a=later]'); ok('« Plus tard » ferme le message', await bar(pc).count() === 0); await back(pc); ok('puis il revient', await seen(bar(pc)));
  await pc.click('[data-a=update]'); ok('nouvelle version chargée', await seen(pc.locator('#ver', { hasText: '0.1.1' })) && await seen(card(pc, 'Ma vidéo')));
  ok('saisie en cours gardée', await pc.inputValue('#new') === 'Phrase en cours #cui' && await pc.getAttribute('[data-a=idea]', 'aria-pressed') === 'true'); await pc.waitForTimeout(1000); ok('plus de message ensuite', await bar(pc).count() === 0);
  const neuf = await PC.newPage(); await neuf.goto(URL_); await seen(card(neuf, 'Ma vidéo')); await neuf.waitForTimeout(500); ok('nouvel onglet à jour, sans message', await ver(neuf) === '0.1.1' && await bar(neuf).count() === 0 && await neuf.inputValue('#new') === ''); await neuf.close();
  await PH.setOffline(false); await ph.reload(); ok('message à l’ouverture sur le téléphone', await seen(bar(ph), 15000)); await shot(ph, 'maj-tel');
  await PH.setOffline(true); await ph.fill('#new', 'Deuxième en attente'); await ph.click('.cmp .go'); await seen(card(ph, 'Deuxième')); await ph.click('[data-a=update]');
  ok('mise à jour hors connexion, note en attente gardée', await seen(ph.locator('#ver', { hasText: '0.1.1' })) && await seen(card(ph, 'Deuxième en attente')));
  await PH.setOffline(false); ok('notes en attente envoyées ensuite', await seen(card(pc, 'Deuxième en attente'), 20000) && await seen(card(pc, 'Jamais envoyée'), 20000));
  await back(pro2); ok('PC pro : reconnexion annoncée', await seen(bar(pro2).filter({ hasText: 'reconnecter' }), 15000));
  await PRO.setOffline(true); await pro2.fill('#new', 'Seulement en mémoire'); await pro2.click('.cmp .go'); await pro2.click('[data-a=update]'); ok('PC pro : refuse tant qu’une note n’est pas envoyée', await seen(pro2.locator('#tz .toast', { hasText: 'Synchronisé' })) && await ver(pro2) === 'dev' && await card(pro2, 'Seulement').count() === 1);
  await PRO.setOffline(false); ok('PC pro : note envoyée', await seen(card(pc, 'Seulement en mémoire'), 20000)); await synced(pro2); await pro2.fill('#new', 'Brouillon pro'); await pro2.click('[data-a=update]'); await login(pro2, true); ok('PC pro : à jour, saisie gardée', await seen(card(pro2, 'Seulement')) && await ver(pro2) === '0.1.1' && await pro2.inputValue('#new') === 'Brouillon pro');
} catch (e) { console.error(e); bad++; }
await b.close(); process.kill(-srv.pid);
console.log('erreurs console', errs, 'échecs', bad);
process.exit(bad || errs.length ? 1 : 0);
