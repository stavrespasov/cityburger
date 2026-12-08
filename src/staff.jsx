import { useCallback, useEffect, useState } from 'react'
import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, ChefHat, CircleDollarSign, ClipboardList, Clock3,
  DoorOpen, Grid2X2, Image, LayoutDashboard, LogOut, Menu, Plus, Search, Settings, Truck, Users, Utensils, X
} from 'lucide-react'
import { addDays, api, Feedback, Field, localDate, money, Status, statusText, useAction } from './shared.jsx'
import { CatalogEditor, DailyEditor, FloorPlan, MediaEditor, SettingsEditor, StaffEditor } from './staff-editors.jsx'

const navigation = [
  ['overview', 'Pregled', LayoutDashboard], ['orders', 'Naročila', ClipboardList],
  ['bookings', 'Rezervacije', CalendarDays], ['tables', 'Mize', Grid2X2], ['daily', 'Dnevni meni', Utensils],
  ['menu', 'Jedilni list', Menu], ['kitchen', 'Kuhinja', ChefHat], ['delivery', 'Dostava', Truck],
  ['catering', 'Catering', Users], ['photos', 'Fotografije', Image], ['analytics', 'Analitika', Activity],
  ['staff', 'Zaposleni', Users], ['settings', 'Nastavitve', Settings], ['log', 'Dnevnik aktivnosti', Clock3]
]
const roleTitle = { owner: 'Vodja', floor: 'Strežba', kitchen: 'Kuhinja' }
const channelTitle = { pickup: 'Prevzem', delivery: 'Dostava', 'dine-in': 'V lokalu' }
const bookingStates = {
  pending: ['confirmed', 'cancelled'], confirmed: ['arrived', 'cancelled'], arrived: ['dining', 'completed', 'cancelled'],
  dining: ['payment', 'completed'], payment: ['completed']
}
const orderStates = {
  pending: ['accepted', 'rejected', 'cancelled'], accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'], ready: ['dispatched', 'completed', 'cancelled'], dispatched: ['completed', 'cancelled']
}
const transitions = {
  confirmed: 'Potrdi', arrived: 'Označi prihod', dining: 'Pri mizi', payment: 'Račun', completed: 'Zaključi',
  cancelled: 'Prekliči', accepted: 'Sprejmi', rejected: 'Zavrni', preparing: 'Začni pripravo', ready: 'Označi pripravljeno',
  dispatched: 'Predaj dostavi', served: 'Označi postreženo'
}
const adminRoute = '/admin'
const floorRoute = '/strezba'
const kitchenRoute = '/kuhinja'

function Login({ demo, mode, onLogin }) {
  const action = useAction()
  const submit = async event => {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const result = await action.perform(() => api('/session', { method: 'POST', body: fields }))
    if (result) onLogin(result.user)
  }
  return <main className="staff-login">
    <div className="login-brand"><a href="/" className="mono"><ArrowLeft size={17}/> CITYBURGER</a>
      <div><p className="mono label">CITYBURGER® KOPER</p><h1 className="display">{mode.toUpperCase()}.</h1></div>
      <p className="mono label">ANKARANSKA CESTA 7</p>
    </div>
    <div className="login-panel">
      <form onSubmit={submit}>
        <h2>Prijava za osebje</h2>
        {demo && <p className="demo-notice">Demo računi: owner, floor, kitchen. Geslo: cityburger-demo.</p>}
        <Field label="Uporabniško ime"><input name="username" autoComplete="username" required/></Field>
        <Field label="Geslo"><input name="password" type="password" autoComplete="current-password" required/></Field>
        <Feedback error={action.error}/>
        <button className="button primary wide" disabled={action.busy}>Prijava <ArrowRight size={17}/></button>
      </form>
    </div>
  </main>
}

