import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/playwrite-fr-moderne/latin-400.css';
import './style.css';
import * as capture from './capture';
import { dump, restore } from './backup';
import { links, plan, read, write, type Marks, type Plan } from './bookmarks';
import { movedTo } from './config';
import { configured, ephemeral, explain, login, logout, start } from './firebase';
import { asUrl, byTag, clean, cleanTag, due, expiry, group, host, KIND, KINDS, label, lineage, merges, month, newId, parse, perDay, retag, safe, select, shift, SORT, spell, today, tree, under, when, type Branch, type Kind, type Note, type Sort } from './model';
import { connect, sent, settle, type Store } from './notes';
import { version, watch } from './update';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pref = { get: (k: string) => { try { return localStorage.getItem('carnet-' + k) || ''; } catch { return ''; } }, set: (k: string, v: string) => { try { localStorage.setItem('carnet-' + k, v); } catch { /* stockage refusé */ } } };

const PATH = {
  lien: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5"/><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
  idee: '<path d="M9 18h6M10 21h4M8.5 15A6 6 0 1 1 15.500 15c-.7.6-1 1.200-1 2h-5c0-.8-.3-1.400-1-2z"/>',
  note: '<path d="M6 3h9l4 4v14H6zM9.500 11h6M9.500 15h6"/>',
  pin: '<path d="M9 3h6l-1 6 3.500 4h-11L10 9zM12 13v8"/>', edit: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', set: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>',
  off: '<path d="M3 9.500a13 13 0 0 1 5-3M13 6a13 13 0 0 1 8 3.500M6.500 13a8 8 0 0 1 4-2M10 16.500a3 3 0 0 1 4 0M4 3l16 18"/>',
  ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', sync: '<path d="M5 11a7 7 0 0 1 12-4l2 2M19 13a7 7 0 0 1-12 4l-2-2M19 5v4h-4M5 19v-4h4"/>',
  date: '<path d="M5 6h14v14H5zM5 10.500h14M9 3.500V7M15 3.500V7"/>',
  prev: '<path d="M15 5.500L8.500 12l6.500 6.500"/>',
  go: '<path d="M9 5.500l6.500 6.500L9 18.500"/>',
};
const ic = (k: keyof typeof PATH) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATH[k]}</svg>`;

/* État */
type Panel = 'capture' | 'edit' | 'settings' | 'import' | 'bye' | 'retag' | 'del' | 'marks' | 'marked' | 'move';
interface Overlay { k: Panel; n?: Note; back?: Overlay; tag?: string; nt?: string; raw?: string; err?: string; marks?: Marks; file?: string; did?: Plan }
const PAGE = 200;
const S = {
  notes: new Map<string, Note>(), pending: new Set<string>(), deleting: false, cached: true, loaded: false, fresh: new Set<string>(),
  q: '', type: '' as Kind | '', tag: '', sort: (Object.hasOwn(SORT, pref.get('sort')) ? pref.get('sort') : 'recent') as Sort, idea: false, max: PAGE,
  // Branches dépliées, et repliées pendant une recherche. Jamais gardées sur l'appareil : ce sont des noms de tags.
  view: ['tree', 'cal'].includes(pref.get('view')) ? pref.get('view') : 'list', open: new Set<string>(), shut: new Set<string>(),
  day: today(), // jour choisi dans le calendrier
  ov: null as Overlay | null, mail: '', store: null as Store | null, relay: false, tags: [] as string[],
};
// Affiché dans la page d'un autre site, Carnet ne démarre pas (détournement de clic).
const framed = window.top !== window.self;
const taken: capture.Taken = framed ? { note: null, win: false, old: false } : await capture.take();
let cap = taken.note;
const win = taken.win && !!cap;
const theme = (t: string) => { if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
theme(pref.get('theme'));

const root = $('#root'), slot = $('#slot'), tz = $('#tz'), up = $('#up');
$('#ver').textContent = version;

/* Messages */
let tt = 0;
function toast(m: string, b?: string, f?: () => void) {
  clearTimeout(tt);
  tz.innerHTML = `<div class="toast"><span>${esc(m)}</span>${b ? `<button>${esc(b)}</button>` : ''}</div>`;
  if (b) $('button', tz).onclick = () => { tz.innerHTML = ''; f!(); };
  tt = window.setTimeout(() => { tz.innerHTML = ''; }, b ? 7000 : 3500);
}

/* Mise à jour : la page se recharge seulement quand on touche le bouton. */
const DRAFT = 'carnet-saisie';
let stale = false;
function offer() {
  stale = true;
  up.innerHTML = `<div class="toast"><span>Nouvelle version de Carnet.${ephemeral ? ' Il faudra te reconnecter.' : ''}</span><button data-a="update">Mettre à jour</button><button data-a="later" aria-label="Plus tard" title="Plus tard">${ic('x')}</button></div>`;
}
/* Ancienne adresse : tout envoyer, puis ne rien laisser ici avant de continuer à la nouvelle. */
function moving() {
  up.innerHTML = `<div class="toast"><span>Carnet a déménagé.</span><button data-a="move">Continuer</button><button data-a="later" aria-label="Plus tard" title="Plus tard">${ic('x')}</button></div>`;
}
async function move(b: HTMLButtonElement) {
  const wait = (m: string) => { S.ov!.err = m; b.disabled = false; draw(); };
  S.ov!.err = '';
  if (document.querySelector<HTMLTextAreaElement>('#new')?.value.trim()) return wait('Une note est en cours de saisie. Ferme ce panneau, puis enregistre-la ou efface-la.');
  b.disabled = true;
  if (!navigator.onLine || !await sent(8000) || S.pending.size || S.deleting) { if (S.ov?.k === 'move') wait('Des notes ne sont peut-être pas encore envoyées. Attends que « Synchronisé » s’affiche en haut, puis réessaie.'); return; }
  if (S.ov?.k === 'move') await bye(); // panneau fermé entre-temps : on ne déconnecte pas
}
function movedScreen() {
  root.innerHTML = `<div class="login"><div class="box"><h1 class="logo">Carnet</h1><p>Carnet a déménagé. Il n’y a plus de notes gardées à cette adresse sur cet appareil.</p><a class="go" href="${esc(movedTo)}">Ouvrir ${esc(host(movedTo))}</a><div class="hint"><p>À la nouvelle adresse, connecte-toi avec le même compte : tes notes y sont.</p><p>Sur Android, désinstalle cet ancien Carnet, puis installe le nouveau.</p><p>Sur PC, remplace le favori « + Carnet » depuis Réglages → Installer Carnet.</p></div></div></div>`;
}
function update() {
  // Avec « Ne rien garder », les notes pas encore envoyées n'existent que dans cette page.
  if (ephemeral && (S.pending.size || S.deleting || !navigator.onLine)) return toast('Attends que « Synchronisé » s’affiche en haut, puis réessaie');
  const t = document.querySelector<HTMLTextAreaElement>('#new')?.value;
  if (t) try { sessionStorage.setItem(DRAFT, JSON.stringify({ t, idea: S.idea, exp: $<HTMLInputElement>('#new-exp').value })); } catch { return toast('Enregistre d’abord ta note en cours, puis réessaie'); }
  location.reload();
}
/** Remet dans le champ la note qu'on écrivait au moment de la mise à jour. */
function resume() {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); sessionStorage.removeItem(DRAFT);
    if (typeof d?.t !== 'string') return;
    const f = $<HTMLTextAreaElement>('#new'); f.value = d.t; S.idea = !!d.idea; if (d.exp) { dated(true); $<HTMLInputElement>('#new-exp').value = String(d.exp); } grow(f);
  } catch { /* stockage refusé */ }
}

/* Écritures */
const put = (n: Note) => S.store!.put({ ...n, updatedAt: Date.now() });
const remove = (n: Note) => { S.store!.del(n.id); toast('Note supprimée', 'Annuler', () => S.store!.put(n)); };

/* Écran principal */
const linkTo = (u: string, t: string) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
const rich = (s: string) => s.split(/(https?:\/\/[^\s<>"]+)/i).map((p, i) => i % 2 && safe(p) ? linkTo(safe(p), p) : esc(p)).join('');
// « at » distingue les copies d'une note affichée sous plusieurs tags.
const card = (n: Note, at = '') => `<article class="n${S.fresh.has(n.id) ? ' new' : ''}${due(n) ? ' due' : ''}" data-id="${esc(n.id)}" data-at="${esc(at)}"><div class="m">${ic(n.type)}<span>${esc(when(n, S.sort))}</span></div>
<div><h3><button data-a="edit" title="Ouvrir et modifier">${esc(label(n))}</button></h3>${n.url ? `<p>${linkTo(n.url, host(n.url))}</p>` : ''}${n.text ? `<p class="cut">${rich(n.text)}</p>` : ''}
${n.tags.length || n.expires || S.pending.has(n.id) ? `<div class="tg">${n.expires ? `<span class="exp">${esc(expiry(n))}</span>` : ''}${n.tags.map(t => `<button data-a="tag" data-k="${esc(t)}">#${esc(t)}</button>`).join('')}${S.pending.has(n.id) && !navigator.onLine ? '<b>En attente</b>' : ''}</div>` : ''}</div>
<div class="acts"><button class="ib${n.pinned ? ' on' : ''}" data-a="pin" aria-pressed="${n.pinned}" aria-label="${n.pinned ? 'Désépingler' : 'Épingler'}" title="${n.pinned ? 'Désépingler' : 'Épingler'}">${ic('pin')}</button><button class="ib big" data-a="edit" aria-label="Modifier" title="Modifier">${ic('edit')}</button><button class="ib big" data-a="del" aria-label="Supprimer" title="Supprimer">${ic('bin')}</button></div></article>`;

const pen = (t: string) => t && `<button class="ib" data-a="retag" data-k="${esc(t)}" aria-label="Renommer ou déplacer #${esc(t)}" title="Renommer ou déplacer">${ic('edit')}</button>`;
const MORE = '<button class="alt" data-a="more">Afficher plus de notes</button>';
const isOpen = (path: string) => S.q ? !S.shut.has(path) : S.open.has(path);
/** Le mois du jour choisi, puis les notes qui expirent ce jour-là. */
function calendar(found: Note[], cards: (l: Note[]) => string) {
  const count = perDay(found), now = today(), { lead, days } = month(S.day), here = found.filter(n => n.expires === S.day);
  const title = spell(S.day, { month: 'long', year: 'numeric' }), full = (d: string) => spell(d, { weekday: 'long', day: 'numeric', month: 'long' }).replace(' 1 ', ' 1er '), long = full(S.day);
  const cell = (d: string) => {
    const c = count.get(d) || 0;
    return `<button data-a="day" data-k="${d}" class="${d === now ? 'now' : ''}${d <= now ? ' late' : ''}" aria-pressed="${d === S.day}"${d === now ? ' aria-current="date"' : ''} aria-label="${full(d)}${c ? `, ${c > 1 ? c + ' notes' : '1 note'}` : ''}"><span>${+d.slice(8)}</span>${c ? `<b>${c}</b>` : ''}</button>`;
  };
  return `<section class="cal" aria-label="Calendrier des expirations"><header><h2 aria-live="polite">${title}</h2><button class="alt" data-a="now" aria-label="Aujourd’hui" title="Aujourd’hui">${ic('date')}<span>Aujourd’hui</span></button><button class="ib" data-a="month" data-k="-1" aria-label="Mois précédent" title="Mois précédent">${ic('prev')}</button><button class="ib" data-a="month" data-k="1" aria-label="Mois suivant" title="Mois suivant">${ic('go')}</button></header>
<div class="grid">${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map(d => `<small aria-hidden="true">${d}</small>`).join('')}${'<i></i>'.repeat(lead)}${days.map(cell).join('')}</div></section>
<h2${here.length && S.day <= now ? ' class="due"' : ''}>${long[0].toUpperCase() + long.slice(1)}</h2>${cards(here)
    || `<p class="nil">${S.q || S.type || S.tag ? 'Aucun résultat à cette date. <button data-a="clear">Tout afficher</button>' : 'Aucune note n’expire ce jour-là.'}</p>`}<button class="alt" data-a="addday">Ajouter à cette date</button>`;
}
function listed(found: Note[]) {
  let left = S.max;
  const cards = (l: Note[], at: string) => { const h = l.slice(0, Math.max(left, 0)).map(n => card(n, at)).join(''); left -= l.length; return h; };
  const branch = (b: Branch): string => {
    const on = isOpen(b.path);
    return `<div class="br"><button class="bt" data-a="branch" data-k="${esc(b.path)}" aria-expanded="${on}">${ic('go')}<span>${b.path ? esc(b.name) : 'Sans tag'}</span><small>${b.count}</small></button>${pen(b.path)}</div>`
      + (on ? `<div class="sub">${b.kids.map(branch).join('')}${cards(b.notes, b.path)}</div>` : '');
  };
  if (S.view === 'cal') return S.loaded || S.notes.size ? calendar(found, l => cards(l, '')) + (left < 0 ? MORE : '') : '';
  let h = '', g = '';
  // Ces deux vues rangent par tag : les notes expirées y ont leur propre section, en tête. L'arbre les garde aussi à leur place.
  const late = S.view === 'tree' || S.sort === 'tag' ? found.filter(n => due(n)) : [];
  if (late.length) { h = `<h2 class="due">Expiré</h2>${cards(late, '!')}`; if (S.view === 'list') found = found.filter(n => !due(n)); }
  if (S.view === 'tree') h += tree(found).map(branch).join('');
  else if (S.sort === 'tag') for (const b of byTag(found, S.tag)) { if (left > 0) h += `<div class="sec"><h2>${b.path ? '#' + esc(b.path) : 'Sans tag'}</h2>${pen(b.path)}</div>`; h += cards(b.notes, b.path); }
  else { h = found.slice(0, left).map(n => { const k = group(n, S.sort), t = k !== g ? `<h2${due(n) ? ' class="due"' : ''}>${esc(k)}</h2>` : ''; g = k; return t + card(n); }).join(''); left -= found.length; }
  return h + (left < 0 ? MORE : '');
}
/** Déplie l'arbre, ou ouvre le calendrier, à l'endroit d'une note qu'on vient d'ajouter. */
const reveal = (n: Note) => { if (n.expires) S.day = n.expires; for (const p of n.tags.length ? n.tags.flatMap(lineage) : ['']) S.open.add(p); };

const shell = () => {
  root.innerHTML = `<header class="top"><div class="in"><h1 class="logo">Carnet</h1><div class="st" role="status"></div><button class="ib" data-a="settings" aria-label="Réglages">${ic('set')}</button></div></header>
<form class="cmp in" id="new-form" autocomplete="off"><textarea class="fld" id="new" rows="1" placeholder="Écris une note ou colle un lien" aria-label="Nouvelle note ou lien"></textarea>
<div class="row"><button type="button" class="chip" data-a="idea" aria-pressed="false">${ic('idee')}Idée</button><button type="button" class="chip" data-a="dated" aria-pressed="false">${ic('date')}Expiration</button><small></small><button class="go">Enregistrer</button></div><label class="row" id="new-exp-row" hidden>Expire le<input class="fld" id="new-exp" type="date" max="9999-12-31"></label></form>
<div class="find"><div class="in"><div class="sr"><div class="sb">${ic('find')}<input class="fld" type="search" id="q" placeholder="Rechercher" aria-label="Rechercher"><button class="ib" data-a="clearq" aria-label="Effacer la recherche">${ic('x')}</button></div>
<div class="sort"><select id="sort" aria-label="Trier par">${Object.entries(SORT).map(([k, l]) => `<option value="${k}"${k === S.sort ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>${seg([['list', 'Liste'], ['tree', 'Arborescence'], ['cal', 'Calendrier']], S.view, 'view')}<div class="chips"></div></div></div>
<main class="list in"></main>`;
};
/** Montre ou retire la date d'expiration de la note en cours de saisie. */
const dated = (on: boolean) => { $('#new-exp-row').hidden = !on; $('[data-a=dated]').ariaPressed = String(on); $<HTMLInputElement>('#new-exp').value = ''; };
const hint = () => {
  const v = $<HTMLTextAreaElement>('#new').value;
  $('.cmp small').textContent = v.trim() ? 'Sera rangé dans : ' + KINDS[parse(v, S.idea).type] : '#tag/sous-tag';
};
function status() {
  const p = S.pending.size, busy = p || S.deleting;
  $('.st').innerHTML = !navigator.onLine ? ic('off') + 'Hors connexion' + (p ? `, ${p} en attente` : '')
    : busy || S.cached ? ic('sync') + 'Synchronisation' : ic('ok') + 'Synchronisé';
}
function countTags() {
  const count = new Map<string, number>();
  for (const n of S.notes.values()) for (const t of new Set(n.tags.flatMap(lineage))) count.set(t, (count.get(t) || 0) + 1);
  S.tags = [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || a.localeCompare(b, 'fr'));
}
function render() {
  if (!S.store || S.relay || win) return;
  const af = document.activeElement as HTMLElement | null;
  const key = af && root.contains(af) && af.dataset.a ? [af.closest<HTMLElement>('.n')?.dataset.id || '', af.dataset.a, af.dataset.k || '', af.closest<HTMLElement>('.n')?.dataset.at || ''] : null;
  status(); hint();
  $('[data-a=idea]').ariaPressed = String(S.idea);
  $('[data-a=clearq]').hidden = !S.q;
  for (const b of root.querySelectorAll<HTMLElement>('[data-a=view]')) b.ariaPressed = String(b.dataset.k === S.view);
  const all = [...S.notes.values()], flat = S.view !== 'tree';
  if (S.tag && !S.tags.includes(S.tag)) S.tag = '';
  const chips = $('.chips'), left = chips.scrollLeft;
  chips.innerHTML = [['', 'Tout'], ...Object.entries(KINDS)].map(([k, l]) => `<button class="chip" data-a="type" data-k="${k}" aria-pressed="${S.type === k}">${l} ${k ? all.filter(n => n.type === k).length : all.length}</button>`).join('')
    + (!flat || !S.tags.length ? '' : '<hr>' + S.tags.map(t => `<button class="chip" data-a="tag" data-k="${esc(t)}" aria-pressed="${S.tag === t}">#${esc(t)}</button>`).join(''));
  chips.scrollLeft = left;
  $('.list').classList.toggle('tree', !flat);
  $('.list').innerHTML = listed(select(all, S))
    || (all.length ? `<div class="none"><h3>Aucun résultat</h3><p>Rien ne correspond à cette recherche.</p><button class="alt" data-a="clear">Tout afficher</button></div>`
      : S.loaded ? `<div class="none"><h3>Carnet vide</h3><p>Écris une première note ou colle un lien juste au-dessus.</p></div>` : `<div class="none"><p>Chargement des notes…</p></div>`);
  if (key) [...root.querySelectorAll<HTMLElement>('[data-a]')].find(b => (b.closest<HTMLElement>('.n')?.dataset.id || '') === key[0] && b.dataset.a === key[1] && (b.dataset.k || '') === key[2] && (b.closest<HTMLElement>('.n')?.dataset.at || '') === key[3])?.focus({ preventScroll: true });
}
const show = () => { S.q = S.type = S.tag = ''; S.max = PAGE; $<HTMLInputElement>('#q').value = ''; };

/* Panneaux */
const head = (t: string) => `<header><h2>${t}</h2><button type="button" class="ib" data-a="close" aria-label="Fermer">${ic('x')}</button></header>`;
const seg = (o: [string, string][], cur: string, a: string) => `<div class="seg" role="group">${o.map(([k, l]) => `<button type="button" data-a="${a}" data-k="${k}" aria-pressed="${k === cur}">${l}</button>`).join('')}</div>`;
const fld = (f: string, l: string, v: string, x = '') => `<label class="l">${l}<input class="fld" id="f-${f}" data-f="${f}" value="${esc(v)}" ${x}></label>`;
const area = (f: string, l: string, v: string, r: number) => `<label class="l">${l}<textarea class="fld" id="f-${f}" data-f="${f}" rows="${r}">${esc(v)}</textarea></label>`;
const errBox = () => S.ov!.err ? `<div class="err" role="alert">${esc(S.ov!.err)}</div>` : '';
const tagsUI = (n: Note) => `<div class="tags"><b>Tags</b><div class="wrap">${[...new Set([...n.tags, ...S.tags.slice(0, 12)])].map(t => `<button type="button" class="chip" data-a="ttag" data-k="${esc(t)}" aria-pressed="${n.tags.includes(t)}">#${esc(t)}</button>`).join('')}</div>
<div class="row nw"><input class="fld" id="f-nt" data-f="nt" value="${esc(S.ov!.nt || '')}" placeholder="Nouveau tag, ou tag/sous-tag" aria-label="Nouveau tag"><button type="button" class="alt" data-a="addtag">Ajouter</button></div></div>`;
const expUI = (n: Note) => `<div class="exp-f">${fld('expires', 'Date d’expiration', n.expires || '', 'type="date" max="9999-12-31"')}<button type="button" class="alt" data-a="noexp">Effacer</button></div>`;
/** Une date commencée mais incomplète se lit comme vide : la signaler plutôt que la perdre. */
const badDate = () => { const i = document.querySelector<HTMLInputElement>('#f-expires'); return !!i && !i.validity.valid && !!(S.ov!.err = 'La date d’expiration est incomplète ou n’existe pas.'); };
const num = (n: number) => n.toLocaleString('fr-FR');
const DAILY = 18000; // un peu sous les 20 000 écritures quotidiennes de l'offre gratuite
const kinds = Object.entries(KIND) as [string, string][];
const base = () => location.origin + location.pathname;
const VIEWS: Record<Panel, () => string> = {
  capture: () => { const n = S.ov!.n!; return `${head('Ajouter à Carnet')}${navigator.onLine ? '' : '<div class="err">Hors connexion : la note sera gardée ici, puis envoyée au retour du réseau.</div>'}${taken.old ? '<div class="err">Ce favori est ancien et laisse une trace dans l’historique. Remplace-le depuis Réglages → Installer Carnet.</div>' : ''}${errBox()}${fld('title', 'Titre', n.title)}${n.url ? `<span class="hint">${esc(host(n.url))}</span>` : ''}${area('text', 'Note', n.text, win ? 3 : 2)}${seg(kinds, n.type, 'ntype')}${tagsUI(n)}${expUI(n)}<footer><button class="alt l" data-a="close">Annuler</button><button class="go" data-a="keep">Enregistrer</button></footer>`; },
  edit: () => { const n = S.ov!.n!; return `${head('Modifier')}${seg(kinds, n.type, 'ntype')}${fld('title', 'Titre', n.title)}${n.type === 'lien' || n.url ? fld('url', 'Lien', n.url, 'inputmode="url"') : ''}${errBox()}${area('text', 'Note', n.text, 4)}${tagsUI(n)}${expUI(n)}<label class="ck"><input type="checkbox" id="f-pinned" data-f="pinned" ${n.pinned ? 'checked' : ''}><span>Épingler en haut</span></label><span class="hint">Date d’ajout : ${esc(new Date(n.createdAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }))}</span><footer><button class="alt l" data-a="delEdit">Supprimer</button><button class="alt" data-a="close">Annuler</button><button class="go" data-a="save">Enregistrer</button></footer>`; },
  settings: () => `${head('Réglages')}<section><h3>Apparence</h3>${seg([['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']], pref.get('theme') || 'auto', 'theme')}</section>
<section><h3>Sauvegarde</h3><div class="row"><button class="alt" data-a="export">Exporter</button><button class="alt" data-a="import">Importer</button></div></section>
<section><h3>Favoris du navigateur</h3><p class="hint">Les liens seulement, dans un fichier que Firefox et Chrome savent lire. Un dossier correspond à un tag.</p><div class="row"><button class="alt" data-a="markout">Exporter les liens</button><button class="alt" data-a="marks">Importer des favoris</button></div></section>
<section><h3>Installer Carnet</h3><div><details><summary>Sur Android</summary><ol><li>Ouvre cette page dans Chrome.</li><li>Menu ⋮, puis « Ajouter à l’écran d’accueil » et « Installer ».</li><li>Carnet apparaît ensuite dans le menu Partager.</li></ol></details>
<details><summary>Sur PC</summary><ol><li>Affiche la barre de favoris : Ctrl + Maj + B.</li><li>Fais glisser ce bouton dans la barre :<br><a class="fav" data-a="favinfo" href="${esc(capture.bookmarklet(base()))}">+ Carnet</a></li><li>Clique dessus sur n’importe quelle page pour l’enregistrer.</li></ol><p class="hint">Glisser ne marche pas ? Crée un favori à la main et colle ce code à la place de l’adresse.</p><div class="row bad"><button class="alt" data-a="favcopy">Copier le code du favori</button></div><br></details></div></section>
<section><h3>Compte</h3><p>${esc(S.mail)}<span class="hint">${ephemeral ? 'Rien n’est gardé sur cet appareil après fermeture.' : 'Une copie des notes est gardée ici pour les lire sans réseau.'}</span></p><div><button class="alt" data-a="logout">Se déconnecter</button></div></section>`,
  import: () => `${head('Importer')}<p>Choisis un fichier exporté, ou colle son contenu.</p><input type="file" id="file" accept=".json,application/json" aria-label="Fichier de sauvegarde">${area('raw', 'Contenu', S.ov!.raw || '', 6)}${errBox()}<footer><button class="alt" data-a="settings">Retour</button><button class="go" data-a="doimport">Importer</button></footer>`,
  marks: () => {
    const { marks: m, err } = S.ov!, p = m && plan(m.marks, S.notes.values()), n = p ? p.add.length + p.grow.length : 0;
    const li = (c: number, one: string, many: string) => c ? `<li>${c > 1 ? num(c) + ' ' + many : '1 ' + one}</li>` : '';
    const top = p ? tree(p.add.concat(p.grow.map(g => ({ ...S.notes.get(g.id)!, tags: g.tags })))).filter(b => b.path) : [];
    return `${head('Importer des favoris')}<div><details><summary>Obtenir le fichier</summary><ol><li>Firefox : Ctrl + Maj + O, puis « Importation et sauvegarde » et « Exporter les marque-pages au format HTML ».</li><li>Chrome : Ctrl + Maj + O, puis ⋮ en haut à droite et « Exporter les favoris ».</li></ol></details></div>
<input type="file" id="marks-file" accept=".html,.htm,text/html" aria-label="Fichier de favoris">${S.ov!.file ? `<span class="hint">Fichier lu : ${esc(S.ov!.file)}</span>` : ''}${errBox()}${!p ? '' : `<div role="status"><b>${n ? 'Ce qui va changer' : 'Rien à importer'}</b><ul>${li(p.add.length, 'lien ajouté', 'liens ajoutés')}${li(p.grow.length, 'lien déjà dans Carnet reçoit des tags', 'liens déjà dans Carnet reçoivent des tags')}${li(p.same, 'lien déjà dans Carnet, inchangé', 'liens déjà dans Carnet, inchangés')}${li(m.skipped, 'favori ignoré : ce n’est pas une page web', 'favoris ignorés : ce ne sont pas des pages web')}</ul>${top.length ? `<p class="hint">Tags : ${top.slice(0, 30).map(b => `#${esc(b.name)} (${num(b.count)})`).join(', ')}${top.length > 30 ? ` et ${num(top.length - 30)} autres` : ''}</p>` : ''}</div>${n > DAILY ? `<div class="err">La base gratuite accepte 20 000 écritures par jour. La suite partira les jours suivants : garde Carnet ouvert ou rouvre-le.</div>` : ''}`}
<footer><button class="alt" data-a="settings">Retour</button><button class="go" data-a="domarks" ${n && !err ? '' : 'disabled'}>Importer</button></footer>`;
  },
  marked: () => { const { add, grow } = S.ov!.did!; return `${head('Import terminé')}<p>${[add.length && (add.length > 1 ? num(add.length) + ' liens ajoutés' : '1 lien ajouté'), grow.length && (grow.length > 1 ? num(grow.length) + ' liens complétés' : '1 lien complété')].filter(Boolean).join(', ')}.<span class="hint">${ephemeral ? 'Garde cette page ouverte jusqu’à ce que « Synchronisé » s’affiche en haut.' : navigator.onLine ? 'L’envoi vers tes autres appareils continue en arrière-plan.' : 'Hors connexion : l’envoi se fera au retour du réseau.'} L’import ne peut plus être annulé une fois ce panneau fermé.</span></p><footer><button class="alt" data-a="undomarks">Annuler l’import</button><button class="go" data-a="close">Terminé</button></footer>`; },
  bye: () => `${head('Se déconnecter ?')}<p>${S.pending.size > 1 ? S.pending.size + ' notes ne sont pas encore synchronisées et seront perdues.' : 'Une modification n’est pas encore synchronisée et sera perdue.'}</p><footer><button class="alt" data-a="close">Rester</button><button class="go" data-a="logoutYes">Se déconnecter</button></footer>`,
  move: () => `${head('Carnet a déménagé')}<p>La nouvelle adresse est <b>${esc(host(movedTo))}</b>. Tes notes y sont déjà.</p><p>Avant de continuer, Carnet vérifie que tout est envoyé, te déconnecte ici et efface la copie gardée sur cet appareil.</p>${errBox()}<footer><button class="alt" data-a="close">Plus tard</button><button class="go" data-a="moveYes">Déconnecter et continuer</button></footer>`,
  del: () => `${head('Supprimer cette note ?')}<p class="cut">« ${esc(label(S.ov!.n!))} »</p><span class="hint">Tu pourras encore annuler pendant quelques secondes.</span><footer><button class="alt" data-a="close">Annuler</button><button class="go" data-a="delYes">Supprimer</button></footer>`,
  retag: () => { const all = [...S.notes.values()], from = S.ov!.tag!, c = retag(all, from, from).length, sub = S.tags.some(t => t !== from && under(t, from)); return `${head('Renommer ou déplacer')}<p>#${esc(from)}<span class="hint">${c > 1 ? c + ' notes concernées' : '1 note concernée'}${sub ? ', sous-tags compris' : ''}.</span></p>${fld('nt', 'Nouveau nom', S.ov!.nt || '', 'autocapitalize="none" autocomplete="off" aria-describedby="retag-hint"')}<span class="hint" id="retag-hint">Pour le ranger dans un autre tag, écris par exemple autre-tag/${esc(from.split('/').pop())}.</span>${errBox()}<div class="err" id="merge" role="status" ${merges(all, from, cleanTag(S.ov!.nt || '')) ? '' : 'hidden'}>Ce tag existe déjà : les deux seront réunis.</div><footer><button class="alt" data-a="close">Annuler</button><button class="go" data-a="doretag">Renommer</button></footer>`; },
};
const NAME: Record<Panel, string> = { retag: 'Renommer ou déplacer', capture: 'Ajouter à Carnet', edit: 'Modifier', settings: 'Réglages', import: 'Importer', bye: 'Se déconnecter', marks: 'Importer des favoris', marked: 'Import terminé', move: 'Carnet a déménagé', del: 'Supprimer cette note ?' };
let from: HTMLElement | null = null;
function draw(first = false) {
  const f = document.activeElement?.id, top = slot.querySelector('.sh')?.scrollTop || 0;
  root.inert = up.inert = !!S.ov;
  document.body.style.overflow = S.ov ? 'hidden' : '';
  if (!S.ov) { slot.innerHTML = ''; render(); return; }
  slot.innerHTML = `<div class="ov${S.ov.k === 'edit' ? '' : S.ov.k === 'del' ? ' mini' : ' bot'}"><div class="sh" role="dialog" aria-modal="true" aria-label="${NAME[S.ov.k]}" tabindex="-1">${VIEWS[S.ov.k]()}</div></div>`;
  const sh = $('.sh', slot);
  if (first) sh.focus({ preventScroll: true });
  else { sh.scrollTop = top; ((f && document.getElementById(f)) || sh).focus({ preventScroll: true }); }
}
const open = (k: Panel, x: Partial<Overlay> = {}) => { if (!S.ov) from = document.activeElement as HTMLElement; tz.innerHTML = ''; S.ov = { k, ...x }; draw(true); };
const grabTag = () => { const o = S.ov!, t = cleanTag(o.nt || ''); if (t && !o.n!.tags.includes(t)) o.n!.tags = [t, ...o.n!.tags]; o.nt = ''; };

