// Lit la config Firebase donnée dans CARNET_CONFIG : le bloc `firebaseConfig` copié
// de la console Firebase, tel quel, ou le même contenu en JSON.
// Ces valeurs ne sont pas secrètes : les règles Firestore protègent les notes.
import { pathToFileURL } from 'node:url';

// Pas « FIREBASE_CONFIG » : les outils Firebase donnent déjà ce nom à autre chose.
const KEYS = ['apiKey', 'authDomain', 'projectId', 'appId'];

/** @param {string | undefined} text @returns {Record<string, string> | null} null si rien n'est donné. */
export function readConfig(text) {
  if (!text?.trim()) return null;
  const found = Object.fromEntries([...text.matchAll(/["']?(\w+)["']?\s*:\s*(["'`])(.*?)\2/g)].map(m => [m[1], m[3].trim()]));
  const missing = KEYS.filter(k => !found[k]);
  if (missing.length) throw new Error(`CARNET_CONFIG est incomplet, il manque : ${missing.join(', ')}. Recopie le bloc firebaseConfig entier depuis la console Firebase.`);
  // Certaines applications masquent les clés à la copie : « AIzaSy•••• ».
  if (!/^[\w-]+$/.test(found.apiKey)) throw new Error('CARNET_CONFIG : apiKey contient des caractères masqués ou invalides. Recopie le bloc firebaseConfig directement depuis la console Firebase.');
  if (!/^[a-z0-9-]+$/.test(found.projectId)) throw new Error('CARNET_CONFIG : projectId n’est pas un identifiant de projet valide.');
  return Object.fromEntries(KEYS.map(k => [k, found[k]]));
}

// `node firebase-config.mjs` affiche l'identifiant du projet, pour deploy.yml.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const config = readConfig(process.env.CARNET_CONFIG);
    if (!config) throw new Error('CARNET_CONFIG est vide.');
    console.log(config.projectId);
  } catch (e) { console.error(`::error::${e.message}`); process.exit(1); }
}
