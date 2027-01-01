// Remplie à la construction du site avec CARNET_CONFIG (voir firebase-config.mjs) ; null si elle manque.
declare const __FIREBASE__: { apiKey: string; authDomain: string; projectId: string; appId: string } | null;
export const firebaseConfig = __FIREBASE__;
