# Carnet

Mes liens, idées et notes, partagés entre un téléphone Android et plusieurs PC. Page web installable, sans serveur à maintenir : GitHub Pages pour le site, Firebase (offre gratuite) pour les notes et la connexion.

Adresse : https://david-bouyssel.github.io/carnet/

## Installer

**Android** : ouvrir l'adresse dans Chrome, menu ⋮, « Ajouter à l'écran d'accueil », puis « Installer ». Carnet apparaît alors dans le menu Partager, et demande confirmation avant d'enregistrer.

**PC** : dans Carnet, Réglages → Installer Carnet → Sur PC, puis glisser le bouton « + Carnet » dans la barre de favoris. Un clic dessus propose d'enregistrer la page ouverte, avec le texte sélectionné. Quelques sites isolent leurs fenêtres : Carnet s'ouvre alors vide, et il faut y coller l'adresse.

**PC partagé ou professionnel** : cocher « Ne rien garder sur cet appareil » à la connexion. Le favori s'utilise alors avec un onglet Carnet ouvert.

## Ranger

Dans une note, `#cuisine` ajoute un tag et `#cuisine/desserts` un sous-tag. Une note peut avoir plusieurs tags, donc apparaître à plusieurs endroits. Toucher un tag filtre la liste ; `#cuisine` montre aussi ses sous-tags.

- **Par tag** : choisir « Tag » dans le menu de tri. La liste est groupée par tag, « Sans tag » à la fin.
- **En arbre** : choisir « Arborescence » sous la recherche. Les branches se déplient, avec le nombre de notes. Une recherche déplie tout.
- **Renommer ou déplacer** : le crayon à côté d'un tag change son nom sur toutes les notes, sous-tags compris. Renommer `desserts` en `cuisine/desserts` le range dans `cuisine`. Si le nom existe déjà, les deux tags sont réunis. « Annuler » s'affiche quelques secondes.
- **Supprimer** : la corbeille d'une note, ou « Supprimer » dans « Modifier », demande confirmation. « Annuler » s'affiche ensuite quelques secondes.

Après la mise à jour qui apporte les sous-tags, recharger Carnet sur chaque appareil avant d'en créer : une ancienne version encore ouverte transforme `cuisine/desserts` en `cuisine-desserts` quand on y modifie la note.

## Date d'expiration

Facultative, pour tous les types : « Expiration » sous le champ de saisie, ou plus tard dans « Modifier ». Dès le jour choisi (heure de l'appareil), la note passe en rouge en tête de liste, avant les épinglées et quel que soit le tri ; dans l'arborescence, elle reste aussi dans ses tags. Repousser ou effacer la date la remet à sa place. Une date déjà passée met la note en alerte tout de suite. Carnet n'envoie pas de notification.

**Calendrier** : choisir « Calendrier » sous la recherche. Chaque jour du mois montre combien de notes expirent, en rouge jusqu'à aujourd'hui ; toucher un jour affiche ses notes. La recherche et les filtres s'y appliquent. « Ajouter à cette date » prépare la saisie avec le jour choisi.

Une ancienne version de Carnet encore ouverte ne peut plus modifier une note qui a une date : la base refuse, pour ne pas perdre la date. Recharger Carnet sur cet appareil suffit.

## Mettre à jour

Le numéro de version est affiché en petit, en bas à droite. Quand une version plus récente est en ligne, un message « Nouvelle version de Carnet » apparaît à l'ouverture ou au retour dans l'application. « Mettre à jour » recharge la page ; la note en cours de saisie et les notes en attente d'envoi sont gardées.

Le dernier chiffre augmente tout seul à chaque fusion dans `main` qui change l'application (pas pour le README, les tests, les workflows ou les règles). Le calcul est dans `deploy.yml`.

## Sauvegarder et restaurer

Réglages → Exporter télécharge un fichier JSON. Réglages → Importer le relit : une note déjà présente est remplacée, pas dupliquée.

## Favoris du navigateur

Réglages → Favoris du navigateur lit et écrit le fichier HTML de favoris commun à Firefox et Chrome.

- **Importer** : un dossier devient un tag, un sous-dossier un sous-tag, et les tags de Firefox sont repris. Les noms suivent les règles des tags : « Mes recettes » devient `mes-recettes`. La barre personnelle et « Autres favoris » ne deviennent pas des tags. Un lien déjà dans Carnet garde son titre, son texte et sa date, et gagne seulement des tags. La date d'ajout du favori est gardée. Un aperçu s'affiche avant d'écrire, et l'import peut être annulé tant que le panneau de fin est ouvert.
- **Exporter les liens** : seulement les notes de type Lien, sans leur texte, rangées dans des dossiers selon leurs tags. Un lien qui a plusieurs tags est copié dans chaque dossier ; réimporté, il redevient une seule note. Pour une sauvegarde complète, utiliser plutôt Réglages → Exporter.

L'offre gratuite de Firestore accepte 20 000 écritures par jour : au-delà, l'envoi reprend les jours suivants.

## Sécurité

- Le code et `src/config.ts` sont publics, les notes non : `firestore.rules` n'ouvre la base qu'aux comptes déclarés, chacun sur ses propres notes. Pour déclarer un compte, créer à la main un document dans la console Firebase (Firestore → Données), collection `proprietaires`, avec l'UID du compte comme identifiant ; son contenu ne compte pas. Sans ce document, le compte n'a accès à rien.
- Après une modification de `firestore.rules`, le recopier dans la console Firebase (Firestore → Règles → Publier) ; il n'est pas déployé automatiquement.
- Les notes ne sont pas chiffrées de bout en bout : ne pas y mettre de mots de passe.
- La session et la copie hors connexion sont accessibles aux autres pages publiées sous `david-bouyssel.github.io`, car elles partagent la même origine : une faille dans l'une d'elles suffit pour lire et modifier les notes. Seule une adresse propre à Carnet corrige ce point.
- N'importe quel site peut ouvrir Carnet avec une note préremplie : rien n'est écrit sans un clic sur « Enregistrer ».
- **Appareil perdu** : console Firebase → Authentication → désactiver le compte (ou réinitialiser le mot de passe, ce qui ferme toutes les sessions). La copie des notes s'efface quand Carnet est rouvert avec du réseau ; sans réseau, elle reste lisible. Les modifications non synchronisées de cet appareil sont perdues.
- Si une note est modifiée à deux endroits, la dernière version arrivée au serveur gagne.

## Développer

Node 22 ; Java 25 pour les émulateurs Firebase ; `npx playwright install chromium` une fois pour le bout en bout.

```bash
npm ci
npm test            # tests unitaires
npm run test:rules  # règles Firestore, sur émulateur
npm run test:e2e    # parcours complet, deux navigateurs
npm run build
```

Chaque pull request lance tous ces tests (`.github/workflows/tests.yml`). Chaque push sur `main` publie le site (`.github/workflows/deploy.yml`).

## Licence

[MIT](LICENSE).
