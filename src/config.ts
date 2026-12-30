// Remplie à la construction du site avec CARNET_CONFIG (voir firebase-config.mjs) ; null si elle manque.
declare const __FIREBASE__: { apiKey: string; authDomain: string; projectId: string; appId: string } | null;
export const firebaseConfig = __FIREBASE__;

/** Dans la copie laissée à l'ancienne adresse : la nouvelle adresse de Carnet. Vide partout ailleurs. */
export const movedTo: string = import.meta.env.VITE_DEMENAGE || '';
