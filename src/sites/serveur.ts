import type { Machine } from '../engine/machine'
import { DENIED, messageOf, read } from '../engine/shell/files'
import type { Page } from './amarre'

/** nginx tel qu'installé : il envoie les fichiers de /var/www/html, avec les droits de son compte, www-data. */
export function fromDisk(m: Machine, path: string): Page {
  const file = `/var/www/html${path.endsWith('/') ? `${path}index.html` : path}`
  try {
    return { status: 200, html: read(m, 'www-data', file), plain: !file.endsWith('.html') }
  } catch (e) {
    // Un dossier sans page d'accueil est refusé, comme avec les réglages d'origine.
    const denied = messageOf(e) === DENIED || path.endsWith('/')
    return denied ? { status: 403, html: '<h1>403 Forbidden</h1>' } : { status: 404, html: '<h1>404 Not Found</h1>' }
  }
}