function StaffHead({ title, date, setDate, user, demo, toggle, kitchenMode = false, logout }) {
  return <header className="staff-head">
    <div className="staff-head-title">{toggle && <button className="icon-button staff-nav-toggle" aria-label="Odpri navigacijo" onClick={toggle}><Menu/></button>}
      <div><p className="mono label">CITYBURGER / {kitchenMode ? 'KUHINJA' : 'OPERATIVA'}</p><h1>{title}</h1></div>
    </div>
    <div className="staff-head-tools">
      {demo && <span className="demo-pill mono">DEMO</span>}
      <label className="staff-date"><CalendarDays size={16}/><input aria-label="Datum storitve" type="date" value={date} onChange={event => { if (event.target.value) setDate(event.target.value) }}/></label>
      <span className="staff-user">{user.name}</span>
      <button className="icon-button logout" onClick={logout} aria-label="Odjava"><LogOut size={18}/></button>
    </div>
  </header>
}

function Overview({ data, select, analytics }) {
  const cards = [
    ['Naročila', data.stats.orders, ClipboardList, 'orders'], ['Pričakovani gostje', data.stats.expected, Users, 'bookings'],
    ['Listki v kuhinji', data.stats.kitchen, ChefHat, 'kitchen'], ['Zabeležena prodaja', money(data.stats.sales), CircleDollarSign, 'analytics']
  ]
  return <>
    <div className="metric-grid">{cards.map(([label, amount, Icon, key]) => <button key={key} className="metric" onClick={() => select(key)}>
      <span><Icon size={20}/>{label}</span><strong>{amount}</strong><ArrowUpRight size={16} className="metric-arrow"/>
    </button>)}</div>
    <div className="overview-grid">
      <section className="staff-panel"><div className="panel-title"><h2>{analytics ? 'Prodaja po jedeh' : 'Najbolj prodajane jedi'}</h2><span className="mono fine">{data.date}</span></div>
        {data.stats.top.length ? <div className="sales-bars">{data.stats.top.map(entry => <div key={entry.name}><span>{entry.name}</span><strong>{entry.quantity}</strong><progress max={data.stats.top[0].quantity} value={entry.quantity}/></div>)}</div>
          : <p className="empty staff-empty">Za izbrani datum še ni zaključenih naročil.</p>}
      </section>
      <section className="staff-panel"><div className="panel-title"><h2>{analytics ? 'Podatki o storitvi' : 'Danes v lokalu'}</h2></div>
        <div className="summary-list">
          {[
            ['Rezervacije v pregledu', data.stats.reservations, 'bookings'], ['Zasedene mize', data.stats.occupied, 'tables'],
            ['Razprodane ali izključene jedi', data.stats.soldOut, 'menu'], ['Neodgovorjena povpraševanja', data.stats.catering, 'catering'],
            ['Neuspešna obvestila', data.stats.failed, 'log']
          ].map(([label, value, key]) => <button key={key} onClick={() => select(key)}>{label}<strong>{value}</strong></button>)}
        </div>
      </section>
    </div>
  </>
}

function Lines({ lines }) {
  return <ul className="ticket-lines">{lines.map((line, index) => <li key={line.id + ':' + line.variant + ':' + index}>
    <strong>{line.quantity}×</strong><span>{line.name.sl}{line.portion.sl && <small>{line.portion.sl}</small>}
      {line.modifiers?.length > 0 && <small>{line.modifiers.map(option => option.name.sl).join(', ')}</small>}</span>
  </li>)}</ul>
}

