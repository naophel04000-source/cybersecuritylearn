import type { Site } from '.'
import { escape } from './escape'

export const router: Site = {
  '/': (net) => {
    const ip = net.dns?.['router.quai9.lan']
    const device = net.devices.find((d) => d.id === 'router') ?? net.devices.find((d) => d.nics.some((n) => n.ip === ip))
    return `<style>
  :root { --accent: #6b5a8e; background: #edeff7 }
  code { background: none; padding: 0 }
  .up { color: #17604f; font-weight: 700 }
</style>
<h1>Router du quai</h1>
<p><span class="up">En service</span> · lecture seule</p>
<table>
  <tr><th>Interface</th><th>Adresse</th><th>Réseau</th></tr>
${(device?.nics ?? []).map((n) => `  <tr><td><code>${escape(n.dev)}</code></td><td><code>${escape(n.ip)}/${n.prefix}</code></td><td>${escape(n.lan)}</td></tr>`).join('\n')}
</table>
<p>Sortie : <code>${escape(device?.gateway ?? 'aucune')}</code></p>
`
  },
}
