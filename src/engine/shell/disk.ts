import type { FileNode, Machine } from '../machine'
import { deviceById, isClientPc, type Network } from '../network'
import { HOST, install } from '../../sites/amarre'
import { setPassword } from '../host'
import { dir, file } from './files'

/** Compte normal de chaque machine : celui qu'on retrouve en quittant root. */
export const userOf = (device: string) => (device === 'poste' ? 'tech' : isClientPc(device) ? device.slice(3) : 'admin')

// 198.51.100.0/24 est réservé à la documentation : aucune machine réelle n'est visée.
const ATTACKER = '198.51.100.23'

const two = (n: number) => String(n).padStart(2, '0')

function authLog(tech: string) {
  const line = (time: string, text: string) => `Jan 12 ${time} serveur ${text}`
  const tries = ['root', 'root', 'admin', 'test', 'root', 'oracle', 'ubuntu', 'root', 'guest', 'root', 'admin', 'postgres']
  return [
    line('07:58:12', `sshd[1042]: Accepted password for admin from ${tech} port 51544 ssh2`),
    line('07:58:12', 'sshd[1042]: pam_unix(sshd:session): session opened for user admin(uid=1000) by (uid=0)'),
    line('08:03:40', 'sudo:    admin : TTY=pts/0 ; PWD=/home/admin ; USER=root ; COMMAND=/usr/bin/systemctl restart nginx'),
    ...tries.map((user, i) => line(`03:14:${two(i * 4 + 2)}`, `sshd[${1210 + i}]: Failed password for ${['root', 'admin'].includes(user) ? '' : 'invalid user '}${user} from ${ATTACKER} port ${40122 + i * 6} ssh2`)),
    line('09:20:05', `sshd[1388]: Failed password for admin from ${tech} port 51902 ssh2`),
    line('09:20:11', `sshd[1388]: Accepted password for admin from ${tech} port 51902 ssh2`),
    '',
  ].sort((a, b) => (a && b ? a.localeCompare(b) : a ? -1 : 1)).join('\n')
}

function accessLog(tech: string) {
  const browser = 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0'
  const hits: [string, string, string, number, number, string][] = [
    [ATTACKER, '03:15:01', '/', 200, 612, 'curl/7.88.1'],
    [ATTACKER, '03:15:02', '/admin', 404, 162, 'curl/7.88.1'],
    [ATTACKER, '03:15:02', '/wp-login.php', 404, 162, 'curl/7.88.1'],
    [ATTACKER, '03:15:03', '/.env', 404, 162, 'curl/7.88.1'],
    [ATTACKER, '03:15:04', '/backup.zip', 404, 162, 'curl/7.88.1'],
    [ATTACKER, '03:15:05', '/../../etc/passwd', 400, 166, 'curl/7.88.1'],
    [tech, '08:01:22', '/', 200, 612, browser],
    [tech, '08:01:23', '/favicon.ico', 404, 162, browser],
    [tech, '08:04:10', '/', 304, 0, browser],
    [tech, '09:21:47', '/', 200, 612, browser],
  ]
  return hits.map(([ip, time, path, status, size, agent]) => `${ip} - - [12/Jan/2026:${time} +0100] "GET ${path} HTTP/1.1" ${status} ${size} "-" "${agent}"\n`).join('')
}

/** Mot de passe du compte admin du serveur, donné au joueur par la mission SSH. */
export const ADMIN = 'Grue-Bleue-42'

const NOTES = `Pense-bête
- Mon adresse : ip a
- Ma sortie vers les autres réseaux : ip route
- Tester une machine : ping puis son adresse
- Site interne : http://intranet.quai9.lan
`
const PROCEDURE = `Un poste n'a plus de réseau
1. Le câble est-il branché ?
2. Le poste a-t-il une adresse ?
3. La passerelle répond-elle au ping ?
4. Un nom de site est-il traduit en adresse ?
Avance dans cet ordre, sans sauter d'étape.
`
const MATERIEL = `nom;type;lieu
quai9;poste;bureau
imprimante;imprimante;bureau
serveur;serveur;bureau
camera;camera;quai
router;router;local technique
`
const BASHRC = `# Lu par bash à chaque ouverture du terminal.
# Un nom qui commence par un point est caché : ls -a le montre.
`
const SSHD = `# Réglages du serveur SSH. À relire avec : sudo systemctl restart ssh
Port 22
PermitRootLogin yes
PasswordAuthentication yes
PubkeyAuthentication yes
`
const INDEX = `<!DOCTYPE html>
<html lang="fr">
<head><title>Quai 9</title></head>
<body><h1>Intranet Quai 9</h1><p>Le serveur fonctionne.</p></body>
</html>
`

