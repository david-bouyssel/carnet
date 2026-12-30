import { describe, expect, it } from 'vitest';
import { readConfig } from '../firebase-config.mjs';
import { bookmarklet, fromParams } from '../src/capture';
import { dump, restore } from '../src/backup';
import { plan, read, write } from '../src/bookmarks';
import { byTag, clean, cleanTag, due, expiry, group, merges, month, parse, perDay, retag, safe, select, shift, spell, tree, type Branch, type Note } from '../src/model';

const p = (o: Record<string, string>) => fromParams(new URLSearchParams(o));
const n = (o: Partial<Note>): Note => ({ id: 'x', type: 'note', title: '', text: '', url: '', tags: [], pinned: false, createdAt: 0, updatedAt: 0, ...o });
const all = { q: '', type: '' as const, tag: '', sort: 'recent' as const };

describe('saisie', () => {
  it('range une adresse seule dans les liens', () => {
    expect(parse('https://a.fr/x #Dev', false)).toMatchObject({ type: 'lien', url: 'https://a.fr/x', title: 'a.fr', tags: ['dev'] });
    expect(parse('a.fr/x', false).url).toBe('https://a.fr/x');
  });
  it('garde un texte avec lien comme note', () => expect(parse('voir https://a.fr', false)).toMatchObject({ type: 'note', url: '' }));
  it('ne prend pas une ancre d’adresse pour un tag', () => expect(parse('https://a.fr/x#partie', false)).toMatchObject({ url: 'https://a.fr/x#partie', tags: [] }));
  it('respecte Idée et les accents des tags', () => expect(parse('Un truc #été\nsuite', true)).toMatchObject({ type: 'idee', title: 'Un truc', text: 'suite', tags: ['été'] }));
  it('nettoie un tag', () => expect(cleanTag(' #Mon Tag ! ')).toBe('mon-tag'));
  it('accepte les sous-tags', () => {
    expect(cleanTag('#Cuisine / Mes desserts !')).toBe('cuisine/mes-desserts'); expect(cleanTag('/a//b/')).toBe('a/b'); expect(cleanTag(' / ')).toBe('');
    expect(parse('Tarte #Cuisine/Desserts #vite', false)).toMatchObject({ title: 'Tarte', tags: ['cuisine/desserts', 'vite'] });
  });
  it('refuse les liens dangereux', () => { expect(safe('javascript:alert(1)')).toBe(''); expect(safe('data:text/html,x')).toBe(''); });
});
describe('partage', () => {
  it('Android : lien dans text', () => expect(p({ title: 'Ma page', text: 'https://a.fr/x' })).toMatchObject({ type: 'lien', title: 'Ma page', text: '', url: 'https://a.fr/x' }));
  it('Android : texte et lien mêlés, sans titre', () => expect(p({ text: 'À lire https://a.fr/x' })).toMatchObject({ title: 'À lire', text: '', url: 'https://a.fr/x' }));
  it('Android : ponctuation après le lien', () => expect(p({ text: 'Vu (https://a.fr/x).' })!.url).toBe('https://a.fr/x'));
  it('garde les parenthèses d’une adresse', () => expect(p({ text: 'https://fr.wikipedia.org/wiki/A_(b)' })!.url).toBe('https://fr.wikipedia.org/wiki/A_(b)'));
  it('Android : lien dans title', () => expect(p({ title: 'https://a.fr/x' })).toMatchObject({ title: 'a.fr', url: 'https://a.fr/x' }));
  it('Android : texte simple', () => expect(p({ text: 'Une phrase' })).toMatchObject({ type: 'note', title: 'Une phrase', text: '' }));
  it('favori : la sélection reste du texte', () => expect(p({ win: '1', title: 'T', url: 'https://a.fr', text: 'voir https://b.fr' })).toMatchObject({ url: 'https://a.fr/', text: 'voir https://b.fr' }));
  it('rien à enregistrer', () => { expect(p({})).toBeNull(); expect(p({ win: '1' })).toBeNull(); });
  it('le code du favori est valide', () => expect(() => new Function(bookmarklet('https://a.fr/carnet/').slice(11))).not.toThrow());
  it('le favori n’ouvre qu’une adresse sans contenu', () => {
    let url = '';
    new Function('document', 'location', 'getSelection', 'window', 'addEventListener', bookmarklet('https://a.fr/carnet/').slice(11))({ title: 'Secret' }, { href: 'https://b.fr/?jeton=1' }, () => 'choisi', { open: (u: string) => { url = u; return {}; } }, () => {});
    expect(url).toBe('https://a.fr/carnet/?win=1');
  });
});
describe('recherche et tri', () => {
  const L = [n({ id: 'a', title: 'Étagère', createdAt: 1, updatedAt: 9, tags: ['maison'] }), n({ id: 'b', type: 'lien', title: 'banane', url: 'https://z.fr', createdAt: 3, updatedAt: 3 }), n({ id: 'c', type: 'idee', title: 'Zoo', createdAt: 2, updatedAt: 2, pinned: true }), n({ id: 'd', type: 'lien', title: 'Citron', url: 'https://www.b.fr', createdAt: 4, updatedAt: 4 })];
  const ids = (f: object) => select(L, { ...all, ...f }).map(x => x.id).join('');
  it('ignore accents et casse', () => { expect(ids({ q: 'ETAG' })).toBe('a'); expect(ids({ q: '#maison etag' })).toBe('a'); expect(ids({ q: 'rien' })).toBe(''); });
  it('filtre', () => { expect(ids({ type: 'lien' })).toBe('db'); expect(ids({ tag: 'maison' })).toBe('a'); });
  it('trie, épingles en haut', () => {
    expect(ids({})).toBe('cdba'); expect(ids({ sort: 'old' })).toBe('cabd'); expect(ids({ sort: 'edited' })).toBe('cadb');
    expect(ids({ sort: 'title' })).toBe('cbda'); expect(ids({ sort: 'type' })).toBe('cdba'); expect(ids({ sort: 'site' })).toBe('cdba');
  });
  it('groupe par jour', () => {
    const now = new Date(2026, 11, 28, 10), at = (d: number, h = 9) => n({ createdAt: +new Date(2026, 11, d, h) });
    expect([28, 27, 24, 2].map(d => group(at(d), 'recent', now))).toEqual(['Aujourd’hui', 'Hier', 'Ces derniers jours', 'Décembre 2026']);
  });
});
describe('expiration', () => {
  const day = '2026-12-29', L = [n({ id: 'a', title: 'Z', createdAt: 1, expires: '2026-12-29' }), n({ id: 'b', title: 'B', createdAt: 2, pinned: true }), n({ id: 'c', title: 'A', createdAt: 3, expires: '2026-12-30' }), n({ id: 'd', title: 'Y', createdAt: 4, expires: '2020-01-01' }), n({ id: 'e', title: 'C', createdAt: 5, expires: '' })];
  const ids = (sort: any, l = L) => select(l, { ...all, sort }, day).map(x => x.id).join('');
  it('le jour même et avant, jamais sans date', () => expect(L.map(x => due(x, day))).toEqual([true, false, false, true, false]));
  it('met les expirées en tête de chaque tri, avant les épingles', () => {
    expect(ids('recent')).toBe('dabec'); expect(ids('old')).toBe('adbce'); expect(ids('title')).toBe('dabce');
    for (const s of ['edited', 'type', 'site', 'tag']) expect(new Set(ids(s).slice(0, 2))).toEqual(new Set('ad'));
  });
  it('reprend sa place quand la date est repoussée', () => expect(ids('recent', L.map(x => x.id === 'a' ? { ...x, expires: '2027-01-15' } : x))).toBe('dbeca'));
  it('groupe et libellé', () => {
    const now = new Date(2026, 11, 29, 0, 1);
    expect(L.map(x => group(x, 'title', now))).toEqual(['Expiré', 'Épinglé', 'De A à Z', 'Expiré', 'De A à Z']);
    expect(L.map(x => expiry(x, day))).toEqual(['Expire aujourd’hui', '', 'Expire le 30 déc.', 'Expiré depuis le 1 janv. 2020', '']);
  });
  it('écarte une date impossible, garde l’absence de date', () => {
    const at = (expires?: unknown) => clean('x', { type: 'note', title: 'x', expires })!;
    for (const v of ['2026-02-30', '2026-13-01', 'demain', '26-1-1']) expect(at(v).expires).toBe('');
    expect('expires' in at()).toBe(false); expect('expires' in at(5)).toBe(false); expect(at('2028-02-29').expires).toBe('2028-02-29');
  });
  it('la sauvegarde garde la date', () => { const x = n({ id: 'abc', title: 'T', createdAt: 1000, updatedAt: 2000, expires: day }); expect(restore(dump([x]))).toEqual([x]); });
});
describe('calendrier', () => {
  it('commence le lundi et connaît la longueur des mois', () => {
    const m = (d: string) => { const { lead, days } = month(d); return [lead, days.length, days[0], days.at(-1)]; };
    expect(m('2026-12-30')).toEqual([1, 31, '2026-12-01', '2026-12-31']);
    expect(m('2028-02-29')).toEqual([1, 29, '2028-02-01', '2028-02-29']);
    expect(m('2026-02-10')).toEqual([6, 28, '2026-02-01', '2026-02-28']);
    expect(m('2027-02-10')[0]).toBe(0);
  });
  it('change de mois et d’année, sans déborder', () => {
    expect([shift('2026-12-31', 1), shift('2027-01-31', -1), shift('2027-01-31', 1)]).toEqual(['2027-01-01', '2026-12-01', '2027-02-01']);
    expect([shift('9999-12-05', 1), shift('0001-01-05', -1)]).toEqual(['9999-12-05', '0001-01-05']);
  });
  it('compte par jour, sans les notes sans date', () => expect([...perDay([n({ expires: '2026-12-30' }), n({ expires: '2026-12-30' }), n({ expires: '2027-01-02' }), n({ expires: '' }), n({})])]).toEqual([['2026-12-30', 2], ['2027-01-02', 1]]));
  it('écrit le jour, même en l’an 26', () => { expect(spell('2026-12-30', { weekday: 'long', day: 'numeric', month: 'long' })).toBe('mercredi 30 décembre'); expect(spell('0026-01-01', { year: 'numeric' })).toBe('26'); });
});
describe('tags imbriqués', () => {
  const L = [n({ id: 'a', tags: ['cuisine/desserts', 'cuisine'] }), n({ id: 'b', tags: ['cuisine/plats', 'maison'] }), n({ id: 'c', tags: ['cuisine-rapide'] }), n({ id: 'd' }), n({ id: 'e', tags: ['voyage/été/plage'] })];
  const draw = (l: Branch[]): string => l.map(b => `${b.name}${b.count}[${b.notes.map(x => x.id).join('')}](${draw(b.kids)})`).join(' ');
  it('le filtre prend les sous-tags, pas les noms voisins', () => expect(select(L, { ...all, tag: 'cuisine' }).map(x => x.id).join('')).toBe('ab'));
  it('forme l’arbre et compte chaque note une fois', () => {
    expect(draw(tree(L))).toBe('cuisine2[a](desserts1[a]() plats1[b]()) cuisine-rapide1[c]() maison1[b]() voyage1[](été1[](plage1[e]())) 1[d]()');
    expect(tree([])).toEqual([]);
  });
  it('groupe par tag, sans section vide', () => {
    expect(byTag(L).map(b => b.path)).toEqual(['cuisine', 'cuisine/desserts', 'cuisine/plats', 'cuisine-rapide', 'maison', 'voyage/été/plage', '']);
    expect(byTag(select(L, { ...all, tag: 'cuisine' }), 'cuisine').map(b => b.path)).toEqual(['cuisine', 'cuisine/desserts', 'cuisine/plats']);
  });
  it('renomme avec les sous-tags, sans toucher au reste', () => {
    const tags = (from: string, to: string) => retag(L, from, to).map(x => x.id + ':' + x.tags).join(' ');
    expect(tags('cuisine', 'miam')).toBe('a:miam/desserts,miam b:miam/plats,maison');
    expect(tags('cuisine/desserts', 'cuisine')).toBe('a:cuisine');
    expect(tags('maison', 'maison/salon')).toBe('b:cuisine/plats,maison/salon');
    expect(L[0].tags).toEqual(['cuisine/desserts', 'cuisine']);
  });
  it('signale une réunion de tags', () => {
    expect(merges(L, 'maison', 'cuisine')).toBe(true); expect(merges(L, 'cuisine', 'cuisine/desserts')).toBe(false);
    expect(merges(L, 'voyage/été', 'voyage')).toBe(false); expect(merges(L, 'maison', 'cui')).toBe(false); expect(merges(L, 'maison', '')).toBe(false);
  });
});
describe('sauvegarde', () => {
  it('fait l’aller-retour', () => { const x = n({ id: 'abc', title: 'T', tags: ['a', 'b/c'], createdAt: 1000, updatedAt: 2000 }); expect(restore(dump([x]))).toEqual([x]); });
  it('refuse un contenu invalide', () => { for (const s of ['', '{}', 'x']) expect(() => restore(s)).toThrow('valide'); expect(() => restore('[1,{"type":"constructor","title":"x"}]')).toThrow('Aucune'); });
  it('une date aberrante ne bloque pas l’export', () => { for (const v of ['1e300', '-9e15', '"zzz"']) expect(() => dump(restore(`[{"type":"note","title":"x","createdAt":${v},"updatedAt":${v}}]`))).not.toThrow(); });
  it('neutralise lien et identifiant douteux', () => { const [x] = restore('[{"id":"../a","type":"lien","title":"x","url":"javascript:1"}]'); expect(x.url).toBe(''); expect(x.id).toMatch(/^[a-z0-9]+$/); });
});
describe('favoris du navigateur', () => {
  // Tel que Firefox l'écrit : menu à la racine, puis barre personnelle et autres favoris, avec TAGS.
  const FF = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- <DT><A HREF="https://commentaire.fr">non</A> -->
<TITLE>Bookmarks</TITLE><H1>Menu des marque-pages</H1>
<DL><p>
    <DT><A HREF="https://a.fr/?x=1&amp;y=2" ADD_DATE="1700000000" ICON="data:image/png;base64,AA>BB" TAGS="Lent,À lire">A &amp; &lt;b&gt;B&lt;/b&gt; &#39;c&#39;</A>
    <HR>    <DT><A HREF="place:sort=8">Les plus visités</A>
    <DT><A HREF="javascript:alert(1)">+ Carnet</A>
    <DT><H3 ADD_DATE="1" PERSONAL_TOOLBAR_FOLDER="true">Barre personnelle</H3>
    <DL><p>
        <DT><A HREF="https://barre.fr/">Barre</A>
        <DT><H3>Cuisine</H3>
        <DL><p>
            <DT><H3>Mes desserts / CI</H3>
            <DL><p>
                <DT><A HREF="https://t.fr/" ADD_DATE="1600000000">Tarte</A>
            </DL><p>
            <DT><A HREF="https://a.fr/?x=1&amp;y=2" ADD_DATE="1650000000">Autre titre</A>
        </DL><p>
        <DT><A HREF="https://fin.fr/">Fin</A>
    </DL><p>
    <DT><H3 UNFILED_BOOKMARKS_FOLDER="true">Autres marque-pages</H3>
    <DL><p><DT><H3>★</H3><DL><p><DT><A HREF="https://etoile.fr/">E</A></DL><p></DL><p>
</DL>`;
  it('lit dossiers, tags et dates', () => {
    const { marks, skipped } = read(FF); expect(skipped).toBe(2);
    expect(marks.map(m => `${m.url} ${m.tags}`)).toEqual(['https://a.fr/?x=1&y=2 lent,à-lire,cuisine', 'https://barre.fr/ ', 'https://t.fr/ cuisine/mes-desserts-ci', 'https://fin.fr/ ', 'https://etoile.fr/ ']);
    expect(marks[0]).toMatchObject({ title: "A & <b>B</b> 'c'", createdAt: 1650000000000 }); expect(marks[1].createdAt).toBe(0);
  });
  it('lit un fichier Chrome en CRLF et des dates en microsecondes', () => {
    const { marks } = read('<!DOCTYPE NETSCAPE-Bookmark-file-1>\r\n<DL><p>\r\n<DT><H3 LAST_MODIFIED="0" PERSONAL_TOOLBAR_FOLDER="true">Barre de favoris</H3>\r\n<DL><p>\r\n<DT><H3>Dev</H3>\r\n<DL><p>\r\n<DT><A HREF="http://x.fr/" ADD_DATE="1700000000000000">X</A>\r\n</DL><p>\r\n</DL><p>\r\n</DL><p>');
    expect(marks).toEqual([{ url: 'http://x.fr/', title: 'X', tags: ['dev'], createdAt: 1700000000000 }]);
  });
  it('refuse un autre fichier', () => { expect(() => read('[]')).toThrow('Firefox ou Chrome'); expect(() => read('<DL><p></DL>')).toThrow('Aucun lien'); });
  it('complète un lien connu sans rien perdre, et ne change rien la deuxième fois', () => {
    const old = n({ id: 'k', type: 'lien', title: 'Mon titre', text: 'gardé', url: 'https://a.fr/?x=1&y=2', tags: ['perso', 'lent'], createdAt: 5 }), { marks } = read(FF), p = plan(marks, [old], 99);
    expect(p.grow).toEqual([{ id: 'k', tags: ['à-lire', 'cuisine'] }]); expect(p.add).toHaveLength(4); expect(p.add[0]).toMatchObject({ type: 'lien', createdAt: 99, updatedAt: 99 }); expect(p.add[1].createdAt).toBe(1600000000000);
    expect(plan(marks, [{ ...old, tags: [...old.tags, ...p.grow[0].tags] }, ...p.add])).toMatchObject({ add: [], grow: [], same: 5 });
  });
  it('n’exporte que les liens, et l’aller-retour garde tout', () => {
    const l = [n({ id: 'a', type: 'lien', title: 'A "x" <i> & \'y\'', url: 'https://a.fr/?q=%22&b=1', tags: ['cuisine/desserts', 'vite'], createdAt: 1700000000000 }), n({ id: 'b', type: 'lien', url: 'https://b.fr/', createdAt: 1600000000000 })];
    const html = write([...l, n({ id: 'c', type: 'idee', title: 'Secret' }), n({ id: 'd', title: 'Privé', text: 'https://p.fr' })]);
    expect(html).not.toMatch(/Secret|Privé|p\.fr|<i>/); expect(html.match(/a\.fr/g)).toHaveLength(2);
    expect(read(html).marks.map(({ url, title, tags, createdAt }) => ({ url, title, tags, createdAt }))).toEqual([
      { url: l[0].url, title: l[0].title, tags: l[0].tags, createdAt: l[0].createdAt }, { url: 'https://b.fr/', title: 'b.fr', tags: [], createdAt: 1600000000000 }]);
  });
  it('lit vite un gros fichier', () => { const t = Date.now(); expect(read('<DL>' + Array.from({ length: 20000 }, (_, i) => `<DT><A HREF="https://a.fr/${i}" ICON="data:${'A'.repeat(500)}">${i}</A>`).join('\n') + '</DL>').marks).toHaveLength(20000); expect(Date.now() - t).toBeLessThan(3000); });
});

describe('config Firebase', () => {
  const ok = { apiKey: 'AIza_x-1', authDomain: 'p-1.firebaseapp.com', projectId: 'p-1', appId: '1:2:web:3' };
  it('lit le bloc copié de la console', () => expect(readConfig(`// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIza_x-1",
  authDomain: "p-1.firebaseapp.com",
  projectId: "p-1",
  storageBucket: "p-1.firebasestorage.app",
  messagingSenderId: "2",
  appId: "1:2:web:3"
};`)).toEqual(ok));
  it('lit aussi du JSON', () => expect(readConfig(JSON.stringify(ok))).toEqual(ok));
  it('vide : pas de config', () => { expect(readConfig(undefined)).toBeNull(); expect(readConfig(' \n')).toBeNull(); });
  it('incomplète ou fausse : refusée', () => { expect(() => readConfig('{"apiKey":"x"}')).toThrow(/authDomain, projectId, appId/); expect(() => readConfig(JSON.stringify({ ...ok, projectId: 'a b' }))).toThrow(/projectId/); expect(() => readConfig(JSON.stringify({ ...ok, apiKey: 'AIzaSyCg••••' }))).toThrow(/masqués/); });
});
