import { beforeEach, describe, expect, it } from 'vitest'
import { office } from '../../missions/office'
import type { Machine } from '../machine'
import { deviceById } from '../network'
import { shell } from '.'
import { FILE_COMMANDS } from './fileCommands'
import { MANUAL } from './manual'
import { NETWORK_COMMANDS } from './networkCommands'
import { glob, matcher } from './parse'
import { SERVER_COMMANDS } from './serverCommands'

const { net } = office(7)
const ip = (id: string) => deviceById(net, id).nics[0]!.ip
let m: Machine
const sh = (line: string) => shell.execute(m, net, line).lines.map((l) => l.text).join('\n')

beforeEach(() => {
  m = shell.create(net, 'poste')
})

describe('ligne de commande', () => {
  it('enchaîne les tubes', () => {
    expect(sh('cut -d: -f1 /etc/passwd | sort -r | head -n 1')).toBe('www-data')
    expect(sh('echo "b\na\nb" | sort | uniq -c')).toBe('      1 a\n      2 b')
    expect(sh('cat notes.txt | grep -c -i PING')).toBe('1')
  })
  it('redirige, ajoute, relit et sépare les erreurs', () => {
    expect(sh('echo un > f; echo deux >> f; cat f; wc -l < f')).toBe('un\ndeux\n2')
    expect(sh('ls absent 2> err; cat err')).toContain('Aucun fichier')
    expect(sh('ls absent > tout 2>&1; wc -l tout')).toBe('1 tout')
    expect(sh('cat absent | wc -l')).toBe('cat: absent: Aucun fichier ou dossier de ce type\n0')
    expect(sh('cat f > f; wc -l f')).toBe('0 f')
  })
  it('respecte && et ||', () => {
    expect(sh('ls absent 2>/dev/null && echo oui')).toBe('')
    expect(sh('ls absent 2>/dev/null || echo non')).toBe('non')
    expect(sh('cd absent; echo $?')).toMatch(/\n1$/)
  })
  it('lit guillemets, variables et échappements', () => {
    expect(sh(`echo "$HOME  a" '$HOME' \\$USER ~ "~" $USER`)).toBe('/home/tech  a $HOME $USER /home/tech ~ tech')
    expect(sh('touch "a b"; ls a\\ b')).toBe("'a b'")
    expect(sh('echo "a | b > c"')).toBe('a | b > c')
    expect(sh('echo l’été a2>b; cat b')).toBe('l’été a2')
    expect(sh("echo c'est")).toContain('jamais fermé')
  })
  it('refuse une syntaxe incomplète sans rien lancer', () => {
    for (const line of ['| ls', 'ls |', 'ls >', 'ls &&', 'ls ;; ls', 'ls &', 'echo $(ls)']) expect(sh(`touch x; ${line}`)).toContain('erreur de syntaxe')
    expect(sh('ls x')).toContain('Aucun fichier')
  })
  it('développe les jokers, sauf entre guillemets', () => {
    sh('mkdir d; touch a.txt b.txt c.log d/e.txt')
    expect(sh('echo *.txt')).toBe('a.txt b.txt notes.txt')
    expect(sh('echo "*.txt" *.rien */*.txt')).toBe('*.txt *.rien d/e.txt Documents/panne-reseau.txt')
    expect(sh('echo ~/a.*')).toBe('/home/tech/a.txt')
    expect(sh('ls -d .*')).toBe('.bashrc')
  })
  it('ne se fige pas sur un motif piégé', () => {
    const long = 'a'.repeat(5000)
    expect(glob('*a'.repeat(50) + 'b', long)).toBe(false)
    expect(matcher('a*'.repeat(50) + 'b')(long)).toBe(false)
  })
})

describe('grep', () => {
  it('comprend les motifs usuels', () => {
    const hit = (p: string, s: string, o = {}) => matcher(p, o)(s)
    expect([hit('^ab*c$', 'abbc'), hit('^ab*c$', 'xabbc'), hit('a.c', 'zabcz'), hit('^$', ''), hit('^$', 'a')]).toEqual([true, false, true, true, false])
    expect([hit('[0-9][^a]', '4b'), hit('[0-9][^a]', '4a'), hit('a\\.b', 'axb'), hit('A[B]', 'ab', { ignoreCase: true })]).toEqual([true, false, false, true])
    expect([hit('x|b+$', 'abb', { extended: true }), hit('x|y+', 'abb', { extended: true })]).toEqual([true, false])
  })
  it('fouille un dossier, inverse et numérote', () => {
    expect(sh('grep -rn "Le câble" .')).toBe('./Documents/panne-reseau.txt:2:1. Le câble est-il branché ?')
    expect(sh('grep -v bureau Documents/materiel.csv')).toBe('nom;type;lieu\ncamera;camera;quai\nrouter;router;local technique')
  })
})