function KitchenBoard({ date, mutate, compact = false }) {
  const [payload, setPayload] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try { setPayload(await api('/kitchen?date=' + encodeURIComponent(date))); setError('') }
    catch (issue) { setError(issue.message) }
  }, [date])
  useEffect(() => {
    const initial = setTimeout(load, 0)
    const timer = setInterval(load, 5000)
    return () => { clearTimeout(initial); clearInterval(timer) }
  }, [load])
  const tickets = payload?.date === date ? payload.tickets : []
  const stages = [['queued', 'ZA PRIPRAVO', 'preparing'], ['preparing', 'V PRIPRAVI', 'ready'], ['ready', 'PRIPRAVLJENO', 'served']]
  return <div className={compact ? 'kitchen-board kitchen-compact' : 'kitchen-board'}>
    <Feedback error={error}/>
    <div className="kitchen-summary mono"><span><span className="active-dot"/> {tickets.length} AKTIVNIH LISTKOV</span><span>{date}</span></div>
    <div className="kitchen-columns">{stages.map(([stage, label, next]) => {
      const current = tickets.filter(ticket => ticket.stage === stage)
      return <section className={'kitchen-column kitchen-' + stage} key={stage}><h2>{label}<span>{current.length}</span></h2>
        {current.length ? current.map(ticket => <article className="kitchen-ticket" key={ticket.id}>
          <div className="ticket-head"><strong>{ticket.time}</strong><span className="mono">{ticket.reference}<small>{ticket.tables.join(', ') || channelTitle[ticket.type]}</small></span></div>
          <Lines lines={ticket.lines}/>{ticket.note && <p className="ticket-note">{ticket.note}</p>}
          {ticket.kind === 'booking' || next !== 'served' ? <button className="button kitchen-next" onClick={async () => {
            await mutate('/kitchen/' + ticket.kind + '/' + ticket.id, 'PATCH', { stage: next })
            await load()
          }}>{transitions[next]} <ArrowRight size={17}/></button> : <p className="ticket-handoff">Prevzem vodi strežba</p>}
        </article>) : <p className="kitchen-empty">{payload ? 'Ni listkov.' : 'Nalaganje …'}</p>}
      </section>
    })}</div>
  </div>
}

function DeskEntry({ mode, data, mutate, close }) {
  const booking = mode === 'booking'
  const [party, setParty] = useState(2)
  const [availability, setAvailability] = useState({})
  const [selected, setSelected] = useState({})
  const [channel, setChannel] = useState('pickup')
  useEffect(() => {
    let active = true
    api('/availability?' + new URLSearchParams({ date: data.date, type: booking ? 'booking' : 'order', party, desk: '1' }))
      .then(result => { if (active) setAvailability(result) })
      .catch(() => { if (active) setAvailability({}) })
    return () => { active = false }
  }, [data.date, party, booking])
  const products = booking ? availability.preorderItems || [] : data.menu.items.filter(item => item.available &&
    (channel === 'dine-in' ? item.preorder : item[channel]))
  const submit = async event => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const fields = Object.fromEntries(values)
    const selections = Object.entries(selected).filter(([, quantity]) => quantity > 0).map(([key, quantity]) => {
      const [id, variant] = key.split(':')
      return { id, variant, quantity }
    })
    const body = booking ? { ...fields, party, walkIn: values.get('walkIn') === 'on', tableIds: values.getAll('tableIds') } : { ...fields, channel }
    const result = await mutate('/desk/' + (booking ? 'bookings' : 'orders'), 'POST', { ...body, date: data.date, selections })
    if (result) close()
  }
  return <form className="staff-panel edit-form" onSubmit={submit}>
    <div className="panel-title"><h2>{booking ? 'Vpis rezervacije' : 'Telefonsko naročilo'}</h2><button className="icon-button" type="button" aria-label="Zapri" onClick={close}><X size={20}/></button></div>
    <div className="staff-fields">
      <Field label="Ime"><input name="name" required minLength={2} maxLength={100}/></Field>
      <Field label="Telefon"><input name="phone" type="tel" required minLength={5} maxLength={35}/></Field>
      <Field label="E-pošta"><input name="email" type="email"/></Field>
      {booking ? <Field label="Gostje"><input type="number" min="1" max={availability.maxParty || 100} value={party} onChange={event => setParty(Number(event.target.value))} required/></Field>
        : <Field label="Kanal"><select value={channel} onChange={event => { setChannel(event.target.value); setSelected({}) }}><option value="pickup">Prevzem</option><option value="delivery">Dostava</option><option value="dine-in">V lokalu</option></select></Field>}
      <Field label="Ura"><select name="time" required><option value="">Izberi termin</option>{(availability.times || []).map(time => <option key={time}>{time}</option>)}</select></Field>
      {booking ? <Field label="Mize"><select name="tableIds" multiple>{data.tables.filter(table => table.status !== 'unavailable').map(table => <option value={table.id} key={table.id}>{table.label} · {table.seats}</option>)}</select></Field>
        : <Field label="Plačilo"><select name="payment"><option value="cash">Gotovina</option><option value="card">Kartica</option></select></Field>}
      {!booking && channel === 'delivery' && <><Field label="Naslov"><input name="address" required/></Field><Field label="Poštna številka"><input name="postcode" required/></Field><Field label="Navodila"><input name="instructions"/></Field></>}
    </div>
    {booking && <label className="choice"><input name="walkIn" type="checkbox"/> Gostje so že prišli</label>}
    <Field label="Opomba"><textarea name="notes" rows="2" maxLength={600}/></Field>
    {products.length > 0 && <details className="form-details"><summary>Jedi {Object.values(selected).reduce((a, b) => a + b, 0) > 0 && '· ' + Object.values(selected).reduce((a, b) => a + b, 0)}</summary><div className="desk-food-list">
      {products.flatMap(item => item.variants.filter(variant => variant.cents !== null).map(variant => {
        const key = item.id + ':' + variant.id
        return <Field key={key} label={[item.name.sl, variant.name.sl, money(variant.cents)].filter(Boolean).join(' · ')}>
          <input type="number" min="0" max="25" value={selected[key] || 0} onChange={event => setSelected({ ...selected, [key]: Number(event.target.value) })}/>
        </Field>
      }))}
    </div></details>}
    <button className="button primary">Shrani <ArrowRight size={17}/></button>
  </form>
}

