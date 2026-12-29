import { describe, expect, it } from 'vitest';
import { bookmarklet, fromParams } from '../src/capture';
import { dump, restore } from '../src/backup';
import { cleanTag, group, parse, safe, select, type Note } from '../src/model';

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
describe('sauvegarde', () => {
  it('fait l’aller-retour', () => { const x = n({ id: 'abc', title: 'T', tags: ['a'], createdAt: 1000, updatedAt: 2000 }); expect(restore(dump([x]))).toEqual([x]); });
  it('refuse un contenu invalide', () => { for (const s of ['', '{}', 'x']) expect(() => restore(s)).toThrow('valide'); expect(() => restore('[1,{"type":"constructor","title":"x"}]')).toThrow('Aucune'); });
  it('une date aberrante ne bloque pas l’export', () => { for (const v of ['1e300', '-9e15', '"zzz"']) expect(() => dump(restore(`[{"type":"note","title":"x","createdAt":${v},"updatedAt":${v}}]`))).not.toThrow(); });
  it('neutralise lien et identifiant douteux', () => { const [x] = restore('[{"id":"../a","type":"lien","title":"x","url":"javascript:1"}]'); expect(x.url).toBe(''); expect(x.id).toMatch(/^[a-z0-9]+$/); });
});
