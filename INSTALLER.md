# Installer son propre Carnet

À la fin, Carnet tourne à une adresse `….web.app` personnelle, avec sa propre base de notes. Tout se fait dans le navigateur, sans écrire de code ni rien installer. L'offre gratuite de Firebase (Spark) suffit, sans carte bancaire.

Il faut un compte GitHub, un compte Google et un ordinateur. Activer la double authentification sur les deux : qui contrôle l'un de ces comptes peut atteindre les notes.

Les menus de Firebase et de Google changent parfois de nom ou de place ; les noms anglais sont entre parenthèses quand ils aident.

## 1. Copier le projet

1. En haut de la page GitHub de Carnet, cliquer sur **Fork**, puis **Create fork**.
2. Dans la copie, ouvrir l'onglet **Actions** et accepter d'activer les workflows.

La copie est publique, mais ne contiendra ni les notes ni la clé.

## 2. Créer le projet Firebase

Dans la [console Firebase](https://console.firebase.google.com/) :

1. Créer un projet. Son identifiant, modifiable à cette étape seulement, sert en général d'adresse : `mon-carnet` donne `mon-carnet.web.app`. Google Analytics est inutile.
2. Ouvrir **Firestore** et créer une base, en **mode production**, dans une région proche (par exemple `eur3` ou `europe-west9`). La région ne se change plus ensuite. Si un nom de base est demandé, garder `(default)` ; si une édition est demandée, choisir Standard.
3. Sur la page d'accueil du projet, ajouter une application **Web** (`</>`). Si la console propose Firebase Hosting ou demande une adresse de site, accepter et reprendre l'identifiant du projet.
4. Garder de côté le bloc `const firebaseConfig = { … };` affiché à la fin. Il reste visible dans Paramètres du projet → Vos applications. Il n'est pas secret.

## 3. Créer son compte

Toujours dans la console Firebase, ouvrir **Authentication** :

1. Dans **Mode de connexion** (Sign-in method), activer **E-mail/Mot de passe**. Laisser le lien par e-mail désactivé.
2. Dans **Utilisateurs** (Users), ajouter un utilisateur avec son e-mail et un mot de passe long, utilisé nulle part ailleurs.
3. Copier l'**UID** affiché sur sa ligne.
4. Dans **Paramètres** (Settings) → **Actions des utilisateurs** (User actions), décocher la création de comptes. Les visiteurs ne pourront pas s'inscrire ; même inscrits, ils n'auraient accès à aucune note.

## 4. S'autoriser dans la base

Dans **Firestore → Données** (Data) :

1. Tout à gauche, à la racine de la base, créer une collection nommée exactement `proprietaires`, sans accent. Elle ne doit pas se trouver à l'intérieur d'un autre document.
2. Dans **ID du document**, coller l'UID. Le contenu ne compte pas : mettre un champ `nom` au choix si la console en demande un.
3. Enregistrer.

## 5. Créer la clé de publication

Cette clé permet à GitHub de publier le site et les règles de la base. Dans [Google Cloud → Comptes de service](https://console.cloud.google.com/iam-admin/serviceaccounts), choisir le même projet en haut de la page :

1. **Créer un compte de service**, nommé par exemple `carnet-github`.
2. Lui donner ces quatre rôles, et aucun autre :
   - Firebase Hosting Admin
   - Firebase Rules Admin
   - API Keys Viewer
   - Service Usage Consumer
3. Ouvrir le compte créé, puis **Clés → Ajouter une clé → Créer une clé → JSON**. Un fichier se télécharge.

Ce fichier est secret : ne l'envoyer à personne et ne pas l'ajouter au dépôt.

## 6. Régler GitHub

Dans la copie GitHub, ouvrir **Settings → Secrets and variables → Actions** :

| Onglet | Nom | Valeur |
| --- | --- | --- |
| **Variables** → New repository variable | `CARNET_CONFIG` | Le bloc `firebaseConfig` entier de l'étape 2 |
| **Secrets** → New repository secret | `FIREBASE_SERVICE_ACCOUNT` | Tout le contenu du fichier JSON de l'étape 5, ouvert avec un éditeur de texte |

Supprimer ensuite le fichier JSON de l'ordinateur.

## 7. Publier

1. Onglet **Actions** → **Publier Carnet** → **Run workflow**, sur la branche `main`.
2. Attendre que tout soit vert. L'adresse du site s'affiche dans le job `publier`.
3. Ouvrir l'adresse, se connecter avec le compte de l'étape 3 et écrire une note. « Synchronisé » doit s'afficher en haut.

Pour l'ajouter au téléphone et au navigateur, voir [Installer dans le README](README.md#installer).

## Mettre à jour

Quand Carnet évolue, la page GitHub de la copie l'indique : **Sync fork → Update branch**. Les réglages et les notes ne sont pas touchés. Si l'onglet Actions ne montre pas de nouvelle publication dans la minute, relancer l'étape 7.

Exporter une sauvegarde avant (Réglages → Exporter) reste une bonne habitude. Si des fichiers ont été modifiés dans la copie, GitHub peut demander de régler des conflits.

## En cas de problème

| Ce qui s'affiche | Quoi faire |
| --- | --- |
| « CARNET_CONFIG est vide » ou « incomplet » | Refaire la variable à l'étape 6, dans l'onglet **Variables** et non **Secrets** |
| « apiKey contient des caractères masqués » | Recopier le bloc depuis la console Firebase, sans passer par une messagerie |
| « Le secret FIREBASE_SERVICE_ACCOUNT est vide » | Refaire le secret à l'étape 6 |
| « n'est pas une clé du projet » | La clé vient d'un autre projet : refaire l'étape 5 dans le bon |
| Erreur 403 ou « permission » pendant la publication | Vérifier les quatre rôles dans Google Cloud → IAM, puis relancer |
| « there is no Hosting site » | Console Firebase → Hosting → Commencer, puis relancer |
| « E-mail ou mot de passe incorrect » | Vérifier l'utilisateur à l'étape 3 |
| Une erreur `auth/operation-not-allowed` | Activer E-mail/Mot de passe à l'étape 3 |
| « Refusé par la base » | À l'étape 4, vérifier que `proprietaires` est à la racine de la base, à côté de `users` si elle existe déjà, que son nom est exact et que l'ID du document est bien l'UID |
