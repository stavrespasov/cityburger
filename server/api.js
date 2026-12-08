import express from 'express'
import { z } from 'zod'
import {
  activeBooking, bookingFlow, canBook, changeStock, check, dailyMenu, digest, id, kitchenFlow, log,
  metrics, orderFlow, parse, passwordHash, passwordMatches, Problem, receiptToken, roles, schema, serviceTimes,
  snapshotLines, today, token
} from './domain.js'

const hour = 3600000
const staffSchema = z.object({
  username: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  name: z.string().trim().min(2).max(100),
  role: z.enum(roles), password: z.union([z.literal(''), z.string().min(12).max(150)]).default(''),
  enabled: z.boolean()
})
const cleanBooking = ({ cancelHash, idempotencyKey, inputHash, ...record }) => record
const cleanOrder = ({ trackingHash, idempotencyKey, inputHash, ...record }) => record
const staffList = state => Object.values(state.staff).map(({ password, ...user }) => user)
const sessionKey = req => /(?:^|;\s*)cb_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
const reference = prefix => prefix + '-' + id().slice(0, 8).toUpperCase()
const sorted = records => [...records].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
const allowed = (state, config, key) => Boolean(state.settings[key] && (config.demo || config.intake[key]))
const linesTotal = lines => lines.reduce((sum, line) => sum + line.cents * line.quantity, 0)
const emailText = {
  pending: 'Prejeli smo vašo prošnjo za rezervacijo. O potrditvi vas obvestimo.',
  confirmed: 'Vaša rezervacija je potrjena.',
  cancelled: 'Vaša rezervacija je preklicana.'
}

function queueNotice(state, booking, config, cancelToken = '') {
  if (!booking.email || !emailText[booking.status]) return null
  const notice = {
    id: id(), reference: booking.reference, type: booking.status, to: booking.email,
    date: booking.date, time: booking.time, token: cancelToken, status: config.email ? 'queued' : 'manual',
    createdAt: new Date().toISOString(), attempts: 0
  }
  state.notices.unshift(notice)
  return notice.id
}

function kitchenTickets(state, date) {
  const orders = sorted(state.orders).filter(x => x.date === date && ['accepted', 'preparing', 'ready'].includes(x.status))
    .map(x => ({
      id: x.id, reference: x.reference, kind: 'order', type: x.channel, time: x.time, stage: x.status === 'accepted' ? 'queued' : x.status,
      lines: x.lines, note: x.kitchenNote || x.notes, tables: []
    }))
  const bookings = sorted(state.reservations).filter(x => x.date === date && x.lines.length &&
    ['confirmed', 'arrived', 'dining', 'payment'].includes(x.status) && x.kitchenState !== 'served')
    .map(x => ({
      id: x.id, reference: x.reference, kind: 'booking', type: 'dine-in', time: x.time, stage: x.kitchenState,
      lines: x.lines, note: x.kitchenNote, tables: x.tableIds.map(key => state.tables.find(table => table.id === key)?.label || key)
    }))
  return [...orders, ...bookings].sort((a, b) => a.time.localeCompare(b.time))
}

