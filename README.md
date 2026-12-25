# Quai Neuf (nom provisoire)

Jeu pour apprendre le réseau et la cybersécurité en agissant : un personnage qui marche dans l'entreprise, de vrais postes de travail (terminal, navigateur, fichiers) et des tickets très courts.

## Jouer

https://naophel04000-source.github.io/cybersecuritylearn/

La partie est gardée dans le navigateur. Aucun compte, aucune donnée envoyée. Dans Réglages, elle se télécharge en fichier et se reprend sur un autre appareil.

## Lancer

```bash
npm install
npm run dev      # jouer en local
npm test         # moteur réseau, terminal et mission
npm run build    # un seul fichier : dist/index.html
npm run e2e      # joue tous les niveaux dans un navigateur (Playwright requis)
```

## Organisation

- `src/engine` : réseau, web du jeu et règles de mission, sans interface
- `src/engine/shell` : le terminal (disque, droits, pipes, commandes) ; tout est simulé, rien ne sort du navigateur
- `src/engine/shell/powershell.ts` et `cisco.ts` : les deux autres terminaux, atteints par `ssh`. Le premier agit sur l'annuaire Windows (`src/engine/domain.ts`), le second sur le switch d'étage (`src/engine/switch.ts`)
- `src/sites` : les sites du web du jeu
- `src/missions` : une mission = un fichier de données
- `src/ui` : les lieux où l'on marche, le plan, le ticket
- `src/ui/desktop` : le bureau d'un ordinateur et ses fenêtres
- `src/ui/Hub.tsx` : le tableau de l'entreprise, en cinq vues (niveaux, tâches du jour, défenses, carnet, réglages)
- `src/ui/sound.ts` : les sons, fabriqués par le navigateur, sans fichier audio
- `src/save.ts` : la sauvegarde. Tout ce qui en est relu passe par `clean`, qui jette ce qui n'a pas la bonne forme

## Campagne

| Chapitre | Lieu | Niveaux | Fichier |
| --- | --- | --- | --- |
| Le support | petit bureau | 11 | `support.ts`, `premier-jour.ts`, `reseau.ts` |
| Le réseau | petit bureau | 10 | `reseau.ts` et les premières missions |
| Les accès | trois étages | 9 | `acces.ts` |
| Les barrières | trois étages | 9 | `barrieres.ts` |
| Les cloisons | trois étages | 10 | `cloisons.ts` |
| La surveillance | siège | 11 | `surveillance.ts` |
| Le domaine | siège | 12 | `domaine.ts` |
| L'attaque | siège | 1 | `porte-b.ts` |
| L'enquête | siège | 9 | `enquete.ts`, `enquete-mail.ts` |

Les lieux sont dessinés à partir de `src/ui/places.ts` (positions) et `src/missions/company.ts` (appareils). Un test vérifie qu'aucun niveau n'attend une commande jamais montrée avant.

L'ordre est dans `src/missions/index.ts`. Un niveau s'écrit avec trois sortes d'étapes (`act`, `find`, `pick`, dans `level.ts`), et `logs.ts` fabrique ses journaux. Les tests jouent chaque niveau avec 25 parties différentes, et `node e2e/niveaux.mjs [id…]` le rejoue dans un navigateur. `node e2e/campagne.mjs [premier] [dernier]` enchaîne les niveaux dans une même partie, avec des rechargements de page.

Dans l'histoire, on est toujours le 12 janvier 2026, à l'heure réelle (`now()` dans `src/engine/host.ts`).

## Revenir chaque jour

- **Tâches du jour** (`src/missions/quotidien.ts`) : trois gestes déjà appris, redemandés sans donner la commande. Le tirage prend d'abord les moins récents, puis les niveaux les moins bien réussis. Une tâche reprend l'étape d'un niveau : il suffit d'écrire sa nouvelle consigne.
- **Défenses** (`src/missions/defenses.ts`) : neuf menaces et les barrières qui les arrêtent. Une barrière est un niveau réussi : c'est à la fois l'état de l'entreprise et l'arbre de compétences.

## Règles d'interface

1. Une seule consigne à la fois, 20 mots au maximum (vérifié par un test).
2. Le joueur agit avant de lire. Une définition s'ouvre au clic, jamais d'office.
3. Une erreur dit quoi regarder ensuite. Les indices coûtent des XP ; dans une enquête, une conclusion fausse aussi.
4. Le dernier indice donne toujours la solution.
5. Avant chaque mission, une démonstration : Inès fait le geste sur un autre exemple, à l'écran, puis le joueur le refait seul. Elle se passe, se revoit gratuitement et ne montre jamais la réponse (`src/missions/demos.ts`).
6. Une réponse juste est acceptée comme le joueur l'écrit : accents, guillemets, « 2h13 », chemin complet (`same` dans `level.ts`).
7. Une étape faite en avance compte. Si le joueur a effacé ce qu'il fallait garder, le ticket le dit et propose « Recommencer » ; le même bouton est sur la carte des niveaux.

## Petits écrans

- En dessous de 30 lignes de texte de haut (téléphone couché, clavier ouvert, page très agrandie), `App.tsx` pose `data-short` sur la page. Couché, le ticket passe à gauche de l'ordinateur ; clavier ouvert, il ne reste que la consigne et le terminal.
- Au doigt, le terminal ajoute les touches qui manquent au clavier : Tab, flèches, `-`, `/`, `|`, `~` et Ctrl+C.
- Un appareil à rejoindre hors de l'écran est annoncé au bord, une fenêtre à ouvrir par une flèche dans la barre des tâches.

## Un format par type de mission

- **Réseau et défense (acte 1 et 2)** : le ticket. Une étape à la fois, une panne à comprendre et à réparer.
- **OSINT** : l'enquête. Une question, aucun pas-à-pas. Le joueur fouille le web du jeu, épingle ses indices sur un tableau, les relie et conclut. La note dépend des preuves.
- **Attaque** : l'opération. Un périmètre autorisé, un objectif, plusieurs chemins possibles et une jauge de bruit. À la fin, le joueur revoit son attaque côté défense, dans les logs, puis corrige la faille.
- **Leçon courte** : seulement quand une notion se simule mal ou serait trop compliquée à jouer.

Toutes les cibles sont simulées : aucune mission ne contacte une vraie machine ni ne porte sur une vraie personne.
