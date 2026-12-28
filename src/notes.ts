import { collection, deleteDoc, doc, onSnapshot, setDoc, waitForPendingWrites } from 'firebase/firestore';
import { openDb } from './firebase';
import { clean, type Note } from './model';

export interface View { notes: Map<string, Note>; pending: Set<string>; deleting: boolean; cached: boolean; arrived: string[] }
/** Ce que l'interface sait faire d'une note : l'écrire ou la supprimer. */
export interface Store { put(n: Note): void; del(id: string): void }

// Aucune écriture n'est attendue : hors connexion, le serveur ne répond pas,
// mais la copie locale est à jour tout de suite.
export function connect(uid: string, onView: (v: View) => void, onError: (e: any) => void) {
  const col = collection(openDb(), 'users', uid, 'notes');
  let first = true;
  const stop = onSnapshot(col, { includeMetadataChanges: true }, snap => {
    const notes = new Map<string, Note>(), pending = new Set<string>();
    snap.forEach(d => { const n = clean(d.id, d.data()); if (n) notes.set(n.id, n); if (d.metadata.hasPendingWrites) pending.add(d.id); });
    const arrived = first ? [] : snap.docChanges().filter(c => c.type !== 'removed' && !c.doc.metadata.hasPendingWrites).map(c => c.doc.id);
    if (!snap.metadata.fromCache) first = false;
    onView({ notes, pending, deleting: snap.metadata.hasPendingWrites && !pending.size, cached: snap.metadata.fromCache, arrived });
  }, onError);
  const store: Store = {
    put: ({ id, ...n }) => { setDoc(doc(col, id), n).catch(onError); },
    del: id => { deleteDoc(doc(col, id)).catch(onError); },
  };
  return { store, stop };
}

/** Laisse aux écritures le temps de partir avant de fermer une fenêtre. */
export const settle = (ms: number) => Promise.race([waitForPendingWrites(openDb()).catch(() => {}), new Promise(r => setTimeout(r, ms))]);
