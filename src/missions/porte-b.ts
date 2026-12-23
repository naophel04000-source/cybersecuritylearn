import type { Machine } from '../engine/machine'
import type { Mission } from '../engine/mission'
import type { Dir } from '../engine/shell/files'
import { get, messageOf, remove, write } from '../engine/shell/files'
import { shell } from '../engine/shell'
import { accounts, HOST, isEntry, isOriginal, login, readText, restore, ROOT } from '../sites/amarre'
import { ipOf, office } from './office'

const PAYLOAD = "' OR 1=1 -- "
const FIXED = `$req = $db->prepare("SELECT nom FROM agents WHERE nom = ? AND code = ?");
$req->execute([$nom, $code]);`

/** Fichier public qui contient encore les codes, où qu'il ait été déplacé. */
function leak(m: Machine): string | null {
  const codes = accounts(m).map((a) => a.code)
  const walk = (d: Dir, path: string): string | null => {
    for (const [name, node] of Object.entries(d.entries)) {
      const found = node.type === 'dir' ? walk(node, `${path}/${name}`) : !name.endsWith('.php') && codes.some((c) => node.content.includes(`'${c}'`)) ? `${path}/${name}` : null
      if (found) return found
    }
    return null
  }
  try {
    const root = get(m, 'root', ROOT)
    return root.type === 'dir' ? walk(root, '') : null
  } catch (e) {
    messageOf(e)
    return null
  }
}

function closed(m: Machine): string | null {
  // Sans ce filet, un fichier supprimé ou vidé obligerait à tout recommencer.
  if (!readText(m, `${ROOT}/connexion.php`)?.trim()) {
    restore(m)
    return 'Le fichier avait disparu. Inès remet l’original : rouvre-le et corrige-le.'
  }
  for (const [nom, code] of [[PAYLOAD, 'x'], ['x', PAYLOAD], ["timo' -- ", 'x']] as const)
    if (login(m, nom, code).agent !== null) return `L’attaque passe encore : \`${(nom === 'x' ? code : nom).trim()}\` entre sans code. ${isOriginal(m) ? 'Le fichier enregistré n’a pas changé.' : 'Il reste une variable collée dans la requête.'}`
  const timo = accounts(m).find((a) => a.nom === 'timo')
  const real = login(m, 'timo', timo?.code ?? '')
  if (real.error) return `L’attaque échoue, mais la page est cassée. ${real.error}.`
  return real.agent === 'timo' ? null : 'L’attaque échoue, mais Timo n’entre plus avec son vrai code.'
}

/** Le serveur tel qu'il est après une correction réussie. */
function repaired(m: Machine) {
  const path = `${ROOT}/connexion.php`
  write(m, 'root', path, shell.readFile(m, path)!.replace(/^\$req = .*$/m, () => FIXED))
  remove(m, 'root', `${ROOT}/sauvegarde/agents.sql`)
  return m
}

