import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged, setPersistence, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager, terminate, type Firestore } from 'firebase/firestore';
import { firebaseConfig } from './config';

const EMU = import.meta.env.MODE === 'emu';
export const configured = EMU || !!(firebaseConfig.apiKey && firebaseConfig.projectId);
const app = configured ? initializeApp(EMU ? { apiKey: 'demo', projectId: 'demo-carnet' } : firebaseConfig) : null;
const auth = app && initializeAuth(app, { persistence: [indexedDBLocalPersistence, inMemoryPersistence] });
if (EMU && auth) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

const WIPE = 'carnet-wipe';
const flag = { get: () => { try { return !!localStorage.getItem(WIPE); } catch { return false; } }, set: (on: boolean) => { try { on ? localStorage.setItem(WIPE, '1') : localStorage.removeItem(WIPE); } catch { /* stockage refusé */ } } };

let db: Firestore | null = null, dbEph = false;
/** true : « Ne rien garder sur cet appareil ». */
export let ephemeral = false;

export function openDb(): Firestore {
  if (db) return db;
  dbEph = ephemeral;
  db = initializeFirestore(app!, { localCache: ephemeral ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (EMU) connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return db;
}

async function wipe(d: Firestore) {
  for (let i = 0; i < 6; i++) {
    try { await clearIndexedDbPersistence(d); flag.set(false); return true; }
    catch { await new Promise(r => setTimeout(r, 300)); } // un autre onglet se ferme encore
  }
  return false;
}

/** Une copie des notes est-elle encore sur cet appareil ? */
async function hasCopy() {
  try { return (await indexedDB.databases()).some(d => d.name?.startsWith('firestore/') && d.name.includes(`/${app!.options.projectId}/`)); }
  catch { return false; }
}

export async function start(cb: (u: User | null) => void) {
  // Un effacement resté inachevé à la déconnexion se termine ici, avant toute lecture.
  if (flag.get() && await wipe(openDb())) { location.reload(); return; }
  onAuthStateChanged(auth!, async u => {
    // Session fermée à distance (mot de passe changé, compte désactivé) : la copie
    // locale ne doit pas lui survivre. Si l'effacement a déjà échoué, on n'insiste pas.
    if (!u && !flag.get() && await hasCopy() && !auth!.currentUser) {
      flag.set(true);
      if (flag.get()) { location.reload(); return; }
    }
    cb(auth!.currentUser);
  });
}

export async function login(mail: string, pw: string, eph: boolean) {
  if (db && dbEph !== eph) throw { code: 'carnet/tabs' };
  ephemeral = eph;
  await setPersistence(auth!, eph ? inMemoryPersistence : indexedDBLocalPersistence);
  await signInWithEmailAndPassword(auth!, mail, pw);
}

/** Déconnecte et efface la copie locale des notes. */
export async function logout() {
  if (!ephemeral) flag.set(true);
  await signOut(auth!);
  if (db) { await terminate(db); if (!ephemeral) await wipe(db); }
}

export const explain = (e: any) => ({
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
  'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
  'auth/user-not-found': 'E-mail ou mot de passe incorrect.',
  'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.',
  'auth/too-many-requests': 'Trop d’essais. Réessaie dans quelques minutes.',
  'auth/network-request-failed': 'Pas de réseau : la première connexion en a besoin.',
  'carnet/tabs': 'Ferme les autres onglets Carnet, puis recharge cette page.',
} as Record<string, string>)[e?.code] || `Connexion impossible (${e?.code || e}).`;
