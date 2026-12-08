import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'

const menu = JSON.parse(readFileSync(new URL('../data/menu.json', import.meta.url), 'utf8'))
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Ljubljana', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})

export const today = (now = new Date()) => clock.format(now).slice(0, 10)
const localTime = now => clock.format(now).replace(' ', 'T').slice(0, 16)
export const plusDays = (date, delta) => new Date(Date.parse(date) + delta * 86400000).toISOString().slice(0, 10)
export const id = () => randomUUID()
export const token = () => randomBytes(32).toString('base64url')
export const receiptToken = (state, kind, key) => createHmac('sha256', state.receiptSecret).update(kind + ':' + key).digest('base64url')
export const digest = value => createHash('sha256').update(value).digest('hex')
export const roles = ['owner', 'floor', 'kitchen']
export const activeBooking = ['pending', 'confirmed', 'arrived', 'dining', 'payment']
export const tableStates = ['available', 'reserved', 'occupied', 'awaiting', 'dining', 'payment', 'cleaning', 'unavailable']
export const orderFlow = {
  pending: ['accepted', 'rejected', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['dispatched', 'completed', 'cancelled'],
  dispatched: ['completed', 'cancelled'],
  completed: [], rejected: [], cancelled: []
}
export const bookingFlow = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['arrived', 'cancelled'],
  arrived: ['dining', 'completed', 'cancelled'],
  dining: ['payment', 'completed'],
  payment: ['completed'],
  completed: [], cancelled: []
}
export const kitchenFlow = { queued: ['preparing'], preparing: ['ready'], ready: ['served'], served: [] }

export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export const check = (condition, status, message) => {
  if (!condition) throw new Problem(status, message)
}

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(password, salt, 64).toString('hex')
}

export function passwordMatches(password, encoded) {
  if (!encoded) return false
  const [salt, stored] = encoded.split(':')
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(stored, 'hex'))
}

const str = (max = 200, min = 0) => z.string().trim().min(min).max(max)
const optional = (max = 200) => str(max).default('')
const integer = (min, max) => z.number().int().min(min).max(max)
const cents = integer(0, 1000000)
const timeOf = minutes => [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':')
const minutesOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const dateSchema = z.iso.date()
const rowId = z.string().regex(/^[a-z0-9-]{1,60}$/i)
const localized = z.object({ sl: str(180, 1), en: optional(180) })
const description = z.object({ sl: optional(700), en: optional(700) })
const photo = z.string().regex(/^(?:\/api\/media\/[a-f0-9-]{36}|)$/).default('')
const contact = z.object({
  name: str(100, 2), phone: str(35, 5).regex(/^[+\d ()/.-]+$/), email: z.union([z.literal(''), z.email().max(254)]).default('')
})
const selection = z.object({
  id: rowId, variant: rowId, quantity: integer(1, 25), quotedCents: cents.optional(),
  modifiers: z.array(rowId).max(10).default([])
})
const selections = z.array(selection).max(30).default([])
const periodSchema = z.tuple([timeSchema, timeSchema]).refine(([start, end]) => start < end, 'Invalid service period.')
const tableIds = z.array(rowId).max(12).refine(values => new Set(values).size === values.length)
const variants = z.array(z.object({
  id: rowId, name: z.object({ sl: optional(100), en: optional(100) }), cents: cents.nullable()
})).min(1).max(20).refine(values => new Set(values.map(value => value.id)).size === values.length)
const modifiers = z.array(z.object({ id: rowId, name: localized, cents })).max(20)
  .refine(values => new Set(values.map(value => value.id)).size === values.length)