export function create(net: Network, device: string): Machine {
  deviceById(net, device)
  const hostname = device === 'poste' ? 'quai9' : device
  const user = userOf(device)
  const home = `/home/${user}`
  const tech = net.devices.find((d) => d.id === 'poste')?.nics[0]?.ip ?? '192.168.1.20'

  const app = device === 'serveur' && net.dns?.[HOST] ? install(net) : null
  const mine: Record<string, FileNode> =
    device === 'poste'
      ? {
          'notes.txt': file(NOTES, user),
          Documents: dir({ 'panne-reseau.txt': file(PROCEDURE, user), 'materiel.csv': file(MATERIEL, user) }, user),
          Images: dir({}, user),
          'Téléchargements': dir({}, user),
        }
      : device === 'serveur'
        ? { 'a-faire.txt': file('Lire /var/log/auth.log : beaucoup d’échecs cette nuit.\n', user) }
        : isClientPc(device)
          ? { Documents: dir({}, user), Images: dir({}, user), 'Téléchargements': dir({}, user) }
          : {}
  const log = {
    syslog: file(`Jan 12 07:55:01 ${hostname} systemd[1]: Reached target multi-user.target - Multi-User System.\n`, 'root', 0o640),
    ...(device === 'serveur' && {
      'auth.log': file(authLog(tech), 'root', 0o640),
      nginx: dir({ 'access.log': file(accessLog(tech), 'www-data') }, 'root'),
    }),
  }

  const root = dir(
    {
      bin: dir({}, 'root'),
      dev: dir({ null: file('', 'root', 0o666) }, 'root'),
      etc: dir(
        {
          hostname: file(`${hostname}\n`, 'root'),
          hosts: file(`127.0.0.1 localhost\n127.0.1.1 ${hostname}\n`, 'root'),
          'os-release': file('PRETTY_NAME="Ubuntu 24.04 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nID=ubuntu\nID_LIKE=debian\n', 'root'),
          passwd: file(
            [
              'root:x:0:0:root:/root:/bin/bash',
              'daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin',
              'www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin',
              'sshd:x:101:65534::/run/sshd:/usr/sbin/nologin',
              `${user}:x:1000:1000::${home}:/bin/bash\n`,
            ].join('\n'),
            'root',
          ),
          ssh: dir({ sshd_config: file(SSHD, 'root') }, 'root'),
          default: dir({ ufw: file('DEFAULT_INPUT_POLICY="DROP"\nDEFAULT_OUTPUT_POLICY="ACCEPT"\n', 'root') }, 'root'),
          ufw: dir({ 'ufw.conf': file('ENABLED=no\nLOGLEVEL=low\n', 'root'), 'user.rules': file('*filter\nCOMMIT\n', 'root', 0o640) }, 'root'),
          'resolv.conf': file('nameserver 127.0.0.53\nsearch quai9.lan\n', 'root'),
          shadow: file(`root:*:20465:0:99999:7:::\n${user}:!:20465:0:99999:7:::\n`, 'root', 0o640),
        },
        'root',
      ),
      home: dir({ [user]: dir({ '.bashrc': file(BASHRC, user), ...mine }, user, 0o750) }, 'root'),
      root: dir({}, 'root', 0o700),
      tmp: dir({}, 'root', 0o1777),
      usr: dir({ bin: dir({}, 'root'), local: dir({ bin: dir({}, 'root') }, 'root') }, 'root'),
      var: dir({ log: dir(log, 'root'), ...(app && { lib: app.lib }), ...(device === 'serveur' && { www: dir({ html: dir({ 'index.html': file(INDEX, 'root') }, 'root'), ...(app && { amarre: app.www }) }, 'root') }) }, 'root'),
    },
    'root',
  )
  const machine: Machine = { device, hostname, user, home, cwd: home, root, history: [], contacted: [], services: {}, procs: [], listens: deviceById(net, device).ports ?? [] }
  if (device === 'serveur') setPassword(machine, 'admin', ADMIN)
  return machine
}
