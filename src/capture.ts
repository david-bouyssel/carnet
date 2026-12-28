import { host, newId, safe, type Note } from './model';

const KEY = 'carnet-capture';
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

/** Lit la capture dans l'adresse, puis la retire pour qu'un rechargement ne la répète pas. */
export function take(): { note: Note | null; win: boolean } {
  const p = new URLSearchParams(location.search), win = p.has('win');
  const n = fromParams(p);
  if (n) { try { sessionStorage.setItem(KEY, JSON.stringify(n)); } catch { /* stockage refusé */ } }
  if (location.search) history.replaceState(null, '', location.pathname + (win ? '?win=1' : ''));
  if (n) return { note: n, win };
  try { return { note: JSON.parse(sessionStorage.getItem(KEY) || 'null'), win }; } catch { return { note: null, win }; }
}
export const done = () => { try { sessionStorage.removeItem(KEY); } catch { /* stockage refusé */ } };

/** Code du favori « + Carnet ». */
export const bookmarklet = (base: string) => `javascript:(()=>{const e=encodeURIComponent,u=${JSON.stringify(base)}+'?win=1&title='+e(document.title)+'&url='+e(location.href)+'&text='+e(String(getSelection()).slice(0,1500));window.open(u,'carnet','width=460,height=720')||(location.href=u)})()`;