export const schema = {
  booking: contact.extend({
    date: dateSchema, time: timeSchema, party: integer(1, 100), notes: optional(600), accessibility: optional(600),
    selections, tableIds: tableIds.default([]), idempotencyKey: z.string().uuid().optional()
  }),
  bookingUpdate: z.object({
    status: z.enum(Object.keys(bookingFlow)).optional(), tableIds: tableIds.optional(),
    notes: str(600).optional(), kitchenNote: str(600).optional(),
    time: timeSchema.optional(), date: dateSchema.optional(), party: integer(1, 100).optional(),
    selections: z.array(selection).max(30).optional()
  }),
  order: contact.extend({
    channel: z.enum(['pickup', 'delivery', 'dine-in']), payment: z.enum(['cash', 'card']),
    postcode: optional(16), address: optional(220), notes: optional(600), instructions: optional(400),
    date: dateSchema, time: timeSchema, selections, idempotencyKey: z.string().uuid().optional()
  }),
  quote: z.object({
    channel: z.enum(['pickup', 'delivery', 'dine-in']), postcode: optional(16),
    date: dateSchema, selections
  }),
  orderUpdate: z.object({
    status: z.enum(Object.keys(orderFlow)).optional(),
    paymentStatus: z.enum(['unpaid', 'paid', 'refunded']).optional(), kitchenNote: str(600).optional()
  }),
  catering: contact.extend({
    date: dateSchema, guests: integer(1, 4000), type: z.enum(['wedding', 'business', 'picnic', 'party', 'other']),
    location: str(200, 2), notes: optional(1500)
  }),
  category: z.object({ id: rowId, name: localized, order: integer(0, 9999).default(999) }),
  item: z.object({
    id: rowId, category: rowId, name: localized, description, available: z.boolean(), pickup: z.boolean(),
    delivery: z.boolean(), preorder: z.boolean(), featured: z.boolean(), variants, modifiers,
    allergens: z.array(z.string().regex(/^\d{2}$/)).max(20), image: photo, order: integer(0, 9999).default(9999)
  }),
  daily: z.object({
    revision: z.number().int().min(0).optional(),
    stage: z.enum(['draft', 'published', 'scheduled', 'archived']),
    publishAt: z.union([z.literal(''), z.iso.datetime({ offset: true })]).default(''),
    items: z.array(z.object({
      id: rowId, menuItemId: rowId.optional(), name: localized, description, price: cents,
      stock: integer(0, 10000).nullable(), portion: optional(100), image: photo, allergens: z.array(z.string().regex(/^\d{2}$/)).max(20),
      available: z.boolean(), visible: z.boolean(), preorder: z.boolean()
    })).max(60).refine(items => new Set(items.map(item => item.id)).size === items.length)
  }).refine(daily => daily.stage !== 'scheduled' || Boolean(daily.publishAt), 'A scheduled menu requires a time.'),
  table: z.object({
    id: rowId, label: str(40, 1), zone: str(50, 1), seats: integer(1, 100), x: integer(0, 100),
    y: integer(0, 100), shape: z.enum(['round', 'square']), status: z.enum(tableStates)
  }),
  settings: z.object({
    bookings: z.boolean(), ordering: z.boolean(), catering: z.boolean(), autoConfirm: z.boolean(),
    capacity: integer(1, 1000), maxParty: integer(1, 100), duration: integer(15, 360), buffer: integer(0, 180),
    advanceDays: integer(1, 365), lead: integer(0, 720), walkInSeats: integer(0, 1000),
    hours: z.array(z.array(periodSchema).max(8)).length(7),
    specialHours: z.record(dateSchema, z.array(periodSchema).max(8)),
    blackouts: z.array(dateSchema).max(366), orderLimit: integer(1, 1000), preparation: integer(5, 720),
    deliveryPaused: z.boolean(), deliveryZones: z.array(z.object({ postcode: str(16, 2), minimum: cents, fee: cents })).max(100),
    cancellationNotice: integer(0, 1440)
  })
}

export function parse(definition, value) {
  const parsed = definition.safeParse(value)
  if (parsed.success) return parsed.data
  const field = parsed.error.issues[0]?.path.join('.')
  throw new Problem(400, `Preverite vnesene podatke${field ? ' (' + field + ')' : ''}. / Check the submitted details.`)
}

