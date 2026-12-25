import { describe, expect, it } from 'vitest'
import { grow } from '../../missions/company'
import { boot } from '../../missions/demo'
import { office } from '../../missions/office'
import { withKey } from '../../missions/level'
import type { World } from '../mission'
import { wired } from '../switch'
import { shell } from '.'

/** Le poste d'un siège tout neuf, relié par ssh à `host`. */
function desk(host: string): { w: World; run: (line: string) => string; prompt: () => string } {
  const w = grow(office(7), 'siege')
  const { poste } = boot({ setup: (m, world) => { if (!m.win && !m.ios) withKey(m, world) } }, w)
  const run = (line: string) => shell.execute(poste!, w.net, line).lines.map((l) => l.text).join('\n')
  run(`ssh admin@${host}.quai9.lan`)
  run('yes')
  return { w, run, prompt: () => shell.prompt(poste!) }
}

describe('PowerShell', () => {
  it('passe des objets dans le tube, et accepte les noms abrégés', () => {
    const { run, prompt } = desk('annuaire')
    expect(prompt()).toBe('PS C:\\Users\\admin> ')
    expect(run('get-aduser -f * | where Department -eq Quai | select Name, SamAccountName')).toBe('Name  SamAccountName\n----  --------------\nNina  nina\nOda   oda\nTimo  timo')
    expect(run('(Get-ADUser -Filter *).Count')).toBe('7')
    expect(run("Get-ADUser -Filter \"Name -like 'T*'\" | ft Name")).toContain('Timo')
    expect(run('Get-ADUser -Filter * | ? { $_.Enabled -eq $true -and $_.Department -ne "Quai" } | measure')).toContain('Count : 4')
    expect(run('ls C:\\users')).toContain('admin')
    expect(run('cat .\\lisez-moi.txt | sls domaine')).toContain('quai9.lan')
    expect(run('cd documents')).toBe('')
    expect(prompt()).toBe('PS C:\\Users\\admin\\Documents> ')
  })
  it('explique une erreur et oriente', () => {
    const { run } = desk('annuaire')
    expect(run('Get-ADUser personne')).toContain('Impossible de trouver un objet')
    expect(run('Get-ADGroupMember Admins du domaine')).toContain('entre guillemets')
    expect(run('Get-ADUsr lea')).toContain('Get-ADUser')
    expect(run('grep lea')).toContain('Select-String')
    expect(run('Get-ADUser -Nom lea')).toContain('pas de paramètre')
    expect(run('Get-Service | Where-Object')).toContain('Exemple')
  })
  it('change l’annuaire, après confirmation', () => {
    const { w, run } = desk('annuaire')
    const d = w.net.hosts!.annuaire!.win!
    run('Add-ADGroupMember "Admins du domaine" timo')
    expect(d.groups[0]!.members).toContain('timo')
    expect(run('Remove-ADGroupMember "Admins du domaine" timo')).toContain('Confirmer')
    run('n')
    expect(d.groups[0]!.members).toContain('timo')
    run('Remove-ADGroupMember "Admins du domaine" timo -Confirm:$false')
    expect(d.groups[0]!.members).not.toContain('timo')
    run('New-ADUser Sami -Department Quai')
    expect(run('Enable-ADAccount sami')).toContain('mot de passe')
    run('Set-ADAccountPassword sami -Reset')
    run('court')
    expect(run('court')).toContain('stratégie')
    run('Set-ADAccountPassword sami -Reset')
    run('Grue-Verte-2026')
    expect(run('Grue-Verte-2026')).toBe('')
    run('Enable-ADAccount sami')
    expect(d.users.at(-1)).toMatchObject({ SamAccountName: 'sami', Enabled: true })
  })
  it('un dossier exclu cache un virus à l’antivirus', () => {
    const { w, run } = desk('annuaire')
    const v = w.net.hosts!.annuaire!.win!.defender
    Object.assign(v, { exclusions: ['C:\\ProgramData\\Maj'], hidden: [{ ThreatName: 'Trojan', Resources: 'C:\\ProgramData\\Maj\\maj.exe' }] })
    run('Start-MpScan')
    expect(run('Get-MpThreat')).toBe('')
    run('Remove-MpPreference -ExclusionPath C:\\ProgramData\\Maj')
    run('Start-MpScan')
    expect(run('Get-MpThreat')).toContain('Trojan')
    run('Remove-MpThreat')
    expect(v.hidden).toEqual([])
  })
  it('complète avec Tab', () => {
    const { w } = desk('annuaire')
    expect(shell.complete(w.net.hosts!.poste!, 'get-adgroupm').value).toBe('Get-ADGroupMember ')
    expect(shell.complete(w.net.hosts!.poste!, 'Search-ADAccount -Lo').value).toBe('Search-ADAccount -LockedOut ')
  })
})