/* Capture : partage Android et favori PC. N'importe quel site peut ouvrir ce
   panneau : la note n'est écrite qu'après un clic sur « Enregistrer ». */
async function closeWindow(m: string) {
  slot.innerHTML = `<div class="ov"><div class="sh"><h2>${esc(m)}</h2><p>Tu peux fermer cette fenêtre.</p></div></div>`;
  if (!S.relay) await settle(1500);
  window.close();
}
function openCapture() {
  const n = cap!; cap = null;
  open('capture', { n });
}
async function keep() {
  if (badDate()) return draw();
  grabTag(); const o = S.ov!, n = o.n!; o.err = '';
  if (!n.title.trim() && !n.text.trim() && !n.url) { o.err = 'Écris au moins un titre ou une note.'; return draw(); }
  if (S.relay) { if (!await ask('put', n)) { o.err = 'Aucun onglet Carnet ne répond. Ouvre Carnet, puis réessaie.'; return draw(); } }
  else { put(n); reveal(n); }
  capture.done();
  if (win) return closeWindow('Rangé dans Carnet');
  S.ov = null; draw(); toast('Rangé dans Carnet');
}
function close() {
  const o = S.ov; if (!o) return;
  if (o.back) { S.ov = o.back; return draw(true); } // retour à la note en cours de modification, saisie comprise
  if (o.k === 'capture') {
    capture.done();
    if (win) { void closeWindow('Ajout annulé'); return; }
    toast('Ajout annulé');
  }
  S.ov = null; draw();
  if (from?.isConnected) from.focus({ preventScroll: true });
}