export function seedState({ demo, ownerPassword }) {
  const staff = {}
  if (demo) {
    for (const [role, name] of [['owner', 'Vodja'], ['floor', 'Strežba'], ['kitchen', 'Kuhinja']]) {
      staff[role] = { username: role, name, role, password: passwordHash('cityburger-demo'), enabled: true }
    }
  } else if (ownerPassword) {
    staff.owner = { username: 'owner', name: 'Vodja', role: 'owner', password: passwordHash(ownerPassword), enabled: true }
  }
  return {
    menu: structuredClone(menu), daily: {}, reservations: [], orders: [], catering: [], staff, sessions: {},
    attempts: {}, activity: [], notices: [], receiptSecret: token(),
    settings: {
      bookings: demo, ordering: demo, catering: demo, autoConfirm: false, capacity: 24, maxParty: 10,
      duration: 90, buffer: 15, advanceDays: 45, lead: demo ? 0 : 30, walkInSeats: 2,
      hours: Array.from({ length: 7 }, () => [['10:00', '22:00']]),
      specialHours: {}, blackouts: [], orderLimit: 12, preparation: 30, deliveryPaused: false,
      deliveryZones: demo ? [{ postcode: '6000', minimum: 0, fee: 0 }] : [], cancellationNotice: demo ? 0 : 120
    },
    tables: demo ? [
      { id: 'm1', label: 'M1', zone: 'Notranji prostor', seats: 2, x: 16, y: 22, shape: 'round', status: 'available' },
      { id: 'm2', label: 'M2', zone: 'Notranji prostor', seats: 4, x: 38, y: 24, shape: 'square', status: 'available' },
      { id: 'm3', label: 'M3', zone: 'Notranji prostor', seats: 4, x: 62, y: 24, shape: 'square', status: 'available' },
      { id: 'm4', label: 'M4', zone: 'Notranji prostor', seats: 6, x: 82, y: 22, shape: 'round', status: 'available' },
      { id: 't1', label: 'T1', zone: 'Terasa', seats: 4, x: 34, y: 72, shape: 'square', status: 'available' },
      { id: 't2', label: 'T2', zone: 'Terasa', seats: 4, x: 64, y: 72, shape: 'round', status: 'available' }
    ] : []
  }
}

export function log(state, actor, action, subject) {
  state.activity.unshift({ at: new Date().toISOString(), actor, action, subject })
  state.activity.splice(500)
}

export function serviceTimes(settings, date, now, type = 'booking', desk = false) {
  const day = today(now)
  if (date < day || date > plusDays(day, settings.advanceDays) || settings.blackouts.includes(date)) return []
  const cutoff = localTime(new Date(now.getTime() + (desk ? 0 : type === 'booking' ? settings.lead : settings.preparation) * 60000))
  const schedule = settings.specialHours[date] ?? settings.hours[new Date(date).getUTCDay()]
  const duration = type === 'booking' ? settings.duration : 1
  const times = schedule.flatMap(([start, end]) => {
    const result = []
    for (let cursor = minutesOf(start); cursor + duration <= minutesOf(end); cursor += 30) {
      const time = timeOf(cursor)
      if (desk || date + 'T' + time >= cutoff) result.push(time)
    }
    return result
  })
  return [...new Set(times)].sort()
}

export function canBook(state, record, excluded = '', desk = false) {
  const from = minutesOf(record.time)
  const until = from + record.duration + record.buffer
  const overlaps = state.reservations.filter(entry => entry.id !== excluded && entry.date === record.date &&
    activeBooking.includes(entry.status) && minutesOf(entry.time) < until &&
    minutesOf(entry.time) + entry.duration + entry.buffer > from)
  const capacity = state.settings.capacity - (desk ? 0 : state.settings.walkInSeats)
  const checkpoints = [from, ...overlaps.map(entry => Math.max(from, minutesOf(entry.time)))]
  if (!checkpoints.every(point => record.party + overlaps
    .filter(entry => minutesOf(entry.time) <= point && minutesOf(entry.time) + entry.duration + entry.buffer > point)
    .reduce((sum, entry) => sum + entry.party, 0) <= capacity)) return false
  if (!record.tableIds?.length) return true
  const tables = state.tables.filter(table => record.tableIds.includes(table.id) && table.status !== 'unavailable')
  return tables.length === record.tableIds.length && tables.reduce((sum, table) => sum + table.seats, 0) >= record.party &&
    !overlaps.some(entry => entry.tableIds.some(tableId => record.tableIds.includes(tableId)))
}

