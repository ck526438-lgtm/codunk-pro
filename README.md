# CODUNK PRO

**Suite bureautique locale, gratuite et sans compte** pour Windows : notes Markdown, tâches, outils texte et assistant IA optionnel (Ollama local ou clé API personnelle).

> 100 % gratuit : aucun abonnement, aucun paiement, aucune clé de licence, aucun serveur de vérification d'accès, aucune fonctionnalité verrouillée.
> Local-first : toutes vos données restent sur votre appareil.

Dépôt GitHub : <https://github.com/ck526438-lgtm/codunk-pro>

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
```

### Générer l'installateur Windows

```bash
npm run icon         # (optionnel) régénère resources/icon.png
npm run dist:win     # produit release/CODUNK-PRO-Setup-1.0.0.exe et release/CODUNK-PRO-Portable-1.0.0.exe
```

L'installateur NSIS permet de choisir le dossier d'installation et crée les raccourcis Bureau et Menu Démarrer. La version portable ne nécessite aucune installation.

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
└── renderer/             Interface React 19 + TypeScript
    ├── components/       UI réutilisable (Boutons, Modales, Toasts, Barre latérale…)
    ├── features/         Dashboard, Notes, Tâches, Outils, Assistant, Paramètres
    ├── lib/              Thème, formatage, outils texte purs, rendu Markdown assaini
    └── styles/           Jetons de design (clair/sombre) + styles globaux
tests/unit/               Tests Vitest (outils, schémas, dépôts SQLite/FTS, IA, Markdown)
scripts/generate-icon.mjs Générateur d'icône PNG sans dépendance
```

**Choix techniques** : Electron 45, electron-vite, React 19, TypeScript strict, better-sqlite3 avec FTS5 (recherche plein texte), Zod 4, marked + DOMPurify, lucide-react, electron-builder (NSIS + portable), Vitest.

## Données et sauvegarde

- **Exporter en JSON** : notes actives, tâches et paramètres (sans la clé API).
- **Importer un JSON** : remplace notes, tâches et paramètres connus de façon atomique.
- **Sauvegarder la base (.db)** : copie cohérente du fichier SQLite (via l'API de sauvegarde en ligne).

## Contribuer

Les contributions sont bienvenues : ouvrez une issue ou une pull request sur le dépôt GitHub. Merci de lancer `npm run typecheck` et `npm test` avant toute proposition.

## Licence

[MIT](LICENSE) — © 2026 CODUNK PRO Contributors.