export function makeApi(store, config) {
  const api = express.Router()
  const dummyPassword = passwordHash(token())
  const session = async req => {
    const key = sessionKey(req)
    if (!key) return null
    const state = await store.read()
    const active = state.sessions[digest(key)]
    const user = active && state.staff[active.username]
    return active?.expires > Date.now() && user?.enabled ? { username: user.username, name: user.name, role: user.role } : null
  }

  const requireRoles = (...permitted) => async (req, res, next) => {
    req.staff = await session(req)
    check(req.staff && permitted.includes(req.staff.role), req.staff ? 403 : 401, 'Potrebna je prijava ustrezne vloge.')
    next()
  }
  const owner = requireRoles('owner')
  const floor = requireRoles('owner', 'floor')
  const kitchen = requireRoles('owner', 'kitchen')

  const limit = async (req, action, max, window = hour) => {
    const key = digest(action + ':' + req.ip)
    await store.change(state => {
      const now = Date.now()
      for (const [digestKey, entry] of Object.entries(state.attempts)) {
        if (entry.until <= now) delete state.attempts[digestKey]
      }
      const entry = state.attempts[key] ?? { count: 0, until: now + window }
      check(entry.count < max, 429, 'Preveč poskusov. Poskusite pozneje.')
      entry.count += 1
      state.attempts[key] = entry
    })
  }

  async function deliverNotice(noticeId, retry = false) {
    if (!noticeId || !config.email) return
    const notice = await store.change(state => {
      const entry = state.notices.find(x => x.id === noticeId)
      const stalled = entry?.status === 'sending' && Date.now() - Date.parse(entry.lastAttempt) > 10 * 60000
      if (!entry || !(entry.status === 'queued' || (retry && (['failed', 'manual'].includes(entry.status) || stalled)))) return null
      entry.status = 'sending'
      entry.lastAttempt = new Date().toISOString()
      entry.attempts++
      return entry
    })
    if (!notice) return
    const link = notice.token ? '\nPreklic / Cancellation: ' + config.origin + '/preklic#' + notice.token : ''
    let success = false
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(6000),
        headers: {
          Authorization: 'Bearer ' + config.email.key,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'cityburger-' + notice.id
        },
        body: JSON.stringify({
          from: config.email.from, to: [notice.to], subject: 'Cityburger • ' + notice.reference,
          text: emailText[notice.type] + '\n' + notice.date + ' · ' + notice.time + '\n' + notice.reference + link
        })
      })
      success = response.ok
    } catch {
      success = false
    }
    await store.change(state => {
      const entry = state.notices.find(x => x.id === notice.id)
      entry.status = success ? 'sent' : 'failed'
      if (success) entry.token = ''
    })
  }

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin')
      const host = req.get('host')
      if (origin && (config.origin ? origin !== config.origin : ![httpOrigin(host), httpsOrigin(host)].includes(origin))) {
        throw new Problem(403, 'Zahteva iz tega izvora ni dovoljena.')
      }
      check(req.get('sec-fetch-site') !== 'cross-site', 403, 'Zahteva iz tega izvora ni dovoljena.')
    }
    next()
  })
  api.use(express.json({ limit: '1mb' }))

  api.get('/public', async (_, res) => {
    const state = await store.read()
    const date = today()
    const { items, categories, allergens } = state.menu
    res.json({
      demo: config.demo, preview: config.preview === true, today: date, daily: dailyMenu(state, date),
      items: [...items].sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999)).map(({ sourceImage, ...item }) => item),
      categories: [...categories].sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
      allergens, bookings: allowed(state, config, 'bookings'), ordering: allowed(state, config, 'ordering'),
      catering: allowed(state, config, 'catering'), delivery: !state.settings.deliveryPaused && state.settings.deliveryZones.length > 0
    })
  })

  if (config.preview) {
    api.get('/session', (_, res) => res.json({ user: null, demo: false, preview: true }))
    api.use((_, res) => res.status(503).json({ error: 'Operativni dostop še ni nastavljen.' }))
    return api
  }

  api.get('/availability', async (req, res) => {
    const date = parse(z.iso.date(), req.query.date)
    const type = req.query.type === 'order' ? 'order' : 'booking'
    const party = parse(z.coerce.number().int().min(1).max(100), req.query.party ?? '1')
    const state = await store.read()
    const settings = state.settings
    const now = new Date()
    const desk = Boolean(req.query.desk) && ['owner', 'floor'].includes((await session(req))?.role)
    let times = []
    if (desk || allowed(state, config, type === 'booking' ? 'bookings' : 'ordering')) {
      times = serviceTimes(settings, date, now, type, desk).filter(time => type === 'order'
        ? state.orders.filter(x => x.date === date && x.time === time && !['cancelled', 'rejected'].includes(x.status)).length < settings.orderLimit
        : party <= settings.maxParty && canBook(state, { date, time, party, duration: settings.duration, buffer: settings.buffer }, '', desk))
    }
    const daily = dailyMenu(state, date)
    const preorderItems = state.menu.items.filter(x => x.preorder && x.available).map(({ sourceImage, ...item }) => item)
    res.json({ times, daily, preorderItems, maxParty: settings.maxParty })
  })

  async function createBooking(req, res, desk) {
    if (!desk) await limit(req, 'booking', 15)
    const { selections, idempotencyKey, ...input } = parse(schema.booking, req.body)
    const inputHash = digest(JSON.stringify({ input, selections, desk }))
    const result = await store.change(state => {
      const duplicate = idempotencyKey && state.reservations.find(x => x.idempotencyKey === idempotencyKey)
      if (duplicate) {
        check(duplicate.inputHash === inputHash, 409, 'Ta zahteva je bila že uporabljena.')
        return { reference: duplicate.reference, status: duplicate.status, cancelToken: receiptToken(state, 'booking', duplicate.id) }
      }
      const settings = state.settings
      const now = new Date()
      check(desk || allowed(state, config, 'bookings'), 403, 'Za rezervacijo nas pokličite na 080 19 44.')
      check(desk || input.tableIds.length === 0, 403, 'Mizo dodeli osebje.')
      check(input.party <= settings.maxParty && serviceTimes(settings, input.date, now, 'booking', desk).includes(input.time),
        409, 'Izbrani termin ni več na voljo.')
      const lines = snapshotLines(state, input.date, selections, 'dine-in', now)
      check(lines.reduce((sum, line) => sum + line.quantity, 0) <= input.party * 3, 400, 'Izberite največ tri jedi na gosta.')
      const status = desk ? (req.body.walkIn === true ? 'arrived' : 'confirmed') : settings.autoConfirm ? 'confirmed' : 'pending'
      state.receiptSecret ||= token()
      const key = id()
      const cancelToken = receiptToken(state, 'booking', key)
      const booking = {
        ...input, id: key, reference: reference('R'), idempotencyKey, inputHash, status, lines,
        duration: settings.duration, buffer: settings.buffer, kitchenState: 'queued', kitchenNote: '',
        createdAt: now.toISOString(), cancelHash: digest(cancelToken), source: desk ? (status === 'arrived' ? 'walk-in' : 'phone') : 'web'
      }
      check(canBook(state, booking, '', desk), 409, 'Za ta termin ni več prostora.')
      changeStock(state, booking.date, lines, -1)
      state.reservations.push(booking)
      log(state, req.staff?.username || 'guest', 'Rezervacija ustvarjena', booking.reference)
      return { id: booking.id, reference: booking.reference, status, cancelToken, notice: queueNotice(state, booking, config, cancelToken) }
    })
    await deliverNotice(result.notice)
    const { notice, ...receipt } = result
    res.status(201).json(receipt)
  }

  api.post('/bookings', (req, res) => createBooking(req, res, false))
  api.post('/desk/bookings', floor, (req, res) => createBooking(req, res, true))
  api.post('/cancel', async (req, res) => {
    await limit(req, 'cancel', 30)
    const secret = parse(z.string().regex(/^[\w-]{43}$/), req.body.token)
    const result = await store.change(state => {
      const booking = state.reservations.find(entry => entry.cancelHash === digest(secret))
      check(booking, 404, 'Povezava za preklic ni veljavna.')
      if (booking.status === 'cancelled') return { reference: booking.reference }
      check(['pending', 'confirmed'].includes(booking.status), 409, 'Za preklic pokličite restavracijo.')
      const local = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Ljubljana', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23'
      }).format(new Date(Date.now() + state.settings.cancellationNotice * 60000)).replace(' ', 'T')
      check(booking.date + 'T' + booking.time >= local, 409, 'Za preklic tik pred obiskom pokličite restavracijo.')
      booking.status = 'cancelled'
      changeStock(state, booking.date, booking.lines, 1)
      log(state, 'guest', 'Rezervacija preklicana', booking.reference)
      return { reference: booking.reference, notice: queueNotice(state, booking, config) }
    })
    await deliverNotice(result.notice)
    res.json({ reference: result.reference, status: 'cancelled' })
  })

  api.patch('/desk/bookings/:id', floor, async (req, res) => {
    const { selections, ...patch } = parse(schema.bookingUpdate, req.body)
    const result = await store.change(state => {
      const booking = state.reservations.find(x => x.id === req.params.id)
      check(booking, 404, 'Rezervacije ni mogoče najti.')
      const before = booking.status
      check(activeBooking.includes(before), 409, 'Rezervacija je zaključena.')
      check(!patch.status || patch.status === before || bookingFlow[before].includes(patch.status),
        409, 'Prehod v to stanje ni dovoljen.')
      const candidate = { ...booking, ...patch }
      const timingChanged = candidate.date !== booking.date || candidate.time !== booking.time
      const placementChanged = timingChanged || patch.party !== undefined || patch.tableIds !== undefined
      const now = new Date()
      if (patch.status === 'cancelled') {
        check(!placementChanged && selections === undefined, 400, 'Preklic pošljite kot samostojno spremembo.')
        changeStock(state, booking.date, booking.lines, 1)
      } else {
        if (timingChanged) check(serviceTimes(state.settings, candidate.date, now, 'booking', true).includes(candidate.time), 409, 'Termin ni na voljo.')
        if (placementChanged) check(candidate.party <= state.settings.maxParty && canBook(state, candidate, candidate.id, true),
          409, 'Mize ali kapaciteta za ta termin niso na voljo.')
        if (selections !== undefined || (candidate.date !== booking.date && booking.lines.some(line => line.dailyId))) {
          check(selections !== undefined, 409, 'Ponovno izberite dnevne jedi za novi datum.')
          changeStock(state, booking.date, booking.lines, 1)
          candidate.lines = snapshotLines(state, candidate.date, selections, 'dine-in', now)
          check(candidate.lines.reduce((sum, line) => sum + line.quantity, 0) <= candidate.party * 3, 400, 'Izberite največ tri jedi na gosta.')
          changeStock(state, candidate.date, candidate.lines, -1)
        }
      }
      Object.assign(booking, candidate)
      log(state, req.staff.username, 'Rezervacija posodobljena', booking.reference)
      return { booking: cleanBooking(booking), notice: before !== booking.status ? queueNotice(state, booking, config) : null }
    })
    await deliverNotice(result.notice)
    res.json(result.booking)
  })

  function pricing(state, input, selections, now) {
    const lines = snapshotLines(state, input.date, selections, input.channel, now)
    check(lines.length > 0 && lines.reduce((sum, line) => sum + line.quantity, 0) <= 100, 400, 'Preverite količine v naročilu.')
    const subtotal = linesTotal(lines)
    let fee = 0
    if (input.channel === 'delivery') {
      const zone = state.settings.deliveryZones.find(x => x.postcode.toUpperCase() === input.postcode.toUpperCase())
      check(zone && !state.settings.deliveryPaused, 400, 'Preverite poštno številko in območje dostave.')
      check(subtotal >= zone.minimum, 400, 'Naročilo ne dosega najnižjega zneska za dostavo.')
      fee = zone.fee
    }
    return { lines, subtotal, fee, total: subtotal + fee }
  }

  api.post('/quote', async (req, res) => {
    await limit(req, 'quote', 120)
    const { selections, ...input } = parse(schema.quote, req.body)
    const state = await store.read()
    check(allowed(state, config, 'ordering'), 403, 'Za naročilo pokličite 080 19 44.')
    const { subtotal, fee, total } = pricing(state, input, selections, new Date())
    res.json({ subtotal, fee, total })
  })

  async function createOrder(req, res, desk) {
    if (!desk) await limit(req, 'order', 15)
    const { selections, idempotencyKey, ...input } = parse(schema.order, req.body)
    const inputHash = digest(JSON.stringify({ input, selections, desk }))
    const result = await store.change(state => {
      const duplicate = idempotencyKey && state.orders.find(x => x.idempotencyKey === idempotencyKey)
      if (duplicate) {
        check(duplicate.inputHash === inputHash, 409, 'Ta zahteva je bila že uporabljena.')
        const { reference, status, subtotal, fee, total } = duplicate
        return { reference, status, subtotal, fee, total, trackingToken: receiptToken(state, 'order', duplicate.id) }
      }
      const settings = state.settings
      const now = new Date()
      check(desk || allowed(state, config, 'ordering'), 403, 'Za naročilo pokličite 080 19 44.')
      check(serviceTimes(settings, input.date, now, 'order', desk).includes(input.time), 409, 'Izbrani termin ni več na voljo.')
      const booked = state.orders.filter(x => x.date === input.date && x.time === input.time && !['rejected', 'cancelled'].includes(x.status))
      check(booked.length < settings.orderLimit, 409, 'Izbrani termin je zapolnjen.')
      if (input.channel === 'delivery') check(input.address.length >= 5, 400, 'Vnesite naslov za dostavo.')
      const { lines, subtotal, fee, total } = pricing(state, input, selections, now)
      state.receiptSecret ||= token()
      const key = id()
      const trackingToken = receiptToken(state, 'order', key)
      const record = {
        ...input, id: key, reference: reference('N'), trackingHash: digest(trackingToken), idempotencyKey, inputHash,
        source: desk ? 'phone' : 'web', status: desk ? 'accepted' : 'pending', paymentStatus: 'unpaid',
        lines, fee, subtotal, total, kitchenNote: '', createdAt: now.toISOString()
      }
      changeStock(state, record.date, lines, -1)
      state.orders.push(record)
      log(state, req.staff?.username || 'guest', 'Naročilo ustvarjeno', record.reference)
      return { reference: record.reference, status: record.status, trackingToken, subtotal, fee, total: record.total }
    })
    res.status(201).json(result)
  }

  api.post('/orders', (req, res) => createOrder(req, res, false))
  api.post('/desk/orders', floor, (req, res) => createOrder(req, res, true))
  api.post('/track', async (req, res) => {
    const secret = parse(z.string().regex(/^[\w-]{43}$/), req.body.token)
    const order = (await store.read()).orders.find(entry => entry.trackingHash === digest(secret))
    check(order, 404, 'Naročila ni mogoče najti.')
    const { reference, date, time, status, paymentStatus } = order
    res.json({ reference, date, time, status, paymentStatus })
  })
  api.patch('/desk/orders/:id', floor, async (req, res) => {
    const patch = parse(schema.orderUpdate, req.body)
    const result = await store.change(state => {
      const order = state.orders.find(x => x.id === req.params.id)
      check(order, 404, 'Naročila ni mogoče najti.')
      const status = patch.status
      if (status && status !== order.status) {
        check(orderFlow[order.status].includes(status) && (status !== 'dispatched' || order.channel === 'delivery'),
          409, 'Prehod v to stanje ni dovoljen.')
        if (['rejected', 'cancelled'].includes(status)) changeStock(state, order.date, order.lines, 1)
      }
      Object.assign(order, patch)
      log(state, req.staff.username, 'Naročilo posodobljeno', order.reference)
      return cleanOrder(order)
    })
    res.json(result)
  })
  api.post('/catering', async (req, res) => {
    await limit(req, 'catering', 10)
    const data = parse(schema.catering, req.body)
    const result = await store.change(state => {
      check(allowed(state, config, 'catering'), 403, 'Za catering pokličite 080 19 44.')
      check(data.date >= today(), 400, 'Izberite prihodnji datum dogodka.')
      const referenceCode = reference('C')
      state.catering.push({ ...data, id: id(), reference: referenceCode, status: 'new', createdAt: new Date().toISOString() })
      log(state, 'guest', 'Povpraševanje prejeto', referenceCode)
      return { reference: referenceCode }
    })
    res.status(201).json(result)
  })

  api.get('/session', async (req, res) => res.json({ user: await session(req), demo: config.demo }))
  api.post('/session', async (req, res) => {
    await limit(req, 'login', 10, 15 * 60000)
    const credentials = parse(z.object({ username: z.string().trim().max(40), password: z.string().max(150) }), req.body)
    const state = await store.read()
    const username = credentials.username.toLowerCase()
    const user = Object.hasOwn(state.staff, username) ? state.staff[username] : null
    const matched = passwordMatches(credentials.password, user?.password || dummyPassword)
    check(matched && user?.enabled, 401, 'Napačno uporabniško ime ali geslo.')
    const secret = token()
    await store.change(state => {
      const now = Date.now()
      for (const [key, active] of Object.entries(state.sessions)) if (active.expires <= now) delete state.sessions[key]
      state.sessions[digest(secret)] = { username: user.username, expires: now + 12 * hour }
    })
    res.cookie('cb_session', secret, { httpOnly: true, secure: !config.demo, sameSite: 'strict', maxAge: 12 * hour, path: '/' })
    res.json({ user: { username: user.username, name: user.name, role: user.role }, demo: config.demo })
  })
  api.delete('/session', async (req, res) => {
    const secret = sessionKey(req)
    if (secret) await store.change(state => { delete state.sessions[digest(secret)] })
    res.clearCookie('cb_session', { httpOnly: true, secure: !config.demo, sameSite: 'strict', path: '/' }).json({ ok: true })
  })

  api.get('/desk', floor, async (req, res) => {
    const date = parse(z.iso.date(), req.query.date || today())
    const state = await store.read()
    const payload = {
      date, today: today(), demo: config.demo, stats: metrics(state, date),
      reservations: sorted(state.reservations.filter(x => x.date === date)).map(cleanBooking),
      orders: sorted(state.orders.filter(x => x.date === date)).map(cleanOrder),
      tables: state.tables, settings: state.settings, daily: state.daily[date], menu: state.menu
    }
    if (req.staff.role === 'owner') Object.assign(payload, {
      dailyDates: Object.keys(state.daily).sort().reverse(),
      catering: [...state.catering].reverse(), activity: state.activity, staff: staffList(state),
      notices: state.notices.map(({ token, to, ...notice }) => notice), release: config.intake
    })
    res.json(payload)
  })
  api.get('/desk/calendar', floor, async (req, res) => {
    const from = parse(z.iso.date(), req.query.from || today())
    const until = parse(z.iso.date(), req.query.until || from)
    check(until >= from && Date.parse(until) - Date.parse(from) <= 32 * 86400000, 400, 'Izberite obdobje do 32 dni.')
    const state = await store.read()
    res.json(sorted(state.reservations.filter(x => x.date >= from && x.date <= until)).map(cleanBooking))
  })
  api.get('/kitchen', kitchen, async (req, res) => {
    const date = parse(z.iso.date(), req.query.date || today())
    const state = await store.read()
    res.json({ date, demo: config.demo, tickets: kitchenTickets(state, date) })
  })
  api.patch('/kitchen/:kind/:id', kitchen, async (req, res) => {
    const intended = parse(z.enum(['preparing', 'ready', 'served']), req.body.stage)
    const kind = parse(z.enum(['order', 'booking']), req.params.kind)
    await store.change(state => {
      const order = kind === 'order'
      const record = (order ? state.orders : state.reservations).find(x => x.id === req.params.id)
      check(record, 404, 'Listka ni mogoče najti.')
      const current = order ? record.status === 'accepted' ? 'queued' : record.status : record.kitchenState
      check(order || ['confirmed', 'arrived', 'dining', 'payment'].includes(record.status), 409, 'Listek ni aktiven.')
      check(kitchenFlow[current]?.includes(intended), 409, 'Listek je bil medtem posodobljen.')
      if (order) {
        check(intended !== 'served', 409, 'Prevzem in dostavo zaključi strežba.')
        record.status = intended
      } else record.kitchenState = intended
      log(state, req.staff.username, 'Kuhinja · ' + intended, record.reference)
    })
    res.json({ ok: true })
  })

  api.put('/control/daily/:date', owner, async (req, res) => {
    const date = parse(z.iso.date(), req.params.date)
    const { revision, ...data } = parse(schema.daily, req.body)
    const updated = await store.change(state => {
      const currentRevision = state.daily[date]?.revision || 0
      check(revision === undefined || revision === currentRevision, 409, 'Meni se je medtem spremenil. Osveži stran in ponovno preveri zalogo.')
      for (const item of data.items) {
        check(!item.menuItemId || state.menu.items.some(x => x.id === item.menuItemId), 400, 'Izvorna jed ne obstaja.')
        check(item.allergens.every(code => code in state.menu.allergens), 400, 'Neveljavna oznaka alergena.')
      }
      state.daily[date] = { ...data, updatedAt: new Date().toISOString(), revision: currentRevision + 1 }
      log(state, req.staff.username, 'Dnevni meni · ' + data.stage, date)
      return state.daily[date]
    })
    res.json(updated)
  })
  api.put('/control/item', owner, async (req, res) => {
    const data = parse(schema.item, req.body)
    await store.change(state => {
      check(state.menu.categories.some(c => c.id === data.category), 400, 'Kategorija ni veljavna.')
      check(data.allergens.every(code => code in state.menu.allergens), 400, 'Neveljavna oznaka alergena.')
      const existing = state.menu.items.find(x => x.id === data.id)
      if (existing) Object.assign(existing, data)
      else state.menu.items.push(data)
      log(state, req.staff.username, 'Jed posodobljena', data.name.sl)
    })
    res.json({ ok: true })
  })
  api.put('/control/category', owner, async (req, res) => {
    const data = parse(schema.category, req.body)
    await store.change(state => {
      const existing = state.menu.categories.find(x => x.id === data.id)
      if (existing) Object.assign(existing, data)
      else state.menu.categories.push(data)
      log(state, req.staff.username, 'Kategorija posodobljena', data.name.sl)
    })
    res.json({ ok: true })
  })
  api.put('/control/table', owner, async (req, res) => {
    const data = parse(schema.table, req.body)
    await store.change(state => {
      const existing = state.tables.find(x => x.id === data.id)
      if (existing) {
        const hasBookings = state.reservations.some(x => x.date >= today() && activeBooking.includes(x.status) && x.tableIds.includes(data.id))
        check(!hasBookings || (data.seats >= existing.seats && data.status !== 'unavailable'), 409, 'Miza ima aktivne rezervacije.')
        Object.assign(existing, data)
      } else state.tables.push(data)
      log(state, req.staff.username, 'Miza posodobljena', data.label)
    })
    res.json({ ok: true })
  })
  api.patch('/desk/tables/:id', floor, async (req, res) => {
    const status = parse(z.enum(['available', 'cleaning', 'unavailable']), req.body.status)
    await store.change(state => {
      const table = state.tables.find(x => x.id === req.params.id)
      check(table, 404, 'Mize ni mogoče najti.')
      if (status === 'unavailable') {
        check(!state.reservations.some(x => x.date >= today() && activeBooking.includes(x.status) && x.tableIds.includes(table.id)),
          409, 'Miza ima aktivne rezervacije.')
      }
      table.status = status
      log(state, req.staff.username, 'Stanje mize posodobljeno', table.label)
    })
    res.json({ ok: true })
  })
  api.delete('/control/table/:id', owner, async (req, res) => {
    await store.change(state => {
      check(!state.reservations.some(x => x.date >= today() && activeBooking.includes(x.status) && x.tableIds.includes(req.params.id)),
        409, 'Miza ima aktivne rezervacije.')
      state.tables = state.tables.filter(x => x.id !== req.params.id)
      log(state, req.staff.username, 'Miza odstranjena', req.params.id)
    })
    res.json({ ok: true })
  })
  api.put('/control/settings', owner, async (req, res) => {
    const data = parse(schema.settings, req.body)
    check(data.walkInSeats < data.capacity && data.maxParty <= data.capacity, 400, 'Preverite kapaciteto in velikost skupin.')
    await store.change(state => {
      state.settings = data
      log(state, req.staff.username, 'Nastavitve shranjene', '')
    })
    res.json({ ok: true })
  })
  api.put('/control/staff', owner, async (req, res) => {
    const { password, ...input } = parse(staffSchema, req.body)
    check(input.username !== 'owner' || (input.role === 'owner' && input.enabled), 409, 'Glavni račun mora ostati aktiven.')
    const encoded = password ? passwordHash(password) : null
    await store.change(state => {
      const existing = Object.hasOwn(state.staff, input.username) ? state.staff[input.username] : null
      check(existing || encoded, 400, 'Za nov račun vnesite geslo.')
      Object.defineProperty(state.staff, input.username, {
        value: { ...input, password: encoded || existing.password }, writable: true, enumerable: true, configurable: true
      })
      if (encoded) {
        for (const [key, active] of Object.entries(state.sessions)) if (active.username === input.username) delete state.sessions[key]
      }
      log(state, req.staff.username, 'Uporabnik posodobljen', input.username)
    })
    res.json({ ok: true })
  })
  api.patch('/control/catering/:id', owner, async (req, res) => {
    const status = parse(z.enum(['new', 'replied', 'closed']), req.body.status)
    await store.change(state => {
      const record = state.catering.find(x => x.id === req.params.id)
      check(record, 404, 'Povpraševanja ni mogoče najti.')
      record.status = status
      log(state, req.staff.username, 'Catering posodobljen', record.reference)
    })
    res.json({ ok: true })
  })
  api.post('/control/notices/:id/retry', owner, async (req, res) => {
    check(config.email, 409, 'Pošiljatelj e-pošte ni nastavljen.')
    await deliverNotice(req.params.id, true)
    res.json({ ok: true })
  })

  api.post('/control/media', owner, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '3mb' }), async (req, res) => {
    const bytes = req.body
    const mime = req.get('content-type')
    const magic = Buffer.isBuffer(bytes) && ({
      'image/jpeg': () => bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')),
      'image/png': () => bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
      'image/webp': () => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    }[mime]?.())
    check(magic, 400, 'Naložite sliko JPEG, PNG ali WebP.')
    const key = id()
    await store.putMedia(key, mime, bytes)
    res.status(201).json({ url: '/api/media/' + key })
  })
  api.get('/media/:id', async (req, res) => {
    check(/^[a-f0-9-]{36}$/.test(req.params.id), 404, 'Slike ni mogoče najti.')
    const media = await store.media(req.params.id)
    check(media, 404, 'Slike ni mogoče najti.')
    res.type(media.mime).set('Cache-Control', 'public, max-age=31536000, immutable').send(Buffer.from(media.bytes))
  })

  api.use((_, res) => res.status(404).json({ error: 'Te strani ni mogoče najti.' }))
  api.use((error, req, res, _next) => {
    const status = error.status || 500
    if (status >= 500) console.error('Cityburger API', req.method, req.route?.path || req.path, error.message)
    res.status(status).json({ error: status >= 500 ? 'Storitev trenutno ni dosegljiva.' : error.message })
  })
  return api
}

const httpOrigin = host => 'http://' + host
const httpsOrigin = host => 'https://' + host
