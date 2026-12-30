import { collection, deleteDoc, doc, onSnapshot, setDoc, waitForPendingWrites, writeBatch, type QuerySnapshot } from 'firebase/firestore';
import { openDb } from './firebase';
import { clean, type Note } from './model';

export interface View { notes: Map<string, Note>; pending: Set<string>; deleting: boolean; cached: boolean; arrived: string[] }
/** Ce que l'interface sait faire des notes : les écrire ou les supprimer, une par une ou par milliers. */
export interface Store { put(n: Note): void; del(id: string): void; many(puts: Note[], dels?: string[]): void }

// Plus un lot est petit, plus la copie locale ralentit : 5 000 liens prennent moins d'une minute par 500, plusieurs par 100.
const LOT = 500;
// Un champ que cette page ne connaît pas (date d'expiration mise ailleurs entre-temps) reste dans la base au lieu d'être effacé.
const MERGE = { merge: true };

// Aucune écriture n'est attendue : hors connexion, le serveur ne répond pas,
// mais la copie locale est à jour tout de suite.
export function connect(uid: string, onView: (v: View) => void, onError: (e: any) => void) {
  const col = collection(openDb(), 'users', uid, 'notes');
  let first = true;
  const arrivals = new Set<string>();
  const show = (snap: QuerySnapshot) => {
    const notes = new Map<string, Note>(), pending = new Set<string>();
    snap.forEach(d => { const n = clean(d.id, d.data()); if (n) notes.set(n.id, n); if (d.metadata.hasPendingWrites) pending.add(d.id); });
    const arrived = [...arrivals]; arrivals.clear();
    onView({ notes, pending, deleting: snap.metadata.hasPendingWrites && !pending.size, cached: snap.metadata.fromCache, arrived });
  };
  // Un import provoque des centaines d'avis à la suite : au-delà de quelques-uns, on n'affiche que le dernier de chaque salve.
  // En dehors d'une salve rien n'attend : S.pending protège les notes pas encore envoyées.
  let last: QuerySnapshot | null = null, timer = 0, recent: number[] = [];
  const flush = () => { timer = 0; const s = last; last = null; if (s) show(s); };
  const off = onSnapshot(col, { includeMetadataChanges: true }, snap => {
    if (!first) for (const c of snap.docChanges()) if (c.type !== 'removed' && !c.doc.metadata.hasPendingWrites) arrivals.add(c.doc.id);
    if (!snap.metadata.fromCache) first = false;
    const now = Date.now(); recent = [...recent.filter(t => now - t < 1000), now].slice(-9);
    last = snap; if (recent.length < 9) { clearTimeout(timer); flush(); } else if (!timer) timer = window.setTimeout(flush, 250);
  }, onError);
  const stop = () => { clearTimeout(timer); last = null; off(); };
  const store: Store = {
    put: ({ id, ...n }) => { setDoc(doc(col, id), n, MERGE).catch(onError); },
    del: id => { deleteDoc(doc(col, id)).catch(onError); },
    many: (puts, dels = []) => {
      const ops: { n?: Note; id: string }[] = [...puts.map(n => ({ n, id: n.id })), ...dels.map(id => ({ id }))];
      for (let i = 0; i < ops.length; i += LOT) {
        const lot = ops.slice(i, i + LOT), b = writeBatch(col.firestore);
        for (const { n, id } of lot) { const { id: _, ...d } = n || { id }; if (n) b.set(doc(col, id), d, MERGE); else b.delete(doc(col, id)); }
        // Un lot est accepté ou refusé en entier : s'il est refusé, chaque note tente sa chance seule.
        b.commit().catch(e => { if (e?.code !== 'permission-denied') return onError(e); for (const { n, id } of lot) if (n) store.put(n); else store.del(id); });
      }
    },
  };
  return { store, stop };
}

/** Tout est-il arrivé au serveur ? Faux après « ms » sans réponse. */
export const sent = (ms: number) => Promise.race([waitForPendingWrites(openDb()).then(() => true, () => false), new Promise<boolean>(r => setTimeout(() => r(false), ms))]);

/** Laisse aux écritures le temps de partir avant de fermer une fenêtre. */
export const settle = (ms: number) => Promise.race([waitForPendingWrites(openDb()).catch(() => {}), new Promise(r => setTimeout(r, ms))]);
