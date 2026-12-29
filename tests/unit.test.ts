import { describe, expect, it } from 'vitest';
import { bookmarklet, fromParams } from '../src/capture';
import { dump, restore } from '../src/backup';
import { byTag, cleanTag, group, merges, parse, retag, safe, select, tree, type Branch, type Note } from '../src/model';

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