function RecordList({ data, mode, mutate }) {
  const booking = mode === 'booking'
  const [entry, setEntry] = useState(false)
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [calendar, setCalendar] = useState(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [calendarError, setCalendarError] = useState('')
  useEffect(() => {
    if (!calendarOpen || !booking) return
    let alive = true
    api('/desk/calendar?' + new URLSearchParams({ from: data.date, until: addDays(data.date, 6) }))
      .then(items => { if (alive) { setCalendar({ date: data.date, items }); setCalendarError('') } })
      .catch(issue => { if (alive) setCalendarError(issue.message) })
    return () => { alive = false }
  }, [booking, calendarOpen, data.date, data.reservations])
  const all = booking ? data.reservations : data.orders
  const filtered = all.filter(record => (!status || record.status === status) &&
    (!query || [record.name, record.reference, record.phone].join(' ').toLowerCase().includes(query.toLowerCase())))
  const statuses = [...new Set(all.map(record => record.status))]
  return <>
    <div className="staff-toolbar">
      <label className="search-field"><Search size={18}/><input aria-label="Iskanje" placeholder="Išči po imenu ali številki" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <select aria-label="Stanje" value={status} onChange={event => setStatus(event.target.value)}><option value="">Vsa stanja</option>{statuses.map(value => <option key={value} value={value}>{statusText(value)}</option>)}</select>
      {booking && <button className="button outline" onClick={() => setCalendarOpen(!calendarOpen)}><CalendarDays size={17}/>{calendarOpen ? 'Dnevni seznam' : 'Tedenski pregled'}</button>}
      <button className="button primary staff-add" onClick={() => setEntry(!entry)}><Plus size={19}/>{booking ? 'Nova rezervacija' : 'Novo naročilo'}</button>
    </div>
    {entry && <DeskEntry mode={mode} data={data} mutate={mutate} close={() => setEntry(false)}/>}
    {booking && calendarOpen && <section className="staff-panel"><div className="panel-title"><h2>Tedenski pregled</h2></div>
      <Feedback error={calendarError}/><div className="week-grid">{Array.from({ length: 7 }, (_, offset) => {
        const date = addDays(data.date, offset)
        const records = calendar?.date === data.date ? calendar.items.filter(record => record.date === date) : []
        return <article key={date}><h3>{date.slice(5)}</h3>{records.map(record => <p key={record.id}>{record.time} · {record.party} · {record.name}</p>)}</article>
      })}</div></section>}
    <div className="staff-panel records-panel">
      <div className="record-list-heading mono"><span>TERMIN / STRANKA</span><span>STANJE</span><span>{booking ? 'GOSTJE' : 'VREDNOST'}</span><span/></div>
      {filtered.length ? filtered.map(record => <Record key={record.id} booking={booking} record={record} data={data} mutate={mutate}/>)
        : <p className="empty staff-empty">{booking ? 'Za izbrani datum ni rezervacij.' : 'Za izbrani datum ni naročil.'}</p>}
    </div>
  </>
}

function Record({ booking, record, data, mutate }) {
  const path = '/desk/' + (booking ? 'bookings' : 'orders') + '/' + record.id
  const options = (booking ? bookingStates : orderStates)[record.status] || []
  const active = options.length > 0
  return <details className="record">
    <summary className="record-summary"><span><strong>{record.time} · {record.name}</strong><small>{record.reference} · {record.source === 'phone' ? 'Telefon' : record.source === 'walk-in' ? 'Prihod brez rezervacije' : 'Splet'}</small></span>
      <Status value={record.status}/><strong>{booking ? record.party : money(record.total)}</strong><Plus size={18}/></summary>
    <div className="record-details">
      <div className="record-information"><span><strong>Telefon</strong><a href={'tel:' + record.phone}>{record.phone}</a></span>{record.email && <span><strong>E-pošta</strong><a href={'mailto:' + record.email}>{record.email}</a></span>}
        {record.address && <span><strong>Dostava</strong>{record.address}, {record.postcode} {record.instructions}</span>}
        {record.accessibility && <span><strong>Dostopnost</strong>{record.accessibility}</span>}
        {!booking && <span><strong>Plačilo</strong>{record.payment === 'cash' ? 'Gotovina' : 'Kartica'} · {statusText(record.paymentStatus)}</span>}
        {record.notes && <span><strong>Opomba</strong>{record.notes}</span>}
      </div>
      {record.lines.length > 0 && <Lines lines={record.lines}/>}
      {active && <form className="record-edit" onSubmit={event => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const patch = { kitchenNote: fields.get('kitchenNote') }
        if (booking) Object.assign(patch, { date: fields.get('date'), time: fields.get('time'), party: Number(fields.get('party')), tableIds: fields.getAll('tableIds'), notes: fields.get('notes') })
        else patch.paymentStatus = fields.get('paymentStatus')
        mutate(path, 'PATCH', patch)
      }}>
        <div className="staff-fields">
          {booking ? <>
            <Field label="Datum"><input type="date" name="date" defaultValue={record.date} required/></Field>
            <Field label="Ura"><input type="time" name="time" defaultValue={record.time} required/></Field>
            <Field label="Gostje"><input type="number" name="party" min="1" defaultValue={record.party} required/></Field>
            <Field label="Dodeljene mize"><select name="tableIds" multiple defaultValue={record.tableIds}>{data.tables.map(table => <option value={table.id} key={table.id}>{table.label} ({table.seats})</option>)}</select></Field>
            <Field label="Opomba"><input name="notes" defaultValue={record.notes} maxLength={600}/></Field>
          </> : <Field label="Stanje plačila"><select name="paymentStatus" defaultValue={record.paymentStatus}><option value="unpaid">Neplačano</option><option value="paid">Plačano</option><option value="refunded">Povrnjeno</option></select></Field>}
          <Field label="Opomba za kuhinjo"><input name="kitchenNote" defaultValue={record.kitchenNote} maxLength={600}/></Field>
        </div>
        <button className="button outline">Shrani podatke</button>
      </form>}
      <div className="staff-actions">{options.filter(status => status !== 'dispatched' || record.channel === 'delivery').map(status => <button key={status} className={'button ' + (['cancelled', 'rejected'].includes(status) ? 'outline' : 'primary')} onClick={() => mutate(path, 'PATCH', { status })}>{transitions[status]}</button>)}
        {!booking && !active && record.status === 'completed' && record.paymentStatus === 'unpaid' && <button className="button primary" onClick={() => mutate(path, 'PATCH', { paymentStatus: 'paid' })}>Označi plačilo</button>}
      </div>
    </div>
  </details>
}

