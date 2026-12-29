# Carnet

Mes liens, idées et notes, partagés entre un téléphone Android et plusieurs PC. Page web installable, sans serveur à maintenir : GitHub Pages pour le site, Firebase (offre gratuite) pour les notes et la connexion.

Adresse : https://david-bouyssel.github.io/carnet/

## Installer

**Android** : ouvrir l'adresse dans Chrome, menu ⋮, « Ajouter à l'écran d'accueil », puis « Installer ». Carnet apparaît alors dans le menu Partager, et demande confirmation avant d'enregistrer.

**PC** : dans Carnet, Réglages → Installer Carnet → Sur PC, puis glisser le bouton « + Carnet » dans la barre de favoris. Un clic dessus propose d'enregistrer la page ouverte, avec le texte sélectionné. Quelques sites isolent leurs fenêtres : Carnet s'ouvre alors vide, et il faut y coller l'adresse.

**PC partagé ou professionnel** : cocher « Ne rien garder sur cet appareil » à la connexion. Le favori s'utilise alors avec un onglet Carnet ouvert.

## Sauvegarder et restaurer

Réglages → Exporter télécharge un fichier JSON. Réglages → Importer le relit : une note déjà présente est remplacée, pas dupliquée.

## Sécurité

- Le code et `src/config.ts` sont publics, les notes non : `firestore.rules` n'ouvre la base qu'à un seul compte. Après une modification de ce fichier, le recopier dans la console Firebase (Firestore → Règles → Publier) ; il n'est pas déployé automatiquement.
- Les notes ne sont pas chiffrées de bout en bout : ne pas y mettre de mots de passe.
- La session et la copie hors connexion sont accessibles aux autres pages publiées sous `david-bouyssel.github.io`, car elles partagent la même origine : une faille dans l'une d'elles suffit pour lire et modifier les notes. Seule une adresse propre à Carnet corrige ce point.
- N'importe quel site peut ouvrir Carnet avec une note préremplie : rien n'est écrit sans un clic sur « Enregistrer ».
- **Appareil perdu** : console Firebase → Authentication → désactiver le compte (ou réinitialiser le mot de passe, ce qui ferme toutes les sessions). La copie des notes s'efface quand Carnet est rouvert avec du réseau ; sans réseau, elle reste lisible. Les modifications non synchronisées de cet appareil sont perdues.
- Si une note est modifiée à deux endroits, la dernière version arrivée au serveur gagne.

## Développer

Node 22 ; Java 21 pour les émulateurs Firebase ; Playwright installé sur la machine pour le bout en bout.

```bash
npm ci
npm test            # tests unitaires
npm run test:rules  # règles Firestore, sur émulateur
npm run test:e2e    # parcours complet, deux navigateurs
npm run build
```

Chaque push sur `main` publie le site (`.github/workflows/deploy.yml`).
