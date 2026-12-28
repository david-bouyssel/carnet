import { clean, newId, type Note } from './model';

export const dump = (notes: Note[]) => JSON.stringify(notes.map(n => ({
  ...n, createdAt: new Date(n.createdAt).toISOString(), updatedAt: new Date(n.updatedAt).toISOString(),
})), null, 1);

/** Lit une sauvegarde. Lève une erreur lisible si le contenu ne convient pas. */
export function restore(raw: string): Note[] {
  let a: unknown;
  try { a = JSON.parse(raw); } catch { a = null; }
  if (!Array.isArray(a)) throw new Error('Ce contenu n’est pas une sauvegarde Carnet valide.');
  const ok = a.map(d => clean(typeof d?.id === 'string' && /^[\w-]{1,60}$/.test(d.id) && !/^__.*__$/.test(d.id) ? d.id : newId(), d)).filter((n): n is Note => !!n);
  if (!ok.length) throw new Error('Aucune note trouvée dans ce contenu.');
  return ok;
}
