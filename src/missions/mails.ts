import type { Mission, World } from '../engine/mission'
import { deviceById } from '../engine/network'
import { checkChoice, ipOf, office } from './office'

const settings = (inbox: string, port: number) => () => [['Mes réglages', 'Protocole', 'Port'], ['Réception', inbox, String(port)], ['Envoi', 'SMTP', '587']]
const testPort = (port: number, ok: boolean, wrong: string) => ({
  expects: 'port' as const,
  check: (a: { kind: string; to?: string; port?: number }, w: World) =>
    a.kind !== 'port' ? null : a.to !== ipOf(w, 'serveur') ? 'Ce n’est pas le serveur. Son adresse est sur le plan.' : a.port === port ? null : port === 993 && a.port === 143 ? '143, c’est IMAP sans chiffrement. Ce serveur veut le 993.' : wrong,
  solution: (w: World) => ({ kind: 'port' as const, to: ipOf(w, 'serveur'), port, ok }),
})
const IMAP = 'IMAP : les mails restent sur le serveur'

export const mails: Mission = {
  id: 'mails',
  title: 'Les mails n’arrivent plus',
  xp: 120,
  build: (seed) => {
    const world = office(seed)
    deviceById(world.net, 'serveur').ports = [22, 80, 587, 993]
    return world
  },
  steps: [
    {
      who: 'Léa',
      say: 'Je ne reçois plus mes mails. Le serveur est peut-être éteint ?',
      goal: 'Envoie un ping au serveur.',
      expects: 'ping',
      hints: ['Son adresse est sur le plan.', 'La commande : ping, un espace, puis l’adresse.', 'Recopie après ping l’adresse affichée sous « Serveur ».'],
      check: (a, w) => (a.kind === 'ping' && a.to !== ipOf(w, 'serveur') ? 'Ce n’est pas le serveur. Son adresse est sur le plan.' : null),
      solution: (w) => ({ kind: 'ping', to: ipOf(w, 'serveur'), ok: true }),
    },
    {
      say: 'Il répond. Mais sur une machine, chaque service a son [port].',
      goal: 'Teste son port de réception : `nc -zv <adresse> <port>`',
      table: settings('POP3', 110),
      hints: ['Le port de réception est dans la fiche.', 'Remplace <adresse> et <port>, sans les chevrons.', 'L’adresse est celle du serveur, et le port est 110.'],
      ...testPort(110, false, 'Regarde la ligne « Réception » de la fiche.'),
    },
    {
      say: 'Refusé : aucun service n’écoute sur ce port. Le serveur est passé à IMAP.',
      goal: 'Teste maintenant le port d’IMAP chiffré : 993.',
      hints: ['Même commande, autre port.', 'Remonte dans tes commandes avec la flèche du haut.', 'L’adresse est celle du serveur, et le port est 993.'],
      ...testPort(993, true, 'Bon serveur, mais ce n’est pas le port 993.'),
    },
    {
      say: 'Celui-là est ouvert. Léa lit ses mails au bureau et sur son téléphone.',
      goal: 'Pourquoi IMAP lui convient mieux que POP3 ?',
      expects: 'choice',
      options: [IMAP, 'IMAP envoie aussi les mails', 'IMAP marche sans réseau'],
      hints: ['Ses deux appareils doivent voir les mêmes mails.', 'Où doivent rester les mails pour ça ?', 'Sur le serveur. POP3, lui, les télécharge sur un appareil.'],
      check: checkChoice(IMAP, { 'IMAP envoie aussi les mails': 'Non : l’envoi, c’est SMTP. Pense à ses deux appareils.', 'IMAP marche sans réseau': 'Non : il lit les mails sur le serveur. Pense à ses deux appareils.' }),
      solution: () => ({ kind: 'choice', value: IMAP }),
    },
    {
      who: 'Léa',
      say: 'Mes mails arrivent ! Reste l’envoi, qui passe par SMTP.',
      goal: 'Vérifie que mon port d’envoi est ouvert.',
      table: settings('IMAP', 993),
      hints: ['Le port d’envoi est dans la fiche.', 'Même commande que tout à l’heure, autre port.', 'L’adresse est celle du serveur, et le port est 587.'],
      ...testPort(587, true, 'Regarde la ligne « Envoi » de la fiche.'),
    },
  ],
  recap: [
    { term: 'SMTP', text: 'envoie les mails (587)' },
    { term: 'IMAP', text: 'les lit sur le serveur (993)' },
    { term: 'POP3', text: 'les télécharge (110)' },
  ],
  practice: 'ss -tln',
}
