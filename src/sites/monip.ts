import type { Site } from '.'

/** Répond comme les sites « quelle est mon IP » : l'adresse vue d'Internet est celle du router. */
export const monip: Site = {
  '/': (net) => ({ status: 200, plain: true, html: `${net.devices.find((d) => d.id === 'router')?.nics.find((n) => n.lan === 'internet')?.ip ?? '?'}\n` }),
}
