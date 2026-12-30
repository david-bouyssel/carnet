import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, expect, it } from 'vitest';

const rules = readFileSync('firestore.rules', 'utf8');
const ME = 'proprietaire';
let env: RulesTestEnvironment;
beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-carnet', firestore: { rules, host: '127.0.0.1', port: 8080 } });
  // Comme dans la console, qui passe outre les règles.
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), `proprietaires/${ME}`), {}));
});
afterAll(() => env.cleanup());
const at = (db: any, uid: string) => doc(db, `users/${uid}/notes/n1`);

const note = { type: 'lien', title: 'T', text: '', url: 'https://a.fr/', tags: ['a'], pinned: false, createdAt: 1, updatedAt: 1 };

it('le propriétaire lit, écrit et supprime', async () => {
  const db = env.authenticatedContext(ME).firestore();
  await assertSucceeds(setDoc(at(db, ME), note)); await assertSucceeds(setDoc(at(db, ME), { ...note, type: 'note', url: '', pinned: true })); await assertSucceeds(getDoc(at(db, ME))); await assertSucceeds(deleteDoc(at(db, ME)));
});
it('un autre compte n’a accès à rien, même chez lui', async () => {
  const db = env.authenticatedContext('intrus').firestore();
  for (const u of [ME, 'intrus']) { await assertFails(getDoc(at(db, u))); await assertFails(setDoc(at(db, u), note)); await assertFails(deleteDoc(at(db, u))); }
});
it('le propriétaire lit toute la liste de ses notes', async () => {
  await assertSucceeds(getDocs(collection(env.authenticatedContext(ME).firestore(), `users/${ME}/notes`)));
});
it('personne ne lit ni ne change la liste des propriétaires depuis l’application', async () => {
  for (const u of [ME, 'intrus']) {
    const db = env.authenticatedContext(u).firestore(), d = doc(db, `proprietaires/${u}`);
    await assertFails(getDoc(d)); await assertFails(setDoc(d, {})); await assertFails(deleteDoc(d)); await assertFails(getDocs(collection(db, 'proprietaires')));
  }
});
it('sans son document, le compte perd l’accès, et le retrouve ensuite', async () => {
  const db = env.authenticatedContext('nouveau').firestore(), set = (on: boolean) => env.withSecurityRulesDisabled(async c => { const d = doc(c.firestore(), 'proprietaires/nouveau'); await (on ? setDoc(d, {}) : deleteDoc(d)); });
  await assertFails(setDoc(at(db, 'nouveau'), note)); await set(true); await assertSucceeds(setDoc(at(db, 'nouveau'), note));
  await set(false); await assertFails(getDoc(at(db, 'nouveau'))); await set(true); await assertSucceeds(getDoc(at(db, 'nouveau')));
});
it('un anonyme n’a accès à rien', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(at(db, ME))); await assertFails(setDoc(at(db, ME), note));
});
it('une note mal formée est refusée, même au propriétaire', async () => {
  const db = env.authenticatedContext(ME).firestore(), { text: _, ...court } = note;
  for (const bad of [court, { ...note, extra: 1 }, { ...note, type: 'autre' }, { ...note, url: 'javascript:alert(1)' }, { ...note, title: 1 }, { ...note, pinned: 'oui' }, { ...note, text: 'x'.repeat(500001) }]) await assertFails(setDoc(at(db, ME), bad));
});
it('la date d’expiration est facultative et contrôlée', async () => {
  const db = env.authenticatedContext(ME).firestore();
  for (const expires of ['2026-12-29', '']) await assertSucceeds(setDoc(at(db, ME), { ...note, expires }));
  for (const expires of ['demain', '2026-12-29x', 20261229, null]) await assertFails(setDoc(at(db, ME), { ...note, expires }));
});
it('une ancienne version ne peut pas effacer la date', async () => {
  const db = env.authenticatedContext(ME).firestore();
  await assertSucceeds(setDoc(at(db, ME), { ...note, expires: '2026-12-29' }));
  await assertFails(setDoc(at(db, ME), { ...note, title: 'ancienne' }));
  await assertSucceeds(setDoc(at(db, ME), { ...note, title: 'nouvelle' }, { merge: true })); expect((await getDoc(at(db, ME))).data()).toMatchObject({ title: 'nouvelle', expires: '2026-12-29' });
  await assertSucceeds(setDoc(at(db, ME), { ...note, expires: '' })); await assertSucceeds(setDoc(at(db, ME), note)); await assertSucceeds(deleteDoc(at(db, ME)));
});
it('le reste de la base est fermé', async () => {
  await assertFails(setDoc(doc(env.authenticatedContext(ME).firestore(), 'autre/x'), { a: 1 })); expect(ME).toBeTruthy();
});