function download(text: string, type: string, name: string, ext: string) {
  const d = new Date(), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = `${name}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.${ext}`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** Choisit un jour du calendrier. Si ses notes sont trop bas (téléphone), remonte le calendrier juste sous la recherche. */
function go(d: string) {
  S.day = d; S.max = PAGE; render();
  const f = $('.cmp'), h = root.querySelector('.list > h2');
  if (h && h.getBoundingClientRect().bottom + 110 > innerHeight) scrollTo({ top: f.offsetTop + f.offsetHeight });
}

/* Actions */
const A: Record<string, (b: HTMLElement, n?: Note) => void> = {
  settings: () => open('settings'), import: () => open('import'), close: () => close(),
  noexp: () => { S.ov!.n!.expires = ''; draw(); },
  dated: () => { const on = !!$('#new-exp-row').hidden; dated(on); if (on) $('#new-exp').focus(); },
  idea: () => { S.idea = !S.idea; render(); },
  type: b => { S.type = b.dataset.k as Kind; S.max = PAGE; render(); },
  tag: b => { const t = b.dataset.k!, inNote = !!b.closest('.n'); S.tag = !inNote && S.tag === t ? '' : t; S.max = PAGE; render(); if (inNote) { scrollTo({ top: 0 }); root.querySelector('.chips [data-a=tag][aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); } },
  view: b => { S.view = b.dataset.k!; S.day = today(); pref.set('view', S.view); S.tag = ''; if (S.view === 'cal') return go(S.day); S.max = PAGE; render(); },
  day: b => go(b.dataset.k!), now: () => go(today()),
  // Un autre mois s'ouvre sur aujourd'hui, sinon sur son premier jour qui a des notes.
  month: b => { const d = shift(S.day, +b.dataset.k!), m = d.slice(0, 7), t = today(); go(t.startsWith(m) ? t : [...perDay(select([...S.notes.values()], S)).keys()].filter(x => x.startsWith(m)).sort()[0] || d); },
  addday: () => { dated(true); $<HTMLInputElement>('#new-exp').value = S.day; scrollTo({ top: 0 }); $('#new').focus({ preventScroll: true }); },
  branch: b => { const p = b.dataset.k!, s = S.q ? S.shut : S.open; if (!s.delete(p)) s.add(p); render(); },
  retag: b => open('retag', { tag: b.dataset.k!, nt: b.dataset.k! }),
  doretag: () => {
    const o = S.ov!, from = o.tag!, to = cleanTag(o.nt || ''); o.err = '';
    if (!to) { o.err = 'Écris un nom de tag.'; return draw(); }
    if (to === from) return close();
    const done = retag([...S.notes.values()], from, to), old = done.map(n => S.notes.get(n.id)!), was = S.tag;
    // Sans passer par put : ranger un tag ne compte pas comme une modification de la note.
    for (const n of done) S.store!.put(n);
    const move = (t: string) => under(t, from) ? to + t.slice(from.length) : t;
    S.open = new Set([...S.open].flatMap(p => p && move(p) !== p ? lineage(move(p)) : [p])); for (const p of lineage(to).slice(0, -1)) S.open.add(p);
    close();
    if (was) S.tag = move(was); // après close() : ce rendu ne connaît pas encore le nouveau nom
    toast(`#${to} : ${done.length > 1 ? done.length + ' notes modifiées' : '1 note modifiée'}`, 'Annuler', () => {
      for (const { id, tags } of old) { const n = S.notes.get(id); if (n) S.store!.put({ ...n, tags }); }
      if (was && S.tag === move(was)) S.tag = was;
    });
  },
  clearq: () => { S.q = ''; S.shut.clear(); const i = $<HTMLInputElement>('#q'); i.value = ''; render(); i.focus(); },
  clear: () => { show(); render(); }, more: () => { S.max += PAGE; render(); },
  pin: (_, n) => { put({ ...n!, pinned: !n!.pinned }); toast(n!.pinned ? 'Note désépinglée' : 'Note épinglée en haut'); },
  del: (_, n) => open('del', { n }), edit: (_, n) => open('edit', { n: { ...n!, tags: [...n!.tags] } }),
  ntype: b => { S.ov!.n!.type = b.dataset.k as Kind; draw(); },
  ttag: b => { const n = S.ov!.n!, t = b.dataset.k!; n.tags = n.tags.includes(t) ? n.tags.filter(x => x !== t) : [...n.tags, t]; draw(); },
  addtag: () => { grabTag(); draw(); },
  save: () => {
    if (badDate()) return draw();
    grabTag(); const o = S.ov!, n = o.n!, u = n.url.trim(); o.err = '';
    if (u || n.type === 'lien') { const k = asUrl(u); if (!k) { o.err = u ? 'Ce lien n’est pas valide.' : 'Ajoute une adresse, ou choisis Idée ou Note.'; return draw(); } n.url = k; }
    if (!n.title.trim() && !n.text.trim() && !n.url) { o.err = 'Écris au moins un titre ou une note.'; return draw(); }
    put(n); close(); toast('Modifications enregistrées');
  },
  delEdit: () => { const back = S.ov!; open('del', { n: S.notes.get(back.n!.id) || back.n!, back }); },
  delYes: () => { const n = S.notes.get(S.ov!.n!.id) || S.ov!.n!; S.ov = null; draw(); remove(n); },
  keep: () => void keep(),
  theme: b => { const t = b.dataset.k!; pref.set('theme', t === 'auto' ? '' : t); theme(t); draw(); },
  export: () => {
    download(dump([...S.notes.values()]), 'application/json', 'carnet', 'json');
    toast(S.notes.size > 1 ? S.notes.size + ' notes exportées' : S.notes.size + ' note exportée');
  },
  doimport: () => {
    let list: Note[]; try { list = restore(S.ov!.raw || ''); } catch (e) { S.ov!.err = (e as Error).message; return draw(); }
    // La sauvegarde remplace la note : sans date dans le fichier, celle d'ici s'efface.
    for (const n of list) S.store!.put(S.notes.get(n.id)?.expires ? { expires: '', ...n } : n);
    close(); toast(list.length > 1 ? list.length + ' notes importées' : '1 note importée');
  },
  marks: () => open('marks'),
  markout: () => {
    const all = [...S.notes.values()], n = links(all).length;
    if (!n) return toast('Aucun lien à exporter');
    download(write(all), 'text/html', 'carnet-favoris', 'html');
    toast(n > 1 ? num(n) + ' liens exportés' : '1 lien exporté');
  },
  domarks: () => {
    const did = plan(S.ov!.marks!.marks, S.notes.values());
    // Sans passer par put : gagner un tag ne compte pas comme une modification de la note.
    S.store!.many([...did.add, ...did.grow.map(g => { const n = S.notes.get(g.id)!; return { ...n, tags: [...n.tags, ...g.tags] }; })]);
    S.ov = { k: 'marked', did }; draw(true);
  },
  undomarks: () => {
    const { add, grow } = S.ov!.did!;
    S.store!.many(grow.flatMap(g => { const n = S.notes.get(g.id); return n ? [{ ...n, tags: n.tags.filter(t => !g.tags.includes(t)) }] : []; }), add.map(n => n.id));
    close(); toast('Import annulé');
  },
  again: () => location.reload(),
  move: () => open('move'), moveYes: b => void move(b as HTMLButtonElement),
  update, later: () => { up.innerHTML = ''; },
  favinfo: () => toast('Fais glisser ce bouton dans ta barre de favoris'),
  favcopy: () => navigator.clipboard.writeText(capture.bookmarklet(base())).then(() => toast('Code copié'), () => toast('Copie refusée par le navigateur')),
  logout: () => S.pending.size || S.deleting ? open('bye') : void bye(), logoutYes: () => void bye(),
};
async function bye() {
  slot.innerHTML = ''; S.ov = null; root.innerHTML = '<div class="login"><p>Déconnexion…</p></div>'; root.inert = false;
  leaving = true; conn?.stop();
  try { await logout(); } finally { channel?.postMessage({ k: 'bye' }); location.reload(); }
}

document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  if (t.classList.contains('ov')) return S.ov?.k === 'capture' || win ? undefined : close(); // un toucher à côté ne perd pas une capture
  const b = t.closest<HTMLElement>('[data-a]'); if (!b) return;
  if (b instanceof HTMLAnchorElement) e.preventDefault();
  const id = b.closest<HTMLElement>('.n')?.dataset.id, n = id ? S.notes.get(id) : undefined;
  if (id && !n) return;
  A[b.dataset.a!](b, n);
});
const grow = (t: HTMLTextAreaElement) => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 3, 180) + 'px'; };
document.addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'new') { grow(e.target as HTMLTextAreaElement); hint(); }
  else if (t.id === 'q') { S.q = t.value; S.shut.clear(); S.max = PAGE; render(); }
  else if (t.dataset.f && S.ov) {
    const f = t.dataset.f;
    if (f === 'nt' || f === 'raw') { S.ov[f] = t.value; if (S.ov.k === 'retag') $('#merge').hidden = !merges([...S.notes.values()], S.ov.tag!, cleanTag(t.value)); }
    else if (f === 'pinned') S.ov.n!.pinned = t.checked;
    else S.ov.n![f as 'title' | 'text' | 'url' | 'expires'] = t.value;
  }
});
document.addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'sort') { S.sort = t.value as Sort; pref.set('sort', S.sort); S.max = PAGE; render(); }
  else if (t.id === 'marks-file' && t.files?.[0]) void t.files[0].text().then(x => {
    const o = S.ov; if (o?.k !== 'marks') return;
    o.err = ''; o.marks = undefined; o.file = t.files![0].name;
    try { o.marks = read(x); } catch (e) { o.err = (e as Error).message; }
    draw();
  }, () => toast('Ce fichier ne peut pas être lu'));
  else if (t.id === 'file' && t.files?.[0]) void t.files[0].text().then(x => { if (S.ov?.k === 'import') { S.ov.raw = x; S.ov.err = ''; draw(); } });
});
document.addEventListener('keydown', e => {
  const t = e.target as HTMLInputElement;
  if (e.key === 'Escape' && S.ov) return close();
  if (e.key !== 'Enter' || e.isComposing) return;
  if (t.id === 'new' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); t.form!.requestSubmit(); }
  if (t.id === 'f-nt') { e.preventDefault(); A[S.ov!.k === 'retag' ? 'doretag' : 'addtag'](t); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if ((e.target as HTMLElement).id === 'login-form') return void signIn();
  const t = $<HTMLTextAreaElement>('#new'), n = parse(t.value, S.idea);
  if (!n.title && !n.text && !n.url) { toast(n.tags.length ? 'Ajoute un texte avec le tag' : 'Écris d’abord une note ou colle un lien'); return t.focus(); }
  const expires = $<HTMLInputElement>('#new-exp').value;
  t.value = ''; grow(t); S.idea = false; dated(false); show();
  const made: Note = { ...n, id: newId(), pinned: false, createdAt: Date.now(), updatedAt: 0, ...(expires && { expires }) }; reveal(made); put(made);
  toast({ lien: 'Lien enregistré', idee: 'Idée enregistrée', note: 'Note enregistrée' }[n.type] + (navigator.onLine ? '' : ', envoi au retour du réseau'));
});
// Une note peut expirer pendant que Carnet reste ouvert.
let day = today();
const midnight = () => { if (day !== today()) { if (S.day === day) S.day = today(); day = today(); if (S.loaded) render(); } };
setInterval(midnight, 30_000); document.addEventListener('visibilitychange', midnight);
for (const ev of ['online', 'offline']) addEventListener(ev, () => { if (S.loaded) render(); });

