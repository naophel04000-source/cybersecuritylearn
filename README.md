# Quai Neuf (nom provisoire)

Jeu pour apprendre le réseau et la cybersécurité en agissant : un terminal, un plan animé du bâtiment et des tickets très courts.

## Lancer

```bash
npm install
npm run dev      # jouer en local
npm test         # moteur réseau, terminal et mission
npm run build    # un seul fichier : dist/index.html
npm run e2e      # joue la mission dans un navigateur (Playwright requis)
```

## Organisation

- `src/engine` : réseau, terminal et règles de mission, sans interface
- `src/missions` : une mission = un fichier de données
- `src/ui` : décor, terminal, ticket

## Règles d'interface

1. Une seule consigne à la fois, 20 mots au maximum (vérifié par un test).
2. Le joueur agit avant de lire. Une définition s'ouvre au clic, jamais d'office.
3. Une erreur dit quoi regarder ensuite. Seuls les indices coûtent des XP.
4. Le dernier indice donne toujours la solution.