describe('fichiers et droits', () => {
  it('se déplace', () => {
    expect(sh('cd Documents; pwd; cd ..; pwd; cd /; cd -')).toBe('/home/tech/Documents\n/home/tech\n/home/tech')
    expect(sh('cd notes.txt')).toBe('bash: cd: notes.txt: N’est pas un dossier')
    sh('cd Documents')
    expect(shell.prompt(m)).toBe('tech@quai9:~/Documents$ ')
  })
  it('refuse lecture, écriture et entrée sans droit', () => {
    expect(sh('cat /etc/shadow')).toBe('cat: /etc/shadow: Permission non accordée')
    expect(sh('echo x > /etc/hosts')).toBe('bash: /etc/hosts: Permission non accordée')
    expect(sh('sudo echo x > /etc/hosts')).toBe('bash: /etc/hosts: Permission non accordée')
    expect(sh('cd /root')).toContain('Permission non accordée')
    expect(sh('rm /etc/hostname')).toContain('Permission non accordée')
    expect(sh('chmod 777 /etc/shadow')).toContain('Opération non permise')
    expect(sh('sudo cat /etc/shadow')).toContain('root:*')
    expect(sh('chmod 000 notes.txt; cat notes.txt')).toContain('Permission non accordée')
  })
  it('chmod octal et symbolique', () => {
    expect(sh('chmod 640 notes.txt; ls -l notes.txt')).toMatch(/^-rw-r----- +1 tech tech \d+ /)
    expect(sh('chmod u+x,g-r,o=w notes.txt; ls -l notes.txt')).toMatch(/^-rwx----w- /)
  })
  it('copie, déplace, supprime', () => {
    sh('cp -r Documents copie; mv copie Images; mv notes.txt Images/n.txt')
    expect(sh('ls Images Images/copie')).toBe('Images:\ncopie  n.txt\n\nImages/copie:\nmateriel.csv  panne-reseau.txt')
    expect(sh('cp Documents x')).toContain('-r non spécifié')
    expect(sh('cp -r Images Images/copie')).toContain('dans lui-même')
    expect(sh('mv Images Images/copie')).toContain('dans lui-même')
    expect(sh('rm Images')).toContain('est un dossier')
    expect(sh('rm -r Images; rm -f absent; find . -name "n*"')).toBe('find n’a rien trouvé à partir d’ici.')
  })
  it('refuse rm -rf / et survit à un disque vidé', () => {
    expect(sh('sudo rm -rf /')).toContain('dangereux')
    expect(sh('sudo rm -rf --no-preserve-root /')).toContain('option non reconnue')
    expect(sh('ls /etc/hosts')).toBe('/etc/hosts')
    sh('sudo rm -rf /*')
    expect(sh('ls /')).toBe('')
    expect(sh('ls; cd; cat ~/notes.txt; nano a')).toContain('Aucun fichier')
    expect(shell.execute(m, net, `ping ${ip('serveur')}`).ping?.ok).toBe(true)
    expect(shell.complete(m, 'cat no').options).toEqual([])
    expect(shell.prompt(m)).toBe('tech@quai9:~$ ')
  })
  it('accepte les noms piégés, même après une sauvegarde', () => {
    sh('echo p > __proto__; echo c > constructor; mkdir -p hasOwnProperty/toString')
    m = JSON.parse(JSON.stringify(m))
    expect(sh('cat __proto__ constructor; ls hasOwnProperty')).toBe('p\nc\ntoString')
    expect(sh('cat toString')).toContain('Aucun fichier')
    expect(sh('mv __proto__ constructor; cat constructor; ls __proto__')).toMatch(/^p\n.*Aucun fichier/)
    for (const line of ['constructor', '__proto__', 'man constructor', 'ping constructor', 'curl constructor', 'echo $constructor']) expect(() => sh(line)).not.toThrow()
  })
  it('garde nano sous sudo capable d’enregistrer', () => {
    expect(shell.execute(m, net, 'nano /etc/hosts').edit).toBe('/etc/hosts')
    expect(shell.writeFile(m, '/etc/hosts', 'x')).toBe('Permission non accordée')
    shell.execute(m, net, 'sudo nano /etc/hosts')
    expect(shell.writeFile(m, '/etc/hosts', `${ip('serveur')} serveur\n`)).toBeNull()
    expect(shell.execute(m, net, 'ping serveur').ping?.to).toBe(ip('serveur'))
    expect(shell.readFile(m, '/etc/shadow')).toBeNull()
    expect(shell.writeFile(m, 'neuf.txt', 'a')).toBeNull()
    expect(shell.readFile(m, '~')).toBeNull()
  })
  it('borne la taille des fichiers', () => {
    sh('echo aaaaaaaaaaaaaaaaaaaa > a')
    for (let i = 0; i < 20; i++) sh('cat a a > b && mv b a')
    expect(sh('cat a a > b')).toContain('Aucun espace')
  })
})

