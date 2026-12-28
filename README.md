# Carnet

Mes liens, idées et notes, partagés entre un téléphone Android et plusieurs PC. Page web installable, sans serveur à maintenir : GitHub Pages pour le site, Firebase (offre gratuite) pour les notes et la connexion.

Adresse : https://david-bouyssel.github.io/carnet/

## Installer

**Android** : ouvrir l'adresse dans Chrome, menu ⋮, « Ajouter à l'écran d'accueil », puis « Installer ». Carnet apparaît alors dans le menu Partager.

**PC** : dans Carnet, Réglages → Installer Carnet → Sur PC, puis glisser le bouton « + Carnet » dans la barre de favoris. Un clic dessus enregistre la page ouverte, avec le texte sélectionné.

**PC partagé ou professionnel** : cocher « Ne rien garder sur cet appareil » à la connexion. Le favori s'utilise alors avec un onglet Carnet ouvert.

## Sauvegarder et restaurer

Réglages → Exporter télécharge un fichier JSON. Réglages → Importer le relit : une note déjà présente est remplacée, pas dupliquée.

## Sécurité

- Le code et `src/config.ts` sont publics, les notes non : `firestore.rules` n'ouvre la base qu'à un seul compte. Après une modification de ce fichier, le recopier dans la console Firebase (Firestore → Règles → Publier) ; il n'est pas déployé automatiquement.
- Les notes ne sont pas chiffrées de bout en bout : ne pas y mettre de mots de passe.
- La copie hors connexion est lisible par les autres pages publiées sous `david-bouyssel.github.io`, car elles partagent la même origine.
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
