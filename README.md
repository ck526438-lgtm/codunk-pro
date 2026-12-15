# CODUNK PRO

**Suite bureautique locale, gratuite et sans compte** pour Windows : notes Markdown, tâches, outils texte et assistant IA optionnel (Ollama local ou clé API personnelle).

> 100 % gratuit : aucun abonnement, aucun paiement, aucune clé de licence, aucun serveur de vérification d'accès, aucune fonctionnalité verrouillée.
> Local-first : toutes vos données restent sur votre appareil.

Dépôt GitHub : <https://github.com/ck526438-lgtm/codunk-pro>

- **Site vitrine** : <https://ck526438-lgtm.github.io/codunk-pro/>
- **Application web (dans le navigateur)** : <https://ck526438-lgtm.github.io/codunk-pro/app/>
- **Téléchargements Windows** : <https://github.com/ck526438-lgtm/codunk-pro/releases>

---

## Fonctionnalités

| Module | Ce qu'il fait |
| --- | --- |
| **Tableau de bord** | Vue d'ensemble : nombre de notes, tâches à faire, en retard, terminées, notes récentes. |
| **Notes** | Éditeur Markdown avec aperçu sécurisé, enregistrement automatique, épinglage, tags, recherche plein texte (insensible aux accents), corbeille avec restauration. |
| **Tâches** | Priorités, échéances, statuts (à faire / en cours / terminé), filtres, édition. |
| **Outils texte** | Formateur / minificateur JSON, Base64 (UTF-8), générateur d'UUID v4, générateur de mots de passe avec indicateur de robustesse, compteur de texte. |
| **Assistant IA** (optionnel) | Discussion en streaming avec **Ollama** (100 % local) ou tout fournisseur **compatible OpenAI** via votre propre clé API (BYOK). Désactivé par défaut. |
| **Paramètres** | Thème clair / sombre / système, configuration IA, export/import JSON, sauvegarde de la base, informations. |

## Confidentialité et sécurité

- **Aucune télémétrie**, aucun tracking, aucun appel réseau en dehors du fournisseur d'IA que **vous** configurez.
- La **clé API** est chiffrée par le système (DPAPI via Electron `safeStorage`) dans `%APPDATA%/CODUNK PRO/secret.bin` ; elle n'est jamais renvoyée à l'interface, ni incluse dans les exports.
- Base de données SQLite locale : `%APPDATA%/CODUNK PRO/codunk.db`.
- Processus de rendu isolé (`contextIsolation`, `sandbox`, `nodeIntegration: false`), navigation externe bloquée, permissions refusées, CSP stricte en production.
- Le rendu Markdown est assaini (DOMPurify) avant affichage.
- Toutes les entrées IPC sont validées par des schémas Zod côté processus principal.

## Prérequis

- **Windows 10 / 11** (x64)
- **Node.js ≥ 22** et npm (testé avec Node 26 / npm 11)

## Démarrage rapide

```bash
npm install
npm run dev          # lance l'application en mode développement
```

> Si `npm run dev` ou `npm run dist:win` signale que le binaire Electron est absent (scripts d'installation désactivés par npm), exécutez une fois : `node node_modules/electron/install.js`.

### Vérifications et tests

```bash
npm run typecheck    # TypeScript strict (main + renderer)
npm test             # tests unitaires Vitest
npm run build        # compile main, preload et renderer dans out/
npm run build:web    # construit le site et l'application web dans dist-web/
```

### Générer l'installateur Windows

```bash
npm run icon         # (optionnel) régénère resources/icon.png
npm run dist:win     # produit release/CODUNK-PRO-Setup-1.0.0.exe et release/CODUNK-PRO-Portable-1.0.0.exe
```

L'installateur NSIS permet de choisir le dossier d'installation et crée les raccourcis Bureau et Menu Démarrer. La version portable ne nécessite aucune installation.

## Version web (GitHub Pages)

Le dépôt publie automatiquement sur GitHub Pages (workflow `.github/workflows/pages.yml`, à chaque push sur `main`) :

- une **page vitrine** statique (`web/index.html`, `web/site.css`) ;
- l'**application web complète** (`web/app/`, construite avec Vite dans `dist-web/app/`) : notes, tâches, outils texte, assistant IA optionnel, thème clair/sombre, export/import.

```bash
npm run build:web     # génère dist-web/ (vitrine + application web)
npm run preview:web   # prévisualise l'application web en local
```

Dans la version navigateur, `src/web/api.ts` implémente la même interface `CodunkApi` que le preload Electron, mais stocke les données dans le **localStorage** du navigateur :

- aucune donnée n'est envoyée à un serveur CODUNK (il n'y en a pas) ;
- la **clé API** est conservée dans le localStorage, **non chiffrée** : à éviter sur un ordinateur partagé ;
- pour Ollama depuis le navigateur, autorisez l'origine du site : `OLLAMA_ORIGINS=https://ck526438-lgtm.github.io ollama serve` ;
- l'export/import et la sauvegarde se font par téléchargement de fichiers JSON.