describe('réseau', () => {
  it('ping par nom, et remplit la table ARP', () => {
    const out = shell.execute(m, net, 'ping intranet.quai9.lan | grep ttl && echo fini')
    expect(out.ping).toMatchObject({ ok: true, to: ip('serveur') })
    expect(out.lines).toHaveLength(4)
    expect(m.contacted).toEqual([ip('serveur')])
    expect(sh('ip neigh')).toContain(ip('serveur'))
    expect(sh('ping -c 3 rien.lan')).toBe('ping: rien.lan: Nom ou service inconnu')
  })
  it('garde les repères du moteur', () => {
    expect(shell.execute(m, net, 'pwd; ip a').lines.some((l) => l.mark === 'address')).toBe(true)
  })
  it('nc, traceroute, DNS et curl', () => {
    expect(shell.execute(m, net, 'nc -zv intranet.quai9.lan 80').port).toEqual({ to: ip('serveur'), port: 80, ok: true })
    const hops = sh(`traceroute ${ip('camera')}`).split('\n').slice(1).map((l) => l.trim().split(/\s+/)[1])
    expect(hops).toEqual([ip('router'), ip('camera')])
    expect(sh('dig +short wiki.example')).toBe('203.0.113.30')
    expect(sh('nslookup rien.lan')).toContain('NXDOMAIN')
    expect(sh('curl -I http://intranet.quai9.lan/')).toMatch(/^HTTP\/1\.1 \d{3}/)
    expect(sh('curl rien.lan')).toBe('curl: (6) Could not resolve host: rien.lan')
    expect(sh(`curl http://${ip('imprimante')}`)).toContain('Connection refused')
    m = shell.create(net, 'serveur')
    expect(sh('ss -tln')).toContain('0.0.0.0:22')
  })
})

