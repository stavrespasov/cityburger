import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeApp } from '../server/index.js'
import { plusDays, today } from '../server/domain.js'

let workspace, running, base, owner, floor, kitchen
const date = plusDays(today(), 2)
const guest = { name: 'Fictional Guest', phone: '040 000 000', email: 'demo@example.test' }

async function request(path, { method = 'GET', body, cookie, origin } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (cookie) headers.Cookie = cookie
  if (origin) headers.Origin = origin
  const response = await fetch(base + '/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] }
}
async function auth(username) {
  const response = await request('/session', { method: 'POST', body: { username, password: 'cityburger-demo' } })
  assert.equal(response.status, 200)
  return response.cookie
}
const ownerCall = (path, method, body) => request(path, { cookie: owner, method, body })
const floorCall = (path, method, body) => request(path, { cookie: floor, method, body })
const kitchenCall = (path, method, body) => request(path, { cookie: kitchen, method, body })

before(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'cityburger-'))
  running = await makeApp({ demo: true, dev: false, dataDir: workspace })
  running.server.listen(0, '127.0.0.1')
  await once(running.server, 'listening')
  base = 'http://127.0.0.1:' + running.server.address().port
  owner = await auth('owner')
  floor = await auth('floor')
  kitchen = await auth('kitchen')
})

after(async () => {
  await new Promise(resolve => running.server.close(resolve))
  await running.close()
  await rm(workspace, { recursive: true })
})

test('verified menu includes localized variants and listed allergen codes', async () => {
  const { status, body } = await request('/public')
  assert.equal(status, 200)
  assert.equal(body.categories.length, 8)
  assert.equal(body.items.length, 103)
  assert.equal(body.items.reduce((number, item) => number + item.variants.length, 0), 179)
  const item = body.items.find(entry => entry.name.sl === 'Margerita')
  assert.equal(item.name.en, 'Margherita')
  assert.deepEqual(item.variants.map(value => value.cents), [980, 910])
  assert.deepEqual(item.allergens, ['01', '07'])
  assert.match(body.items.find(entry => entry.name.sl === 'Cityburger').description.sl, /dvojni kruh/)
  assert.equal('sourceImage' in item, false)
})

test('public and staff routes enforce role boundaries and same-origin writes', async () => {
  assert.equal((await request('/desk?date=' + date)).status, 401)
  assert.equal((await floorCall('/kitchen?date=' + date)).status, 403)
  assert.equal((await kitchenCall('/desk?date=' + date)).status, 403)
  assert.equal((await floorCall('/control/daily/' + date, 'PUT', { items: [], stage: 'draft' })).status, 403)
  assert.equal((await request('/session', { method: 'POST', origin: 'https://other.invalid', body: {} })).status, 403)
})

test('pending requests serialize capacity, staff cannot double-assign a table and guests can cancel', async () => {
  const payload = { ...guest, date, time: '10:00', party: 10 }
  const simultaneous = await Promise.all(Array.from({ length: 3 }, () => randomUUID()).map(idempotencyKey =>
    request('/bookings', { method: 'POST', body: { ...payload, idempotencyKey } })))
  assert.deepEqual(simultaneous.map(item => item.status).sort(), [201, 201, 409])
  const accepted = simultaneous.filter(item => item.status === 201)
  assert.equal(accepted[0].body.status, 'pending')
  const cancelled = await request('/cancel', { method: 'POST', body: { token: accepted[0].body.cancelToken } })
  assert.equal(cancelled.status, 200)
  assert.equal(cancelled.body.status, 'cancelled')
  const reopened = await request('/availability?date=' + date + '&party=10')
  assert.ok(reopened.body.times.includes('10:00'))

  const booking = { ...guest, date, time: '13:00', party: 2, tableIds: ['m1'] }
  const first = await floorCall('/desk/bookings', 'POST', booking)
  assert.equal(first.status, 201)
  assert.equal((await floorCall('/desk/bookings', 'POST', { ...booking, time: '13:30' })).status, 409)
  assert.equal((await floorCall('/desk/bookings', 'POST', { ...booking, time: '15:00' })).status, 201)
})

