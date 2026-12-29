import { cleanTag, label, newId, safe, select, tree, type Branch, type Note } from './model';

/* Fichier de favoris HTML, le format commun à Firefox et Chrome : des dossiers (H3 puis DL) et des liens (A). */
export interface Mark { url: string; title: string; tags: string[]; /** 0 si le fichier ne la donne pas. */ createdAt: number }
export interface Marks { marks: Mark[]; /** Favoris sans adresse web (javascript:, place:, about:…), laissés de côté. */ skipped: number }

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{1,8}));/gi, (all, dec, hex, name) => {
  if (name) return NAMED[name.toLowerCase()] ?? all;
  const c = dec ? +dec : parseInt(hex, 16);
  return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : all;
});
const stripTags = (s: string) => {
  let prev: string;
  let cur = s;
  do {
    prev = cur;
    cur = cur.replace(/<[^>]*>/g, '');
  } while (cur !== prev);
  return cur;
};
const plain = (s: string) => decode(stripTags(s)).replace(/\s+/g, ' ').trim();
function attrs(s: string) {
  const out: Record<string, string> = {};
  for (const [, k, a, b, c] of s.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) out[k.toLowerCase()] ??= decode(a ?? b ?? c ?? '');
  return out;
}
/** ADD_DATE est en secondes ; certains outils écrivent des milli ou microsecondes. */
function date(s = '') {
  let t = Number(s); if (!(t > 0) || t === Infinity) return 0;
  while (t > 1e11) t /= 1000;
  return Math.min(Math.round(t * 1000), Date.now());
}
// Limites de firestore.rules.
const MAX_URL = 50000, MAX_TAGS = 1000, MAX_TITLE = 5000;
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

/**
 * Lit un fichier de favoris, sans jamais l'afficher ni l'exécuter. Un dossier devient un tag, un sous-dossier
 * un sous-tag. Un lien présent dans plusieurs dossiers donne un seul favori qui a tous les tags.
 */
export function read(html: string): Marks {
  if (!/<!DOCTYPE\s+NETSCAPE-Bookmark-file/i.test(html.slice(0, 2000)) && !/<DL[\s>]/i.test(html)) throw new Error('Ce fichier n’est pas un export de favoris Firefox ou Chrome.');
  const found = new Map<string, Mark>(), path: string[] = [];
  let next = '', skipped = 0;
  for (const [, end, name, raw, text] of html.matchAll(/<!--[^]*?-->|<(\/?)(dl|h3|a)(?=[\s>])((?:[^>"']|"[^"]*"|'[^']*')*)>([^<]*)/gi)) {
    const tag = name?.toLowerCase();
    if (tag === 'dl') { if (end) path.pop(); else path.push(next); next = ''; }
    else if (!tag || end) continue;
    else if (tag === 'h3') {
      const a = attrs(raw);
      // Barre personnelle, Autres favoris : des dossiers du navigateur, pas des tags. Un « / » dans un nom ne crée pas de sous-tag.
      next = 'personal_toolbar_folder' in a || 'unfiled_bookmarks_folder' in a ? '' : cleanTag(plain(text).replace(/\//g, ' '));
    } else {
      const a = attrs(raw), url = safe(a.href || ''), at = date(a.add_date);
      if (!url || url.length > MAX_URL) { skipped++; continue; }
      const folder = path.filter(Boolean).join('/');
      const tags = [...(folder ? [folder] : []), ...(a.tags || '').split(',').map(cleanTag).filter(Boolean)];
      const old = found.get(url);
      if (!old) found.set(url, { url, title: plain(text).slice(0, MAX_TITLE), tags: union(tags, []).slice(0, MAX_TAGS), createdAt: at });
      else {
        old.title ||= plain(text).slice(0, MAX_TITLE); old.tags = union(old.tags, tags).slice(0, MAX_TAGS);
        old.createdAt = Math.min(old.createdAt || at, at || old.createdAt);
      }
    }
  }
  if (!found.size) throw new Error('Aucun lien trouvé dans ce fichier.');
  return { marks: [...found.values()], skipped };
}

export interface Plan { add: Note[]; /** Notes déjà là, avec les seuls tags à leur ajouter. */ grow: { id: string; tags: string[] }[]; same: number }
/** Compare les favoris aux notes : un lien déjà présent garde tout ce qu'il a et gagne seulement des tags. */
export function plan(marks: Mark[], notes: Iterable<Note>, now = Date.now()): Plan {
  const known = new Map<string, Note>(), out: Plan = { add: [], grow: [], same: 0 };
  for (const n of notes) if (n.url && (n.type === 'lien' || !known.has(n.url))) known.set(n.url, n);
  for (const { url, title, tags, createdAt } of marks) {
    const n = known.get(url), at = createdAt || now;
    if (!n) { out.add.push({ id: newId(), type: 'lien', title, text: '', url, tags, pinned: false, createdAt: at, updatedAt: at }); continue; }
    const more = tags.filter(t => !n.tags.includes(t)).slice(0, Math.max(MAX_TAGS - n.tags.length, 0));
    if (more.length) out.grow.push({ id: n.id, tags: more }); else out.same++;
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const links = (notes: Note[]) => select(notes, { q: '', type: 'lien', tag: '', sort: 'title' }).filter(n => n.url);
/** Écrit les liens, et eux seuls. Un lien qui a plusieurs tags est copié dans chacun des dossiers. */
export function write(notes: Note[]) {
  const out: string[] = [];
  const items = (l: Note[], pad: string) => { for (const n of l) out.push(`${pad}<DT><A HREF="${esc(n.url)}" ADD_DATE="${Math.max(Math.floor(n.createdAt / 1000), 0)}">${esc(label(n).replace(/\s+/g, ' '))}</A>`); };
  const folder = (b: Branch, pad: string) => {
    if (!b.path) return items(b.notes, pad); // sans tag : hors de tout dossier
    out.push(`${pad}<DT><H3>${esc(b.name)}</H3>`, `${pad}<DL><p>`);
    for (const k of b.kids) folder(k, pad + '    ');
    items(b.notes, pad + '    ');
    out.push(`${pad}</DL><p>`);
  };
  for (const b of tree(links(notes))) folder(b, '    ');
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${out.join('\n')}
</DL><p>
`;
}
