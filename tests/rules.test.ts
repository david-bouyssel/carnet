import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, expect, it } from 'vitest';

const rules = readFileSync('firestore.rules', 'utf8');
const ME = rules.match(/uid == '([^']+)'/)![1];
let env: RulesTestEnvironment;
beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-carnet', firestore: { rules, host: '127.0.0.1', port: 8080 } }); });
afterAll(() => env.cleanup());
const at = (db: any, uid: string) => doc(db, `users/${uid}/notes/n1`);

it('le propriétaire lit, écrit et supprime', async () => {
  const db = env.authenticatedContext(ME).firestore();
  await assertSucceeds(setDoc(at(db, ME), { type: 'note' })); await assertSucceeds(getDoc(at(db, ME))); await assertSucceeds(deleteDoc(at(db, ME)));
});
it('un autre compte n’a accès à rien, même chez lui', async () => {
  const db = env.authenticatedContext('intrus').firestore();
  for (const u of [ME, 'intrus']) { await assertFails(getDoc(at(db, u))); await assertFails(setDoc(at(db, u), { type: 'note' })); }
});
it('un anonyme n’a accès à rien', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(at(db, ME))); await assertFails(setDoc(at(db, ME), { type: 'note' }));
});
it('le reste de la base est fermé', async () => {
  await assertFails(setDoc(doc(env.authenticatedContext(ME).firestore(), 'autre/x'), { a: 1 })); expect(ME).toBeTruthy();
});
