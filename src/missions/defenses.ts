/** Ce qui menace Quai 9, et les barrières qui l'arrêtent, dans l'ordre où l'attaque les rencontre. Une barrière = un niveau. */
export type Threat = { name: string; how: string; walls: [name: string, level: string][] }
export const THREATS: Threat[] = [
  { name: 'Faux messages', how: 'Un mail ou un appel pressé vise un collègue.', walls: [['Rappeler avant d’agir', 'mot-de-passe-oublie'], ['Contrôler l’expéditeur', 'enveloppe'], ['Lire la vraie adresse', 'faux-mail'], ['Étudier sans ouvrir', 'piece-jointe'], ['Savoir qui a cliqué', 'qui-a-clique']] },
  { name: 'Force brute', how: 'Un robot essaie des milliers de mots de passe.', walls: [['SSH pour ton poste seul', 'pare-feu-precis'], ['Clé obligatoire', 'fermer-ssh'], ['Mots de passe solides', 'mot-de-passe'], ['Bannir après des échecs', 'videur'], ['Voir s’il est entré', 'est-entre']] },
  { name: 'Rançongiciel', how: 'Un programme chiffre tous tes fichiers.', walls: [['Source officielle', 'bon-logiciel'], ['Empreinte vérifiée', 'empreintes'], ['Failles corrigées', 'mise-a-jour'], ['Droits limités', 'droits'], ['Sauvegarde testée', 'sauvegarde']] },
  { name: 'Espion sur le réseau', how: 'Un boîtier se branche et écoute.', walls: [['Réseau découpé', 'sous-reseau'], ['Boîtier repéré', 'intrus'], ['Terminal chiffré', 'ssh'], ['Pages chiffrées', 'espion'], ['Certificat à jour', 'certificat']] },
  { name: 'Fuite de données', how: 'Des fichiers de clients sortent.', walls: [['Services inutiles éteints', 'portes-ouvertes'], ['Base cachée', 'pare-feu'], ['Fichiers chiffrés', 'chiffrer'], ['Photos nettoyées', 'photo-bavarde'], ['Sortie repérée', 'fuite']] },
  { name: 'Retour de l’intrus', how: 'Il a laissé une porte ouverte.', walls: [['Comptes oubliés', 'compte-de-trop'], ['Clés et scripts vérifiés', 'ancien-collegue'], ['Programme démasqué', 'chauffe'], ['Tâche piégée supprimée', 'revient'], ['Preuves à l’abri', 'preuves']] },
  { name: 'Site saturé', how: 'Des milliers de demandes le noient.', walls: [['Lire le code d’erreur', 'codes-web'], ['Bloquer une adresse', 'vague'], ['Limiter le rythme', 'tourniquet']] },
]