describe('Switch', () => {
  it('comprend les abréviations, et dit où l’on est', () => {
    const { run, prompt } = desk('switch')
    expect(prompt()).toBe('SW-ETAGE>')
    expect(run('conf t')).toContain('enable')
    run('en')
    expect(run('sh vl br')).toContain('default')
    expect(run('sh inter stat')).toContain('Switch central')
    expect(run('vlan 20')).toContain('configure terminal')
    run('conf t')
    run('int gi0/1')
    expect(prompt()).toBe('SW-ETAGE(config-if)#')
    expect(run('show vlan brief')).toContain('do devant')
    expect(run('do sh vlan br')).toContain('default')
    expect(run('int gi0/12')).toContain('gi0/8')
    expect(run('sw')).toContain('Incomplete')
    expect(run('s')).toContain('Ambiguous')
    expect(run('switchport ?')).toContain('port-security')
    run('int range gi0/6 - 7')
    expect(prompt()).toBe('SW-ETAGE(config-if-range)#')
    run('end')
    expect(prompt()).toBe('SW-ETAGE#')
  })
  it('sépare deux postes en VLAN, et le trunk choisit ce qui passe', () => {
    const { w, run } = desk('switch')
    const s = w.net.hosts!['switch-etage']!.ios!
    const lea = s.ports.find((p) => p.device === 'lea')!
    expect(wired(s, 'poste', 'lea')).toBe(true)
    for (const line of ['en', 'conf t', 'vlan 20', 'name COMPTA', `int gi0/${lea.id}`, 'sw mode acc', 'sw acc vlan 20']) run(line)
    expect(wired(s, 'poste', 'lea')).toBe(false)
    expect(wired(s, 'nina', 'timo')).toBe(true)
    s.far.poste = 20
    expect(wired(s, 'poste', 'lea')).toBe(true)
    for (const line of ['int gi0/8', 'sw trunk allowed vlan 1,30']) run(line)
    expect(wired(s, 'poste', 'lea')).toBe(false)
    run('sw trunk allowed vlan add 20')
    expect(wired(s, 'poste', 'lea')).toBe(true)
    expect(run('do sh int trunk')).toContain('1,20,30')
    run('end')
    run('copy run start')
    expect(run('')).toContain('[OK]')
    expect(s.saved).toContain('name COMPTA')
  })
  it('coupe une prise protégée quand un inconnu s’y branche', () => {
    const { w, run } = desk('switch')
    const s = w.net.hosts!['switch-etage']!.ios!
    const p = s.ports[5]!
    Object.assign(p, { mac: '02:00:5e:00:0a:01', visitor: '02:00:5e:00:0b:02' })
    run('en'); run('conf t'); run('int gi0/6')
    expect(run('switchport port-security')).toContain('dynamic port')
    run('switchport mode access'); run('switchport port-security'); run('switchport port-security mac-address sticky')
    expect(run('end')).toContain('0200.5e00.0b02')
    expect(run('sh int status')).toContain('err-disabled')
    run('conf t'); run('int gi0/6')
    expect(run('no shut')).toContain('puis no shutdown')
    run('shut'); run('no shut')
    expect(p.err).toBeUndefined()
  })
  it('lit une ACL dans l’ordre', () => {
    const { w, run } = desk('switch')
    const s = w.net.hosts!['switch-etage']!.ios!
    s.traffic = [{ from: '10.30.0.24', to: '192.168.10.5', count: 37 }, { from: '10.30.0.24', to: '203.0.113.30', count: 412 }]
    for (const line of ['en', 'conf t', 'ip access-list extended VISITEURS', 'deny ip any 192.168.10.0 0.0.0.255', 'permit ip any any', 'int vlan 30', 'ip access-group VISITEURS in']) run(line)
    expect(run('do sh ip access-lists')).toBe('Extended IP access list VISITEURS\n    10 deny ip any 192.168.10.0 0.0.0.255 (37 matches)\n    20 permit ip any any (412 matches)')
    run('ip access-list ext VISITEURS')
    run('5 permit ip any any')
    expect(run('do sh ip access-lists')).toContain('5 permit ip any any (449 matches)')
    expect(run('permit ip any 10.0.0')).toContain('Invalid')
  })
})

it('une connexion ssh survit à un rechargement', () => {
  const { w } = desk('annuaire')
  const copy = JSON.parse(JSON.stringify(w.net.hosts!))
  boot({}, w, copy)
  expect(shell.prompt(copy.poste)).toContain('PS C:')
  shell.execute(copy.poste, w.net, 'exit')
  expect(copy.poste.remote).toBeUndefined()
})
it('sur le switch, le mode en cours survit aussi', () => {
  const { w, run } = desk('switch')
  for (const line of ['en', 'conf t', 'int gi0/3']) run(line)
  const copy = JSON.parse(JSON.stringify(w.net.hosts!))
  boot({}, w, copy)
  expect(shell.prompt(copy.poste)).toBe('SW-ETAGE(config-if)#')
  shell.execute(copy.poste, w.net, 'end')
  expect(shell.prompt(copy.poste)).toBe('SW-ETAGE#')
})
