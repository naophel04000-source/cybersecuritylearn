import { expect, it } from 'vitest'
import { office, ipOf } from '../missions/office'
import { boot } from '../missions/demo'
import { shell } from './shell'
import { ADMIN } from './shell/disk'
import { decrypt, encrypt, sha256 } from './crypto'

const setup = () => {
  const w = office(7)
  const hosts = boot({}, w)
  const run = (id: string) => (cmd: string) => shell.execute(hosts[id]!, w.net, cmd).lines.map((l) => l.text).join('\n')
  return { w, hosts, poste: run('poste'), serveur: run('serveur'), ip: ipOf(w, 'serveur') }
}

it('calcule de vraies empreintes SHA-256', () => {
  expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  expect(sha256('a'.repeat(200))).toBe(sha256('a'.repeat(200)))
  expect(sha256('é'.repeat(64))).toHaveLength(64)
})
it('ne déchiffre qu’avec le bon mot de passe', () => {
  const secret = encrypt('salaires : été 2026\n', 'bon')
  expect(secret).not.toContain('salaires')
  expect(decrypt(secret, 'bon')).toBe('salaires : été 2026\n')
  expect(decrypt(secret, 'mauvais')).toBeNull()
})
it('dit quand le fichier est resté sur ton poste', () => {
  const { serveur } = setup()
  expect(serveur('ls Documents')).toContain('existe sur ton poste, mais tu es sur serveur')
  expect(serveur('ls absent')).not.toContain('ton poste')
})
it('ouvre une session SSH par mot de passe, puis revient', () => {
  const { hosts, poste } = setup()
  expect(poste('ssh admin@serveur.quai9.lan')).toContain('authenticity')
  poste('yes')
  expect(shell.secret(hosts.poste!)).toBe(true)
  expect(poste('faux')).toContain('try again')
  expect(poste(ADMIN)).toContain('Welcome')
  expect(poste('hostname')).toBe('serveur')
  expect(shell.prompt(hosts.poste!)).toBe('admin@serveur:~$ ')
  expect(poste('sudo tail -n 1 /var/log/auth.log')).toContain('Accepted password for admin')
  expect(poste('exit')).toContain('closed')
  expect(poste('hostname')).toBe('quai9')
})
it('préfère la clé, et n’accepte plus de mot de passe une fois la porte fermée', () => {
  const { poste, serveur } = setup()
  poste('ssh-keygen -t ed25519')
  poste('ssh-copy-id admin@serveur.quai9.lan')
  poste(ADMIN)
  poste('ssh admin@serveur.quai9.lan')
  expect(poste('yes')).toContain('Welcome')
  poste('exit')
  serveur('sudo -i')
  serveur('echo "PasswordAuthentication no" > /etc/ssh/sshd_config')
  // Le réglage n'est lu qu'au redémarrage du service.
  expect(poste('ssh root@serveur.quai9.lan')).toBe('')
  for (const wrong of ['x', 'y', 'z']) poste(wrong)
  serveur('systemctl restart ssh')
  expect(poste('ssh timo@serveur.quai9.lan')).toContain('Permission denied (publickey)')
  poste('chmod 644 .ssh/id_ed25519')
  expect(poste('ssh admin@serveur.quai9.lan')).toContain('UNPROTECTED')
})
it('un pare-feu bloque, laisse passer, et peut enfermer dehors', () => {
  const { poste, serveur, ip } = setup()
  expect(poste(`nc -zv ${ip} 80`)).toContain('succeeded')
  serveur('sudo ufw allow 22/tcp')
  expect(serveur('sudo ufw enable')).toContain('active')
  expect(poste(`nc -zv ${ip} 80`)).toContain('timed out')
  expect(poste(`nc -zv ${ip} 22`)).toContain('succeeded')
  expect(poste(`nmap ${ip}`)).not.toContain('80/tcp')
  expect(serveur('sudo ufw status numbered')).toContain('[ 1] 22/tcp')
  poste('ssh admin@serveur.quai9.lan')
  poste('yes')
  poste(ADMIN)
  expect(poste('sudo ufw delete 1')).toContain('Broken pipe')
  expect(poste('hostname')).toBe('quai9')
})
it('règle par adresse : la première qui correspond décide', () => {
  const { w, poste, serveur, ip } = setup()
  serveur(`sudo ufw deny from ${ipOf(w, 'poste')}`)
  serveur('sudo ufw allow 80')
  serveur('sudo ufw enable')
  expect(poste(`curl http://${ip}`)).toContain('timed out')
  serveur('sudo ufw delete 1')
  expect(poste(`curl -I http://${ip}`)).toContain('200 OK')
})
it('arrêter un service ferme son port', () => {
  const { poste, serveur, ip } = setup()
  expect(serveur('systemctl stop nginx')).toContain('Access denied')
  serveur('sudo systemctl stop nginx')
  expect(serveur('sudo ss -tlnp')).not.toContain(':80')
  expect(poste(`nc -zv ${ip} 80`)).toContain('refused')
})
it('awk garde les colonnes et filtre', () => {
  const { serveur } = setup()
  expect(serveur('awk \'{print $1}\' /var/log/nginx/access.log | sort | uniq -c | sort -rn | head -1')).toMatch(/^ +6 198\.51\.100\.23$/)
  expect(serveur('awk \'$9 == 404 {print $7}\' /var/log/nginx/access.log | head -2')).toBe('/admin\n/wp-login.php')
  expect(serveur('awk -F: \'$3 >= 1000 {print $1}\' /etc/passwd')).toBe('admin')
})
it('une inondation fait tomber le site ; le pare-feu ou la limite de débit le relèvent', () => {
  const { w, poste, serveur } = setup()
  const site = () => poste('curl -I http://serveur.quai9.lan').split('\n')[0]
  w.net.flood = { from: ['198.51.100.9'], rate: 900 }
  expect(site()).toContain('503')
  serveur('sudo ufw allow 80')
  serveur('sudo ufw insert 1 deny from 198.51.100.9')
  serveur('sudo ufw enable')
  expect(site()).toContain('200 OK')
  serveur('sudo ufw delete 1')
  expect(site()).toContain('503')
  serveur('sudo mkdir -p /etc/nginx')
  serveur('sudo -i')
  serveur('echo "limit_req_zone $binary_remote_addr zone=z:10m rate=5r/s;" > /etc/nginx/nginx.conf'.replace(/"/g, "'"))
  serveur("echo 'limit_req zone=z burst=20 nodelay;' >> /etc/nginx/nginx.conf")
  expect(site()).toContain('503') // Pas encore relu.
  serveur('systemctl reload nginx')
  expect(site()).toContain('200 OK')
  expect(poste('ab -n 100 -c 10 http://serveur.quai9.lan/')).toMatch(/Non-2xx responses: +78/)
})
it('sert les fichiers de /var/www/html, avec les droits de nginx', () => {
  const { poste, serveur } = setup()
  serveur('sudo -i')
  serveur('echo secret > /var/www/html/notes.txt')
  expect(poste('curl http://serveur.quai9.lan/notes.txt')).toBe('secret')
  serveur('chmod 600 /var/www/html/notes.txt')
  expect(poste('curl -I http://serveur.quai9.lan/notes.txt')).toContain('403')
  serveur('rm /var/www/html/notes.txt')
  expect(poste('curl -I http://serveur.quai9.lan/notes.txt')).toContain('404')
})
it('trie sur une colonne, et compte les colonnes depuis la fin', () => {
  const { serveur } = setup()
  serveur("echo 'b 2 x' > t; echo 'a 10 y' >> t")
  expect(serveur('sort -k2 -rn t')).toBe('a 10 y\nb 2 x')
  expect(serveur("awk '{print $(NF-1), $NF}' t")).toBe('2 x\n10 y')
})