describe('terminal', () => {
  it('complète commandes et chemins', () => {
    expect(shell.complete(m, 'whoa')).toEqual({ value: 'whoami ', options: [] })
    expect(shell.complete(m, 'cat no').value).toBe('cat notes.txt ')
    expect(shell.complete(m, 'ls | gr').value).toBe('ls | grep ')
    expect(shell.complete(m, 'cat Doc').value).toBe('cat Documents/')
    expect(shell.complete(m, 'cat ~/Documents/p').value).toBe('cat ~/Documents/panne-reseau.txt ')
    expect(shell.complete(m, 'cat < no').value).toBe('cat < notes.txt ')
    sh('touch "essai un.txt" "essai deux.txt"')
    expect(shell.complete(m, 'cat ess')).toEqual({ value: 'cat essai\\ ', options: ['essai deux.txt', 'essai un.txt'] })
    expect(shell.complete(m, 'cat essai\\ u').value).toBe('cat essai\\ un.txt ')
    expect(shell.complete(m, 'cat zzz')).toEqual({ value: 'cat zzz', options: [] })
  })
  it('passe root puis revient', () => {
    sh('sudo -i')
    expect(shell.prompt(m)).toBe('root@quai9:~# ')
    expect(shell.execute(m, net, 'exit').exit).toBeUndefined()
    expect(shell.prompt(m)).toBe('tech@quai9:~$ ')
    expect(shell.execute(m, net, 'exit; pwd')).toEqual({ lines: [], exit: true })
  })
  it('oriente depuis une commande inconnue', () => {
    expect(sh('ipconfig')).toBe('ipconfig : commande introuvable\nCommande Windows. Sous Linux : ip a')
    expect(sh('vim a')).toContain('nano')
    expect(sh('LS')).toContain('majuscules : ls')
  })
  it.each([['ls-la', 'ls -la'], ['cd..', 'cd ..'], ['cd.. Documents', 'cd .. Documents'], ['sl', 'ls'], ['gerp', 'grep'], ['mkdri a', 'mkdir'], ['ipa', 'ip']])('devine la faute de frappe : %s', (typed, meant) => {
    expect(sh(typed)).toContain(` : ${meant}`)
  })
  it('dit quand le chemin part d’un autre dossier', () => {
    const lost = 'Ce chemin part de ton dossier, mais tu es dans ~/Documents. Reviens avec : cd'
    expect(sh('cd Documents; cat Documents/*.csv')).toBe(`cat: Documents/*.csv: Aucun fichier ou dossier de ce type\n${lost}`)
    expect(sh('echo ok > Documents/vu.txt')).toContain(lost)
    expect(sh('cat absent.txt')).not.toContain('Reviens')
    expect(sh('cd; cat Documents/absent.txt')).not.toContain('Reviens')
  })
  it.each([
    ['ls documents', 'Le nom exact : Documents'],
    ['cd Images/vidéos', 'Le nom exact : Images/videos'],
    ['cd Images/vidéo', 'Tu voulais dire : Images/videos ?'],
    ['cd /Images/videos', 'Sans lui : Images/videos'],
    ['cd vidéo', 'rangé plus loin : Images/videos'],
    ['cd absent', 'Pour voir ce qu’il y a ici : ls'],
  ])('oriente vers le bon nom : %s', (typed, hint) => {
    sh('mkdir Images/videos')
    expect(sh(typed)).toContain(hint)
  })
  it('accepte les options que tout le monde tape', () => {
    sh('mkdir d; echo abc > d/gros; echo a > d/.cache; touch d/vide')
    expect(sh('ls -A d')).toBe('.cache  gros  vide')
    expect(sh('ls -S d')).toBe('gros  vide')
    expect(sh('ls -ltr d').split('\n')).toHaveLength(3)
    expect(sh('cp -pv d/gros d/copie')).toBe("'d/gros' -> 'd/copie'")
    expect(sh('cp -p d e')).toContain('-r non spécifié')
    expect(sh('mv -v d/copie d/autre')).toBe("'d/copie' -> 'd/autre'")
    expect(sh('grep -m 1 . /etc/passwd').split('\n')).toHaveLength(1)
    expect(sh('hostname -I')).toBe(ip('poste'))
    expect(sh('ip -4 addr show eth0')).toContain(ip('poste'))
    expect(sh('ip a show eth0')).not.toContain('127.0.0.1')
    expect(sh('ip link')).toContain('link/ether')
    expect(sh('ip a show eth9')).toContain('inconnue ici')
  })
  it('complète un nom court, et dit quel serveur DNS a répondu', () => {
    expect(sh('ping -c 1 serveur')).toContain('PING serveur (')
    expect(sh('curl -I http://intranet')).toContain('200 OK')
    expect(sh('curl -i http://intranet')).toMatch(/200 OK[^]*<h1>/)
    expect(sh('ping http://wiki.example/page')).toContain('Donne seulement le nom : wiki.example')
    sh(`echo "nameserver ${ip('router')}" | cat - > r; sudo cp r /etc/resolv.conf`)
    expect(sh('nslookup wiki.example')).toContain(`Server:\t\t${ip('router')}`)
    expect(sh('ping serveur')).toContain('Nom ou service inconnu')
  })
  it('ne prend pas un numéro pour un autre', () => {
    sh('touch ticket-01.txt ticket-02.txt')
    expect(sh('cat ticket-09.txt')).toBe('cat: ticket-09.txt: Aucun fichier ou dossier de ce type')
  })
  it('ne devine rien au hasard', () => expect(sh('cowsay salut')).toContain('Tape help'))
  it('Ctrl+C abandonne une question ou une ligne', () => {
    sh('passwd')
    expect(shell.secret(m)).toBe(true)
    expect(shell.execute(m, net, '^C')).toEqual({ lines: [] })
    expect(shell.prompt(m)).toBe('tech@quai9:~$ ')
    sh('touch jamais^C')
    expect(sh('ls')).not.toContain('jamais')
  })
  it('efface et garde l’historique', () => {
    expect(shell.execute(m, net, 'ls; clear')).toEqual({ lines: [], clear: true })
    expect(sh('history')).toBe('    1  ls; clear\n    2  history')
  })
  it('documente chaque commande, avec un exemple qui marche', () => {
    expect(Object.keys({ ...FILE_COMMANDS, ...NETWORK_COMMANDS, ...SERVER_COMMANDS }).filter((n) => !Object.hasOwn(MANUAL, n))).toEqual([])
    for (const [name, { example }] of Object.entries(MANUAL)) {
      m = shell.create(net, 'poste')
      sh('echo a > copie.txt')
      const { lines } = shell.execute(m, net, example)
      // Les commandes du serveur ont besoin de fichiers qu'une mission dépose : leur exemple doit au moins être bien écrit.
      if (Object.hasOwn(SERVER_COMMANDS, name)) expect(lines.filter((l) => l.text.startsWith('Exemple :') || l.text.includes('introuvable')), example).toEqual([])
      else expect(lines.filter((l) => l.tone === 'error'), example).toEqual([])
    }
  })
  it('crée une machine pour chaque appareil', () => {
    for (const { id } of net.devices) {
      m = shell.create(net, id)
      expect(sh('hostname')).toBe(sh('cat /etc/hostname'))
      expect(sh('ls -la ~; pwd')).toContain(m.home)
    }
    m = shell.create(net, 'serveur')
    expect(sh('sudo grep "Failed password" /var/log/auth.log | grep -c 198.51.100.23')).toBe('12')
    expect(sh("cut -d' ' -f1 /var/log/nginx/access.log | sort | uniq -c | sort -rn | head -1")).toBe('      6 198.51.100.23')
  })
})