function CateringDesk({ data, mutate }) {
  return <section className="staff-panel"><div className="panel-title"><h2>Povpraševanja</h2></div>
    {data.catering.length ? data.catering.map(record => <details className="record" key={record.id}><summary className="record-summary">
      <span><strong>{record.name}</strong><small>{record.reference} · {record.date}</small></span>
      <Status value={record.status}/><strong>{record.guests}</strong><Plus size={18}/>
    </summary><div className="record-details"><p>{record.location} · {record.type}</p><p><a href={'tel:' + record.phone}>{record.phone}</a> · <a href={'mailto:' + record.email}>{record.email}</a></p><p>{record.notes}</p>
      <div className="staff-actions">{['new', 'replied', 'closed'].filter(status => status !== record.status).map(status => <button className="button outline" key={status} onClick={() => mutate('/control/catering/' + record.id, 'PATCH', { status })}>{statusText(status)}</button>)}</div>
    </div></details>) : <p className="empty staff-empty">Ni prejetih povpraševanj.</p>}
  </section>
}

function ActivityLog({ data, mutate }) {
  return <div className="overview-grid">
    <section className="staff-panel"><div className="panel-title"><h2>Zadnje spremembe</h2></div>
      {data.activity.length ? <ul className="activity-list">{data.activity.map((entry, index) => <li key={entry.at + index}><div><strong>{entry.action}</strong><small>{entry.actor} · {entry.subject}</small></div><time>{new Date(entry.at).toLocaleString('sl-SI', { timeZone: 'Europe/Ljubljana' })}</time></li>)}</ul>
        : <p className="empty staff-empty">Ni zabeleženih sprememb.</p>}
    </section>
    <section className="staff-panel"><div className="panel-title"><h2>Obvestila o rezervacijah</h2></div>
      {data.notices.length ? <ul className="activity-list">{data.notices.map(entry => <li key={entry.id}><div><strong>{entry.reference} · {statusText(entry.type)}</strong><small>{entry.status} · poskusi {entry.attempts}</small></div>
        {['failed', 'manual', 'queued', 'sending'].includes(entry.status) && <button className="button outline" onClick={() => mutate('/control/notices/' + entry.id + '/retry', 'POST')}>Ponovi</button>}
      </li>)}</ul> : <p className="empty staff-empty">Ni obvestil.</p>}
    </section>
  </div>
}