/* Connexion */
function loginScreen(err = '') {
  root.innerHTML = `<div class="login"><form id="login-form"><h1 class="logo">Carnet</h1>${cap ? `<div class="err">« ${esc(label(cap))} » sera proposé dès que tu es connecté.</div>` : ''}<div class="err" id="login-err" role="alert" ${err ? '' : 'hidden'}>${esc(err)}</div>
<label class="l">E-mail<input class="fld" id="mail" type="email" autocomplete="username" required></label><label class="l">Mot de passe<input class="fld" id="pw" type="password" autocomplete="current-password" required></label>
<label class="ck"><input type="checkbox" id="eph"><span>Ne rien garder sur cet appareil<span class="hint">Pour un PC partagé ou professionnel. Il faudra se reconnecter à chaque ouverture.</span></span></label><button class="go">Se connecter</button></form></div>`;
}
async function signIn() {
  const b = $<HTMLButtonElement>('.login .go'), er = $('#login-err');
  b.disabled = true; er.hidden = true;
  try { await login($<HTMLInputElement>('#mail').value.trim(), $<HTMLInputElement>('#pw').value, $<HTMLInputElement>('#eph').checked); }
  catch (e) { er.textContent = explain(e); er.hidden = false; b.disabled = false; }
}
const failure = (e: any) => toast(e?.code === 'permission-denied' ? 'Refusé par la base : vérifie que les règles Firestore publiées sont à jour et que ton compte a son document dans « proprietaires », ou la taille de la note.' : `Erreur de la base (${e?.code || e}).`);

