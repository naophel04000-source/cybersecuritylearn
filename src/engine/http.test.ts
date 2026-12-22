import { expect, it } from 'vitest'
import { office } from '../missions/office'
import { request } from './http'

const { net } = office(7)

it('suit le nom, le trajet, le port puis la page', () => {
  expect(request(net, 'poste', 'intranet.quai9.lan')).toMatchObject({ status: 200, route: { ok: true } })
  expect(request(net, 'poste', 'http://intranet.quai9.lan/rien').status).toBe(404)
  expect(request(net, 'poste', 'https://intranet.quai9.lan').error).toBe('refused')
  expect(request(net, 'poste', 'inconnu.example').error).toBe('dns')
  expect(request(net, 'poste', 'constructor').error).toBe('dns')
  expect(request(net, 'poste', 'http://intranet.quai9.lan/constructor').status).toBe(404)
})
