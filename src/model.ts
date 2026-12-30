export type Kind = 'lien' | 'idee' | 'note';
export interface Note {
  id: string; type: Kind; title: string; text: string; url: string;
  tags: string[]; pinned: boolean; createdAt: number; updatedAt: number;
  /** Jour d'expiration, AAAA-MM-JJ. Absent : jamais défini. Vide : effacé (à écrire, sinon la base garde l'ancien). */
  expires?: string;
}
export const KIND: Record<Kind, string> = { lien: 'Lien', idee: 'Idée', note: 'Note' };
export const KINDS: Record<Kind, string> = { lien: 'Liens', idee: 'Idées', note: 'Notes' };
export const SORT = { recent: 'Récentes', old: 'Anciennes', edited: 'Modifiées', title: 'Titre A–Z', type: 'Type', site: 'Site', tag: 'Tag' };
export type Sort = keyof typeof SORT;

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(36).padStart(2, '0')).join('');

/* Liens : http(s) seulement */
export const safe = (u: string) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const asUrl = (s: string) => /^https?:\/\/\S+$/i.test(s) ? safe(s)
  : /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(s) ? safe('https://' + s) : '';

export const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();
/** « / » sépare un tag de son sous-tag : cuisine/desserts. */
export const cleanTag = (s: string) => s.trim().replace(/^#+/, '').split('/').map(p => p.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '')).filter(Boolean).join('/').toLowerCase();
/** Vrai pour le tag lui-même et tous ses sous-tags. */
export const under = (t: string, tag: string) => t === tag || t.startsWith(tag + '/');
/** cuisine/desserts → cuisine, cuisine/desserts. */
export const lineage = (t: string) => t.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'));

/** Le jour local, AAAA-MM-JJ : se compare comme du texte. */
export const today = (d = new Date()) => `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && new Date(s + 'T00:00:00Z').getTime() > -Infinity && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);
/** Vrai dès le jour d'expiration. */
export const due = (n: Note, day = today()) => !!n.expires && n.expires <= day;
/** Un jour AAAA-MM-JJ en date locale. Le détour par 2000 évite que Date lise l'an 26 comme 1926. */
const dateOf = (day: string) => { const [y, m, d] = day.split('-').map(Number), t = new Date(2000, m - 1, d); t.setFullYear(y); return t; };
export const spell = (day: string, o: Intl.DateTimeFormatOptions) => dateOf(day).toLocaleDateString('fr-FR', o);
export const expiry = (n: Note, day = today()) => {
  if (!n.expires) return '';
  if (n.expires === day) return 'Expire aujourd’hui';
  return (n.expires < day ? 'Expiré depuis le ' : 'Expire le ') + spell(n.expires, { day: 'numeric', month: 'short', ...(n.expires.slice(0, 4) !== day.slice(0, 4) && { year: 'numeric' }) });
};

/* Calendrier des expirations */
/** Les jours du mois qui contient `day`, et le nombre de cases vides avant le 1er (semaine du lundi au dimanche). */
export function month(day: string) {
  const first = dateOf(day.slice(0, 8) + '01'), last = new Date(first); last.setMonth(last.getMonth() + 1, 0);
  return { lead: (first.getDay() + 6) % 7, days: Array.from({ length: last.getDate() }, (_, i) => day.slice(0, 8) + String(i + 1).padStart(2, '0')) };
}
/** Le 1er d'un autre mois. Reste dans les années à quatre chiffres. */
export function shift(day: string, by: number) {
  const t = dateOf(day.slice(0, 8) + '01'); t.setMonth(t.getMonth() + by);
  return t.getFullYear() < 1 || t.getFullYear() > 9999 ? day : today(t);
}
/** Combien de notes expirent chaque jour. */
export const perDay = (notes: Note[]) => {
  const count = new Map<string, number>();
  for (const { expires: e } of notes) if (e) count.set(e, (count.get(e) || 0) + 1);
  return count;
};

/** Lit la saisie : une adresse seule devient un lien, #mot devient un tag. */
export function parse(raw: string, idea: boolean) {
  const tags: string[] = [];
  const s = raw.replace(/(^|\s)#([\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/gu, (_, a: string, t: string) => {
    t = t.toLowerCase(); if (!tags.includes(t)) tags.push(t); return a;
  }).trim();
  const url = asUrl(s);
  if (url && !idea) return { type: 'lien' as Kind, title: host(url), text: '', url, tags };
  const [first, ...rest] = s.split('\n');
  return { type: (idea ? 'idee' : 'note') as Kind, title: first.trim(), text: rest.join('\n').trim(), url: '', tags };
}

/** Remet en forme une note venue de l'extérieur (base, sauvegarde, autre fenêtre). */
export function clean(id: string, d: any): Note | null {
  if (!d || typeof d !== 'object' || !Object.hasOwn(KIND, d.type)) return null;
  const str = (v: unknown) => typeof v === 'string' ? v : '';
  // 8,64e15 ms : au-delà, Date est invalide et ferait échouer l'export.
  const time = (v: unknown) => typeof v === 'number' && Math.abs(v) <= 8.64e15 ? v : typeof v === 'string' ? Date.parse(v) || 0 : 0;
  const createdAt = time(d.createdAt) || Date.now();
  const n: Note = {
    id, type: d.type, title: str(d.title), text: str(d.text), url: safe(str(d.url)),
    tags: Array.isArray(d.tags) ? [...new Set<string>(d.tags.map((t: unknown) => cleanTag(str(t))).filter(Boolean))] : [],
    pinned: d.pinned === true, createdAt, updatedAt: time(d.updatedAt) || createdAt,
    ...(typeof d.expires === 'string' && { expires: isDay(d.expires) ? d.expires : '' }),
  };
  return n.title || n.text || n.url ? n : null;
}

/* Recherche et tri */
export interface Filter { q: string; type: Kind | ''; tag: string; sort: Sort }
const alpha = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base', numeric: true });
export const label = (n: Note) => n.title || host(n.url) || n.text;
const order = Object.keys(KIND);
const recent = (a: Note, b: Note) => b.createdAt - a.createdAt;
const CMP: Record<Sort, (a: Note, b: Note) => number> = {
  recent,
  old: (a, b) => a.createdAt - b.createdAt,
  edited: (a, b) => b.updatedAt - a.updatedAt,
  title: (a, b) => alpha(label(a), label(b)),
  type: (a, b) => order.indexOf(a.type) - order.indexOf(b.type) || recent(a, b),
  site: (a, b) => +!host(a.url) - +!host(b.url) || alpha(host(a.url), host(b.url)) || recent(a, b),
  tag: recent, // les sections viennent de byTag
};
/** Les notes expirées d'abord, puis les épinglées, quel que soit le tri. */
export function select(all: Note[], f: Filter, day = today()) {
  const words = norm(f.q).split(/\s+/).filter(Boolean);
  return all.filter(n => (!f.type || n.type === f.type) && (!f.tag || n.tags.some(t => under(t, f.tag)))
    && (!words.length || (h => words.every(w => h.includes(w)))(norm([n.title, n.text, n.url, ...n.tags.map(t => '#' + t)].join(' ')))))
    .sort((a, b) => +due(b, day) - +due(a, day) || +b.pinned - +a.pinned || CMP[f.sort](a, b));
}

/* Tags imbriqués */
export interface Branch { path: string; name: string; notes: Note[]; kids: Branch[]; /** Notes de la branche et de ses sous-tags, chacune comptée une fois. */ count: number }
/** Range les notes par tag, dans l'ordre reçu. Le chemin vide regroupe celles qui n'en ont pas. */
export function tree(notes: Note[]): Branch[] {
  const make = (path: string): Branch => ({ path, name: path.split('/').pop()!, notes: [], kids: [], count: 0 });
  const top = make(''), none = make(''), all = new Map<string, Branch>();
  for (const n of notes) {
    if (!n.tags.length) { none.notes.push(n); none.count++; continue; }
    const seen = new Set<string>();
    for (const t of n.tags) {
      let up = top;
      for (const p of lineage(t)) {
        let b = all.get(p);
        if (!b) { all.set(p, b = make(p)); up.kids.push(b); }
        if (!seen.has(p)) { seen.add(p); b.count++; }
        up = b;
      }
      up.notes.push(n);
    }
  }
  for (const b of [top, ...all.values()]) b.kids.sort((x, y) => alpha(x.name, y.name));
  return none.count ? [...top.kids, none] : top.kids;
}
/** L'arbre mis à plat : une section par tag qui porte des notes, limitée au tag filtré. */
export function byTag(notes: Note[], tag = ''): Branch[] {
  const flat = (l: Branch[]): Branch[] => l.flatMap(b => [b, ...flat(b.kids)]);
  return flat(tree(notes)).filter(b => b.notes.length && (!tag || under(b.path, tag)));
}
/** Renomme ou déplace un tag et ses sous-tags. Rend seulement les notes changées. */
export const retag = (notes: Note[], from: string, to: string) => notes.filter(n => n.tags.some(t => under(t, from)))
  .map(n => ({ ...n, tags: [...new Set(n.tags.map(t => under(t, from) ? to + t.slice(from.length) : t))] }));
/** Vrai si le nouveau nom est déjà pris par d'autres tags : les deux seraient réunis. */
export const merges = (notes: Note[], from: string, to: string) => !!to && notes.some(n => n.tags.some(t => under(t, to) && !under(t, from)));

export function group(n: Note, sort: Sort, now = new Date()) {
  if (due(n, today(now))) return 'Expiré';
  if (n.pinned) return 'Épinglé';
  if (sort === 'title') return 'De A à Z';
  if (sort === 'type') return KINDS[n.type];
  if (sort === 'site') return host(n.url) || 'Sans lien';
  const at = sort === 'edited' ? n.updatedAt : n.createdAt;
  const day = (back: number) => +new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
  if (at >= day(0)) return 'Aujourd’hui';
  if (at >= day(1)) return 'Hier';
  if (at >= day(6)) return 'Ces derniers jours';
  const s = new Date(at).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
}
export const when = (n: Note, sort: Sort) => {
  const t = new Date(sort === 'edited' ? n.updatedAt : n.createdAt), y = new Date(); y.setDate(y.getDate() - 1);
  if ([new Date().toDateString(), y.toDateString()].includes(t.toDateString())) return t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  // Les favoris importés datent souvent d'autres années.
  return t.toLocaleDateString('fr-FR', t.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' });
};
