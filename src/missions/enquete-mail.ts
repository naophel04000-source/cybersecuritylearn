import type { Mission } from '../engine/mission'
import { office } from './office'

/** Ce qui prouve chaque détail, et où regarder quand la preuve ne tient pas. */
export const PROOFS: Record<string, { text: string; from: string[]; look: string }> = {
  domaine: { text: 'quai9-port.example', from: ['$ whois quai9-port.example'], look: 'demande au terminal depuis quand ce domaine existe.' },
  nom: { text: 'Oda Merrin, cheffe de quai', from: ['quai9.example/equipe'], look: 'cherche où son nom complet et son métier sont écrits.' },
  absence: { text: 'absente jusqu’au 14', from: ['ancre.example/oda.quai'], look: 'cherche ce qu’Oda raconte elle-même.' },
  porte: { text: 'porte B, à 6 h', from: ['ancre.example/photo-214', 'ancre.example/timo.grue'], look: 'ce n’est écrit dans aucun texte. Regarde les images.' },
  logiciel: { text: 'Amarre 3', from: ['emploi.example/quai9-technicien'], look: 'cherche qui parle de nos outils pour attirer du monde.' },
}
const clue = (id: string) => ({ id, text: PROOFS[id]!.text })

export const enqueteMail: Mission = {
  id: 'enquete-mail',
  title: 'Enquête : le mail bien informé',
  open: true,
  xp: 200,
  build: (seed) => office(seed),
  steps: [
    {
      say: 'L’accueil a reçu ce faux mail. D’où sortent ces détails ? Ce [domaine] est-il à nous ?',
      goal: 'Trouve une preuve pour chaque détail souligné.',
      expects: 'case',
      miss: 10,
      board: {
        head: [['De', ['direction@', clue('domaine')]], ['À', ['accueil@quai9.example']]],
        body: [[clue('nom'), ', est ', clue('absence'), '.'], ['Un livreur passe demain ', clue('porte'), '.'], ['Ouvre-lui avec ', clue('logiciel'), '. Merci !']],
      },
      hints: [
        'Pars de notre site, puis cherche sur Phare chaque prénom trouvé.',
        'Un réseau social, une offre d’emploi et une photo en disent trop.',
        'Page Équipe, profil d’Oda, photo de Timo, offre Quai 9, et `whois quai9-port.example`.',
      ],
      check: (a) => {
        if (a.kind !== 'case') return null
        const wrong = Object.entries(PROOFS).filter(([id, p]) => !p.from.includes(a.links[id] ?? ''))
        if (!wrong.length) return null
        const [, first] = wrong[0]!
        return `${wrong.length > 1 ? `${wrong.length} preuves ne tiennent pas` : 'Une preuve ne tient pas'}. « ${first.text} » : ${first.look}`
      },
      solution: () => ({ kind: 'case', links: Object.fromEntries(Object.entries(PROOFS).map(([id, p]) => [id, p.from[0]!])) }),
    },
  ],
  recap: [
    { term: 'OSINT', text: 'croiser des sources publiques' },
    { term: 'Fuites', text: 'offre d’emploi, photo, profil bavard' },
    { term: 'Règle', text: 'jamais sur quelqu’un sans son accord' },
  ],
  practice: 'sudo apt install whois && whois example.com',
}