/* Avec « Ne rien garder », la fenêtre du favori n'a pas la session :
   elle confie la note à un onglet Carnet déjà ouvert. */
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('carnet') : null;
let waiting: { id: string; ok: (tags: string[]) => void } | null = null;
channel?.addEventListener('message', ({ data: m }) => {
  if (m?.k === 'bye') { if (conn) location.reload(); return; }
  if (m?.k === 'ack' && waiting && m.id === waiting.id) return waiting.ok(Array.isArray(m.tags) ? m.tags.map((t: unknown) => cleanTag(String(t))) : []);
  if (!conn || win || typeof m?.id !== 'string' || !/^[a-z0-9]{10,40}$/.test(m.id)) return;
  if (m.k === 'put') { const n = clean(m.id, m.n); if (!n) return; put(n); toast('Ajouté depuis le favori'); }
  else if (m.k !== 'ask') return;
  channel.postMessage({ k: 'ack', id: m.id, tags: S.tags.slice(0, 12) });
});
const ask = (k: 'ask' | 'put', n: Note) => new Promise<boolean>(r => {
  if (!channel) return r(false);
  const t = setTimeout(() => { waiting = null; r(false); }, 800);
  waiting = { id: n.id, ok: tags => { clearTimeout(t); waiting = null; S.tags = tags; r(true); } };
  channel.postMessage(k === 'put' ? { k, id: n.id, n } : { k, id: n.id });
});

