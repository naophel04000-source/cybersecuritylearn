import { expect, it } from 'vitest'
import { hourOf } from './logs'
import { same } from './level'

it('accepte une réponse juste, quelle que soit la façon de l’écrire', () => {
  for (const [right, ...ways] of [
    ['lea', 'Léa', ' LEA ', 'léa.', '« Léa »', 'le compte lea', 'c’est Léa'],
    ['4', '4 ports', 'quatre', 'il y en a 4', '04'],
    ['1', 'une', 'la règle 1', 'n° 1'],
    ['3306', 'port 3306', '3306/tcp', 'le port 3306.'],
    ['640', '0640'],
    ['203.0.113.30', '203.0.113.30/24', '203.0.113.30:3333', 'l’adresse 203.0.113.30', '(203.0.113.30)'],
    ['Images/bateaux', 'images/bateaux/', '/home/timo/Images/bateaux', 'le dossier Images/bateaux'],
    ['clients.db', '`clients.db`', '/srv/coffre/clients.db', 'le fichier clients.db'],
    ['mot de passe oublié', 'Mot de passe oublie'],
    ['tech@quai9', 'tech@quai9'],
  ]) for (const way of ways) expect(same(way, right!), `${way} pour ${right}`).toBe(true)
  const night = (given: string) => hourOf('Jan 12 02:13:07 serveur').some((h) => same(given, h))
  for (const way of ['02:13:07', '2:13:07', '02:13', '2h13', '02h13', 'à 2h13', '2 h 13', '2h13m07s', '2h13min']) expect(night(way), way).toBe(true)
})

it('refuse toujours une réponse fausse', () => {
  for (const [given, right] of [
    ['', 'lea'], ['le', 'lea'], ['compte', 'support'], ['hugo', 'lea'], ['lea nina', 'lea'],
    ['5 ports', '4'], ['4 ou 5', '4'], ['trois', '4'], ['v', '4'],
    ['203.0.113.3', '203.0.113.30'], ['203.0.113.30 ou 203.0.113.20', '203.0.113.30'], ['30', '203.0.113.30'],
    ['autresclients.db', 'clients.db'], ['/', '/etc/shadow'], ['Images', 'Images/bateaux'],
  ]) expect(same(given!, right!), `${given} pour ${right}`).toBe(false)
  for (const way of ['2:14', '02:13:08', '2h', '13:02', '213']) expect(hourOf('Jan 12 02:13:07 serveur').some((h) => same(way, h)), way).toBe(false)
})
