import { clean, host, newId, safe, type Note } from './model';

const KEY = 'carnet-capture', READY = 'carnet-pret';
const LINK = /https?:\/\/[^\s<>"]+/i;

/** Transforme ce que le menu Partager d'Android ou le favori PC envoie en note. */
export function fromParams(p: URLSearchParams): Note | null {
  let title = (p.get('title') || '').trim(), text = (p.get('text') || '').trim(), url = safe((p.get('url') || '').trim());
  const favorite = p.has('win');
  if (!url && !favorite) {
    // Android met le plus souvent le lien dans « text », parfois dans « title ».
    const m = text.match(LINK) || title.match(LINK);
    if (m) {
      const raw = m[0].replace(/[).,;!?»]+$/, s => s.startsWith(')') && m[0].includes('(') ? s : '');
      url = safe(raw);
      if (url) { text = text.replace(raw, '').trim(); title = title.replace(raw, '').trim(); }
    }
  }
  if (!title && !text && !url) return null;
  if (!title) { const [first, ...rest] = text.split('\n'); title = first.trim() || host(url); text = rest.join('\n').trim(); }
  if (text === title) text = '';
  const now = Date.now();
  return { id: newId(), type: url ? 'lien' : 'note', title, text, url, tags: [], pinned: false, createdAt: now, updatedAt: now };
}

/** Demande au favori, resté sur la page visitée, ce qu'il veut enregistrer. */
const receive = () => new Promise<Note | null>(done => {
  const from: Window | null = window.opener;
  if (!from) return done(null);
  const end = (n: Note | null) => { clearTimeout(t); removeEventListener('message', got); done(n); };
  // N'importe quel site peut répondre ici : rien n'est enregistré sans un clic dans Carnet.
  const got = ({ source, data }: MessageEvent) => {
    if (source !== from || !data || typeof data !== 'object') return;
    const p = new URLSearchParams({ win: '1' });
    for (const k of ['title', 'url', 'text']) if (typeof data[k] === 'string') p.set(k, data[k].slice(0, 20000));
    end(fromParams(p));
  };
  const t = setTimeout(() => end(null), 2000);
  addEventListener('message', got);
  from.postMessage(READY, '*'); // signal sans contenu
});

export interface Taken { note: Note | null; win: boolean; /** Ancien favori : passe encore par l'adresse, donc par l'historique. */ old: boolean }
/** Lit la capture (adresse ou favori), et la garde de côté jusqu'à la réponse de l'utilisateur. */
export async function take(): Promise<Taken> {
  const p = new URLSearchParams(location.search), win = p.has('win');
  let n = fromParams(p);
  const old = win && !!n;
  if (location.search) history.replaceState(null, '', location.pathname + (win ? '?win=1' : ''));
  if (!n && win) n = await receive();
  if (n) { try { sessionStorage.setItem(KEY, JSON.stringify(n)); } catch { /* stockage refusé */ } return { note: n, win, old }; }
  try { const d = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return { note: d && clean(String(d.id), d), win, old }; } catch { return { note: null, win, old }; }
}
export const done = () => { try { sessionStorage.removeItem(KEY); } catch { /* stockage refusé */ } };

/** Code du favori « + Carnet ». Le contenu passe par un message destiné à Carnet seul : ni l'historique ni le serveur ne le voient. */
export const bookmarklet = (base: string) => `javascript:(()=>{const d={title:document.title,url:location.href,text:String(getSelection()).slice(0,1500)},u=${JSON.stringify(base)},o=new URL(u).origin,f=e=>{if(e.source===w&&e.origin===o&&e.data===${JSON.stringify(READY)}){removeEventListener('message',f);w.postMessage(d,o)}};addEventListener('message',f);const w=window.open(u+'?win=1','carnet','width=460,height=720');if(!w){removeEventListener('message',f);alert('Autorise les pop-ups pour utiliser Carnet ici.')}})()`;