La version Windows reste recommandée pour la base SQLite (FTS5), le chiffrement DPAPI de la clé API et la sauvegarde `.db`.

## Utiliser l'assistant IA (optionnel)

L'application fonctionne pleinement sans IA. Pour l'activer, ouvrez **Paramètres → Assistant IA** :

### Option A — Ollama (100 % local, gratuit)

1. Installez [Ollama](https://ollama.com) puis lancez un modèle, par exemple :
   ```bash
   ollama pull llama3.2
   ollama serve
   ```
2. Dans CODUNK PRO : fournisseur **Ollama (local)**, adresse `http://127.0.0.1:11434`, modèle `llama3.2`.
3. Cliquez sur **Tester la connexion** puis **Enregistrer les paramètres IA**.

### Option B — Fournisseur compatible OpenAI (BYOK)

1. Choisissez **Compatible OpenAI** et saisissez l'adresse HTTPS de votre fournisseur (par défaut `https://api.openai.com/v1`) et le nom du modèle.
2. Collez votre clé API puis **Enregistrer la clé**. Elle est chiffrée localement.
3. **Tester la connexion** vérifie l'accès.

> HTTP n'est autorisé que vers `localhost` / `127.0.0.1` (Ollama). Les autres adresses doivent utiliser HTTPS.

## Architecture

```
src/
├── main/                 Processus principal Electron (Node.js)
│   ├── db/               SQLite (better-sqlite3) : migrations, dépôts notes/tâches/paramètres
│   ├── ipc/              Handlers IPC validés par Zod + enveloppe { ok, data | error }
│   ├── services/         Assistant IA (Ollama / OpenAI), export-import, coffre de clé (safeStorage)
│   ├── security.ts       Verrouillage navigation / permissions / webview
│   └── window.ts         Fenêtre principale (sandbox, contextIsolation)
├── preload/              Pont sécurisé window.codunk (contextBridge)
├── shared/               Types, schémas Zod, canaux IPC, erreurs — partagés main/renderer
├── web/                  Adaptateur navigateur (localStorage) de l'API CodunkApi
└── renderer/             Interface React 19 + TypeScript
    ├── components/       UI réutilisable (Boutons, Modales, Toasts, Barre latérale…)
    ├── features/         Dashboard, Notes, Tâches, Outils, Assistant, Paramètres
    ├── lib/              Thème, formatage, outils texte purs, rendu Markdown assaini
    └── styles/           Jetons de design (clair/sombre) + styles globaux
web/                      Point d'entrée de l'application web + page vitrine statique (GitHub Pages)
.github/workflows/        Déploiement automatique sur GitHub Pages
tests/unit/               Tests Vitest (outils, schémas, dépôts SQLite/FTS, IA, Markdown, API web)
scripts/generate-icon.mjs Générateur d'icône PNG sans dépendance
scripts/build-web.mjs     Construction du site GitHub Pages dans dist-web/
```

**Choix techniques** : Electron 45, electron-vite, React 19, TypeScript strict, better-sqlite3 avec FTS5 (recherche plein texte), Zod 4, marked + DOMPurify, lucide-react, electron-builder (NSIS + portable), Vite (application web), Vitest, GitHub Actions / GitHub Pages.

## Données et sauvegarde

- **Exporter en JSON** : notes actives, tâches et paramètres (sans la clé API).
- **Importer un JSON** : remplace notes, tâches et paramètres connus de façon atomique.
- **Sauvegarder la base (.db)** : copie cohérente du fichier SQLite (via l'API de sauvegarde en ligne).

## Contribuer

Les contributions sont bienvenues : ouvrez une issue ou une pull request sur le dépôt GitHub. Merci de lancer `npm run typecheck` et `npm test` avant toute proposition.

## Licence

[MIT](LICENSE) — © 2026 CODUNK PRO Contributors.