test('scheduled lunch appears by service date and original prices survive edits', async () => {
  const date = plusDays(today(), 3)
  const dish = {
    id: 'demo-dish-test', name: { sl: 'Testna jed', en: 'Test dish' },
    description: { sl: '', en: '' }, price: 1050, stock: 2, portion: '',
    image: '', allergens: [], available: true, visible: true, preorder: true
  }
  assert.equal((await ownerCall('/control/daily/' + date, 'PUT', {
    items: [dish], stage: 'scheduled', publishAt: new Date(Date.now() + 3600000).toISOString()
  })).status, 200)
  assert.deepEqual((await request('/availability?date=' + date)).body.daily, [])
  assert.equal((await ownerCall('/control/daily/' + date, 'PUT', { items: [dish], stage: 'published' })).status, 200)
  assert.equal((await request('/availability?date=' + date)).body.daily.length, 1)
  const result = await request('/bookings', { method: 'POST', body: {
    ...guest, date, time: '11:00', party: 2, selections: [{ id: 'daily-demo-dish-test', variant: 'regular', quantity: 2, quotedCents: 1050 }]
  } })
  assert.equal(result.status, 201)
  const sold = (await request('/availability?date=' + date)).body.daily[0]
  assert.equal(sold.stock, 0)
  assert.equal((await ownerCall('/control/daily/' + date, 'PUT', { items: [{ ...sold, price: 1400 }], stage: 'published' })).status, 200)
  const booking = (await ownerCall('/desk?date=' + date)).body.reservations.find(entry => entry.reference === result.body.reference)
  assert.equal(booking.lines[0].cents, 1050)
  assert.equal((await ownerCall('/desk/bookings/' + booking.id, 'PATCH', { status: 'confirmed', kitchenNote: 'Test prep note' })).status, 200)
  const tickets = await kitchenCall('/kitchen?date=' + date)
  assert.equal(tickets.body.tickets.length, 1)
  assert.deepEqual(tickets.body.tickets[0].lines.map(line => line.quantity), [2])
  assert.equal(JSON.stringify(tickets.body).includes(guest.phone), false)
  assert.equal(JSON.stringify(tickets.body).includes(guest.email), false)
})

test('orders record server totals, progress through kitchen and track settlement separately', async () => {
  const menu = (await request('/public')).body
  const item = menu.items.find(entry => entry.name.sl === 'Margerita')
  const body = {
    ...guest, date, time: '17:00', channel: 'pickup', payment: 'card', idempotencyKey: randomUUID(),
    selections: [{ id: item.id, variant: item.variants[1].id, quantity: 2, quotedCents: 910 }]
  }
  const quote = await request('/quote', { method: 'POST', body })
  assert.equal(quote.body.total, 1820)
  const submitted = await request('/orders', { method: 'POST', body })
  assert.equal(submitted.status, 201)
  assert.equal(submitted.body.total, 1820)
  const duplicate = await request('/orders', { method: 'POST', body })
  assert.equal(duplicate.body.reference, submitted.body.reference)
  assert.equal(duplicate.body.trackingToken, submitted.body.trackingToken)
  assert.equal((await request('/orders', { method: 'POST', body: { ...body, notes: 'changed' } })).status, 409)
  const staff = await floorCall('/desk?date=' + date)
  assert.equal(staff.body.orders.length, 1)
  const order = staff.body.orders[0]
  assert.equal(order.paymentStatus, 'unpaid')
  assert.equal((await floorCall('/desk/orders/' + order.id, 'PATCH', { status: 'accepted' })).status, 200)
  const ticket = (await kitchenCall('/kitchen?date=' + date)).body.tickets.find(entry => entry.id === order.id)
  assert.equal(ticket.stage, 'queued')
  assert.equal((await kitchenCall('/kitchen/order/' + order.id, 'PATCH', { stage: 'ready' })).status, 409)
  assert.equal((await kitchenCall('/kitchen/order/' + order.id, 'PATCH', { stage: 'preparing' })).status, 200)
  assert.equal((await kitchenCall('/kitchen/order/' + order.id, 'PATCH', { stage: 'ready' })).status, 200)
  assert.equal((await floorCall('/desk/orders/' + order.id, 'PATCH', { status: 'completed', paymentStatus: 'paid' })).status, 200)
  const tracking = await request('/track', { method: 'POST', body: { token: submitted.body.trackingToken } })
  assert.deepEqual([tracking.body.status, tracking.body.paymentStatus], ['completed', 'paid'])
  assert.equal((await ownerCall('/desk?date=' + date)).body.stats.sales, 1820)
})

test('catering request is visible to an owner and production starts phone-first', async () => {
  const event = await request('/catering', { method: 'POST', body: { ...guest, date, guests: 20, type: 'picnic', location: 'Test location' } })
  assert.equal(event.status, 201)
  const state = (await ownerCall('/desk?date=' + date)).body
  assert.ok(state.catering.some(item => item.reference === event.body.reference))
  const production = await makeApp({ demo: false, dev: false, dataDir: workspace, ownerPassword: 'a-production-test-password', origin: 'https://cityburger.example' })
  try {
    const initial = await production.store.read()
    assert.equal(initial.settings.ordering, false)
    assert.equal(initial.settings.bookings, false)
    assert.equal(initial.settings.catering, false)
    assert.equal(initial.tables.length, 0)
    assert.deepEqual(Object.keys(initial.staff), ['owner'])
  } finally {
    await production.close()
  }
})
