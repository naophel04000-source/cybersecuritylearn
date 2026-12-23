import { select, SqlError, type Row } from '../engine/sql'
import { escape } from './escape'

/** La cantine : un petit site qui n'existe que dans les démonstrations, avec une seule recherche. */
const MENU: Row[] = [
  { plat: 'soupe', visible: 1 },
  { plat: 'moules', visible: 1 },
  { plat: 'homard du patron', visible: 0 },
]
export const CANTINE = 'cantine.example'
export const FILE = '/var/www/cantine/menu.php'
export const LEAKY = `<?php
// Cantine : cherche un plat.
$plat = $_GET['plat'];

$req = $db->query("SELECT plat FROM menu WHERE plat = '$plat' AND visible = 1");

afficher($req->fetchAll());
`
/** La correction en deux temps, comme on l'écrit. */
export const HALF = LEAKY.replace('query(', 'prepare(').replace("'$plat'", '?')
export const SAFE = HALF.replace(' = 1");\n', ' = 1");\n$req->execute([$plat]);\n')

const form = (value = '') => `<style>:root{--accent:#17604f;background:#eef7f3}form{display:flex;gap:.6rem;margin:0 0 1.2rem}input{flex:1;min-width:0}</style>
<h1>La cantine</h1>
<form action="/menu.php"><input name="plat" aria-label="Plat" placeholder="Un plat" value="${escape(value)}" autocomplete="off"><button>Chercher</button></form>`

export const home = { url: `http://${CANTINE}/`, html: form() }

/** La réponse vient du même moteur SQL que la mission : l'exemple ne triche pas. */
export function search(plat: string, safe = false) {
  const sql = `SELECT plat FROM menu WHERE plat = ${safe ? '?' : `'${plat}'`} AND visible = 1`
  let result: string
  try {
    const found = select(sql, 'menu', MENU, safe ? [plat] : [])
    result = found.length ? `<ul>${found.map((p) => `<li>${escape(String(p))}</li>`).join('')}</ul>` : '<p>Aucun plat de ce nom.</p>'
  } catch (e) {
    if (!(e instanceof SqlError)) throw e
    result = `<p>Erreur SQL : ${escape(e.message)}</p>`
  }
  return { url: `http://${CANTINE}/menu.php?plat=${encodeURIComponent(plat)}`, html: `${form(plat)}<p>Requête envoyée :<br><code>${escape(sql)}</code></p>${result}` }
}