export function dailyMenu(state, date, now = new Date()) {
  const record = state.daily[date]
  const visible = record?.stage === 'published' || (record?.stage === 'scheduled' && Date.parse(record.publishAt) <= now.getTime())
  return visible ? record.items.filter(item => item.visible) : []
}

function offeredItems(state, date, now) {
  return [
    ...state.menu.items,
    ...dailyMenu(state, date, now).map(item => ({ ...item, id: 'daily-' + item.id,
      dailyId: item.id, variants: [{ id: 'regular', name: { sl: item.portion, en: item.portion }, cents: item.price }],
      pickup: true, delivery: false, modifiers: []
    }))
  ]
}

export function snapshotLines(state, date, selections, channel, now) {
  const catalog = new Map(offeredItems(state, date, now).map(item => [item.id, item]))
  const used = new Map()
  const lines = selections.map(choice => {
    const item = catalog.get(choice.id)
    const variant = item?.variants.find(entry => entry.id === choice.variant)
    const allowed = channel === 'dine-in' ? item?.preorder : item?.[channel]
    check(item?.available && allowed && variant?.cents != null, 409, 'Jed ali porcija trenutno ni na voljo.')
    const options = item.modifiers.filter(modifier => choice.modifiers.includes(modifier.id))
    check(options.length === choice.modifiers.length, 409, 'Izbrani dodatki niso na voljo.')
    const unit = variant.cents + options.reduce((sum, modifier) => sum + modifier.cents, 0)
    check(choice.quotedCents === undefined || choice.quotedCents === unit, 409, 'Cena se je spremenila. Osvežite jedilnik.')
    check(!item.dailyId || item.preorder, 409, 'Dnevna jed ni na voljo za prednaročilo.')
    used.set(choice.id, (used.get(choice.id) || 0) + choice.quantity)
    check(!item.dailyId || item.stock === null || item.stock >= used.get(choice.id), 409, 'Dnevna jed je razprodana.')
    return {
      id: item.id, variant: variant.id, name: item.name, portion: variant.name, quantity: choice.quantity,
      cents: unit, allergens: item.allergens, modifiers: options, dailyId: item.dailyId
    }
  })
  return lines
}

export function changeStock(state, date, lines, direction) {
  for (const line of lines) {
    if (!line.dailyId) continue
    const dish = state.daily[date]?.items.find(item => item.id === line.dailyId)
    if (dish && dish.stock !== null) {
      dish.stock += direction * line.quantity
      state.daily[date].revision = (state.daily[date].revision || 0) + 1
    }
  }
}

export function metrics(state, date) {
  const orders = state.orders.filter(order => order.date === date)
  const bookings = state.reservations.filter(booking => booking.date === date)
  const completed = orders.filter(order => order.status === 'completed')
  const byItem = new Map()
  for (const order of completed) {
    for (const line of order.lines) {
      const entry = byItem.get(line.id) ?? { name: line.name.sl, quantity: 0 }
      entry.quantity += line.quantity
      byItem.set(line.id, entry)
    }
  }
  return {
    orders: orders.length, reservations: bookings.filter(r => r.status === 'pending').length,
    expected: bookings.filter(r => ['pending', 'confirmed'].includes(r.status)).reduce((sum, r) => sum + r.party, 0),
    kitchen: orders.filter(o => ['accepted', 'preparing', 'ready'].includes(o.status)).length +
      bookings.filter(r => r.lines.length && ['confirmed', 'arrived', 'dining', 'payment'].includes(r.status) && r.kitchenState !== 'served').length,
    occupied: new Set(bookings.filter(r => ['arrived', 'dining', 'payment'].includes(r.status)).flatMap(r => r.tableIds)).size,
    sales: orders.filter(o => !['cancelled', 'rejected'].includes(o.status) && o.paymentStatus === 'paid').reduce((sum, o) => sum + o.total, 0),
    catering: state.catering.filter(x => x.status === 'new').length,
    soldOut: state.menu.items.filter(x => !x.available).length + (state.daily[date]?.items || []).filter(x => x.stock === 0).length,
    failed: state.notices.filter(x => x.status === 'failed').length,
    top: [...byItem.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 8)
  }
}