export function StaffSite({ path }) {
  const mode = ['/kuhinja', '/kitchen'].includes(path) ? 'Kitchen' : ['/strezba', '/floor'].includes(path) ? 'Floor' : 'Control'
  const [session, setSession] = useState(null)
  const [section, setSection] = useState(mode === 'Floor' ? 'tables' : new URLSearchParams(location.search).get('view') || 'overview')
  const [date, setDate] = useState(localDate)
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const action = useAction()
  const user = session?.user
  const canLoad = user && (mode === 'Control' && user.role === 'owner' || mode === 'Floor' && ['owner', 'floor'].includes(user.role))
  useEffect(() => {
    api('/session').then(setSession).catch(error => { setLoadError(error.message); setSession({ user: null }) })
    document.title = 'Cityburger ' + mode
  }, [mode])
  const refresh = useCallback(async () => {
    if (!canLoad) return
    try { setData(await api('/desk?date=' + encodeURIComponent(date))); setLoadError('') }
    catch (error) { setLoadError(error.message) }
  }, [canLoad, date])
  useEffect(() => {
    const timer = setTimeout(refresh, 0)
    return () => clearTimeout(timer)
  }, [refresh])
  useEffect(() => {
    if (mode !== 'Floor' || !canLoad) return
    const timer = setInterval(refresh, 12000)
    return () => clearInterval(timer)
  }, [mode, canLoad, refresh])
  const select = key => { setSection(key); setNavOpen(false) }
  const mutate = async (target, method, body) => {
    const result = await action.perform(() => api(target, { method, body }), 'Sprememba shranjena.')
    if (result) await refresh()
    return result
  }
  const logout = async () => {
    const result = await action.perform(() => api('/session', { method: 'DELETE' }))
    if (result) { setSession({ ...session, user: null }); setData(null) }
  }
  if (!session) return <p className="staff-loading">Nalaganje …</p>
  if (session.preview) return <main className="staff-unauthorized"><h1>Cityburger {mode}</h1>
    <p>Operativni dostop še ni nastavljen.</p><a className="button primary" href="/">Nazaj na Cityburger</a></main>
  if (!user) return <><Feedback error={loadError}/><Login mode={mode} demo={session.demo} onLogin={staff => setSession({ ...session, user: staff })}/></>
  if (mode === 'Kitchen' && ['kitchen', 'owner'].includes(user.role)) return <main className="kitchen-shell">
    <StaffHead title="Kuhinja" date={date} setDate={setDate} user={user} demo={session.demo} kitchenMode logout={logout}/>
    <Feedback error={action.error}/><KitchenBoard date={date} mutate={mutate}/>
  </main>
  if (!canLoad) return <main className="staff-unauthorized"><h1>{roleTitle[user.role]}</h1><p>Za ta zaslon je potrebna druga vloga.</p>
    <a className="button primary" href={user.role === 'kitchen' ? kitchenRoute : user.role === 'floor' ? floorRoute : adminRoute}>Odpri delovni zaslon</a>
    <button className="button outline" onClick={logout}>Odjava</button></main>
  const visibleNav = mode === 'Floor' ? navigation.filter(([key]) => ['orders', 'bookings', 'tables'].includes(key)) : navigation
  const current = visibleNav.find(([key]) => key === section) || visibleNav[0]
  const key = current[0]
  let panel
  if (data?.date === date) {
    if (key === 'overview' || key === 'analytics') panel = <Overview data={data} select={select} analytics={key === 'analytics'}/>
    else if (key === 'orders' || key === 'bookings') panel = <RecordList key={key + date} data={data} mode={key === 'orders' ? 'order' : 'booking'} mutate={mutate}/>
    else if (key === 'tables') panel = <FloorPlan data={data} mutate={mutate} owner={user.role === 'owner' && mode === 'Control'}/>
    else if (key === 'daily') panel = <DailyEditor key={date} data={data} mutate={mutate} selectDate={setDate}/>
    else if (key === 'menu') panel = <CatalogEditor data={data} mutate={mutate}/>
    else if (key === 'kitchen') panel = <KitchenBoard compact date={date} mutate={mutate}/>
    else if (key === 'settings' || key === 'delivery') panel = <SettingsEditor key={key} data={data} mutate={mutate} delivery={key === 'delivery'}/>
    else if (key === 'catering') panel = <CateringDesk data={data} mutate={mutate}/>
    else if (key === 'photos') panel = <MediaEditor data={data} mutate={mutate}/>
    else if (key === 'staff') panel = <StaffEditor data={data} mutate={mutate}/>
    else if (key === 'log') panel = <ActivityLog data={data} mutate={mutate}/>
  }
  return <div className={'staff-layout' + (navOpen ? ' staff-nav-open' : '')}>
    <aside className="staff-sidebar"><a className="staff-brand display" href="/">CITYBURGER<sup>®</sup></a><p className="mono">{mode.toUpperCase()}</p>
      <nav aria-label="Operativna navigacija">
        {visibleNav.map(([path, label, Icon]) => <button key={path} aria-current={key === path ? 'page' : undefined} onClick={() => select(path)}><Icon size={17}/>{label}</button>)}
      </nav>
      <div className="staff-sidebar-links">{mode === 'Control' && <><a href={floorRoute}><DoorOpen size={16}/> Strežba <ArrowUpRight size={13}/></a><a href={kitchenRoute}><ChefHat size={16}/> Kuhinjski zaslon <ArrowUpRight size={13}/></a></>}<a href="/"><ArrowLeft size={16}/> Spletna stran</a></div>
    </aside>
    <div className="staff-main"><StaffHead title={current[1]} date={date} setDate={setDate} user={user} demo={session.demo} toggle={() => setNavOpen(!navOpen)} logout={logout}/>
      <main className="staff-content"><Feedback error={loadError || action.error} message={action.message}/>{panel || <p className="empty">Nalaganje …</p>}</main>
    </div>
  </div>
}