let conn: ReturnType<typeof connect> | null = null, leaving = false;
if (win) document.body.classList.add('win');
if (!win && !framed) watch(offer);
if (framed) {
  root.innerHTML = '<div class="login"><div class="box"><h1 class="logo">Carnet</h1><p>Carnet s’ouvre seulement dans son propre onglet.</p></div></div>';
} else if (!configured) {
  root.innerHTML = '<div class="login"><div class="box"><h1 class="logo">Carnet</h1><p>Configuration à compléter : la variable <b>CARNET_CONFIG</b> manque. Voir le README.</p></div></div>';
} else {
  // Firebase vérifie la session en ligne avant de répondre, parfois pendant plus de 30 secondes.
  setTimeout(() => {
    const w = root.querySelector('.wait'); if (!w) return;
    w.innerHTML = '<div role="status"><p>L’ouverture prend plus de temps que d’habitude.</p><p class="hint">La connexion est peut-être lente. Tes notes gardées sur cet appareil ne risquent rien.</p></div><button class="alt" data-a="again">Réessayer</button>';
  }, 5000);
  void start(async user => {
    if (leaving) return;
    if (!user) {
      if (conn) return location.reload();
      if (win && await ask('ask', cap!)) { S.relay = true; return openCapture(); }
      return movedTo ? movedScreen() : loginScreen();
    }
    if (conn) return;
    S.mail = user.email || '';
    if (!ephemeral) void navigator.storage?.persist?.();
    if (win) root.innerHTML = ''; else { shell(); resume(); if (stale && ephemeral) offer(); else if (movedTo && !stale) moving(); }
    conn = connect(user.uid, v => {
      S.notes = v.notes; S.pending = v.pending; S.deleting = v.deleting; S.cached = v.cached; S.loaded = S.loaded || !v.cached || v.notes.size > 0 || !navigator.onLine;
      for (const id of v.arrived) { S.fresh.add(id); setTimeout(() => S.fresh.delete(id), 2400); }
      const none = !S.tags.length;
      countTags();
      // Au démarrage par un partage, le panneau s'ouvre avant l'arrivée des tags connus.
      if (none && S.tags.length && S.ov?.k === 'capture') draw();
      render();
    }, failure);
    S.store = conn.store;
    if (cap) openCapture(); else render();
    if (taken.win && !win) toast('Cette page bloque le favori : colle son adresse ici');
  });
}