export const porteB: Mission = {
  id: 'porte-b',
  title: 'Opération : ouvre la porte B',
  open: true,
  xp: 250,
  server: true,
  build: (seed) => {
    const w = office(seed)
    w.net.dns![HOST] = ipOf(w, 'serveur')
    return w
  },
  steps: [
    {
      say: 'On nous autorise à attaquer Amarre 3, notre logiciel des portes. À 100 de bruit, tu es repéré.',
      goal: 'Entre sans connaître de code, puis ouvre la porte B.',
      expects: 'web',
      miss: 20,
      noisy: true,
      off: { serveur: 'Hors [périmètre] : attaque depuis ton poste.' },
      table: () => [['Dans le périmètre', 'Interdit'], [HOST, 'tout le reste']],
      hints: [
        'Visite `amarre.quai9.lan`, puis son fichier `/robots.txt` : il dit aux moteurs quoi ignorer.',
        'Tape une apostrophe `\'` dans Nom, puis lis la requête affichée.',
        'Dans Nom, tape `\' OR 1=1 -- ` puis valide : la condition devient toujours vraie.',
      ],
      check: (a) => (a.kind === 'web' && a.flag === 'open' ? null : 'Repéré ! Inès débloque ton adresse et remet le bruit à zéro. Fais moins d’essais au hasard.'),
      solution: () => ({ kind: 'web', flag: 'open' }),
    },
    {
      say: 'Passe côté défense. Chaque page demandée a laissé une ligne dans `/var/log/nginx/access.log`.',
      goal: 'Depuis le serveur, affiche la ligne de ton entrée, avec 5 lignes au plus.',
      expects: 'output',
      seat: 'serveur',
      hints: [
        '`cat` montre tout le fichier. `grep` ne garde que les lignes qui contiennent un mot.',
        'Une page refusée répond 401. Une entrée réussie répond 302.',
        'Tape `grep 302 /var/log/nginx/access.log | head -3` : ton entrée est la première.',
      ],
      check: (a, w) => {
        if (a.kind !== 'output') return null
        const hits = a.lines.filter((l) => l.includes('"GET /'))
        if (!hits.some((l) => isEntry(l, ipOf(w, 'poste')))) return `Ton entrée n’est pas là. Cherche ton adresse, ${ipOf(w, 'poste')}, et le code d’une entrée réussie.`
        // Entrer dix fois laisse dix lignes : elles ne comptent pas contre le joueur.
        return hits.filter((l) => !isEntry(l, ipOf(w, 'poste'))).length > 4 ? `Elle y est, mais noyée dans ${hits.length} lignes. Filtre avec \`grep\`.` : null
      },
      solution: (w) => ({ kind: 'output', lines: [`${ipOf(w, 'poste')} - - [x] "GET /connexion.php?nom=%27 HTTP/1.1" 302 1`] }),
    },
    {
      say: 'Une faille reste : ce que tape un visiteur devient un morceau de la requête. C’est une [injection SQL].',
      goal: 'Corrige `/var/www/amarre/connexion.php` avec `nano`, puis rejoue l’attaque.',
      expects: 'disk',
      seat: 'serveur',
      hints: [
        'Lis `portes.php`, juste à côté. Il envoie le texte à part, sans le coller.',
        'Remplace `query` par `prepare`, chaque `\'$variable\'` par `?`, puis ajoute une ligne `execute`.',
        '`$req = $db->prepare("SELECT nom FROM agents WHERE nom = ? AND code = ?");` puis `$req->execute([$nom, $code]);`',
      ],
      check: (a) => (a.kind === 'disk' ? closed(a.server) : null),
      solution: (w) => ({ kind: 'disk', server: repaired(shell.create(w.net, 'serveur')) }),
    },
    {
      say: 'Autre faille : une sauvegarde oubliée donne tous les codes à qui la télécharge.',
      goal: 'Trouve-la dans `/var/www/amarre`, supprime-la, puis rejoue l’attaque.',
      expects: 'disk',
      seat: 'serveur',
      hints: [
        'Liste les fichiers du site avec `ls -R /var/www/amarre`.',
        'Le fichier s’appelle `agents.sql`. `rm` supprime un fichier.',
        'Tape `rm /var/www/amarre/sauvegarde/agents.sql`.',
      ],
      check: (a) => {
        if (a.kind !== 'disk') return null
        const path = leak(a.server)
        return path ? `Les codes se téléchargent encore à \`${HOST}${path}\`.` : closed(a.server)
      },
      solution: (w) => ({ kind: 'disk', server: repaired(shell.create(w.net, 'serveur')) }),
    },
  ],
  recap: [
    { term: 'Injection SQL', text: 'le texte tapé change la requête' },
    { term: 'Parade', text: 'requête préparée : le texte voyage à part' },
    { term: 'Règle', text: 'jamais sans accord écrit' },
  ],
  practice: `sudo apt install sqlite3 && sqlite3 :memory: "SELECT 'x' = '' OR 1=1"`,
}
