import { useState } from 'react'
import { ArrowRight, Check, ImagePlus, Plus, Printer, Search, Trash2, Upload, X } from 'lucide-react'
import { api, blankText, Feedback, Field, money, Status, statusText, useAction } from './shared.jsx'

const newId = () => crypto.randomUUID()
const checked = event => event.target.checked
const value = event => event.target.value
const euros = event => event.target.value === '' ? null : Math.round(Number(event.target.value) * 100)
const price = cents => cents === null ? '' : cents / 100
const newDailyItem = () => ({
  id: newId(), name: blankText(), description: blankText(), price: 0, stock: null, portion: '',
  allergens: [], image: '', available: true, visible: true, preorder: false
})
const initialDaily = () => ({ stage: 'draft', publishAt: '', items: [], revision: 0 })

function TextEdit({ label, item, onChange, required = false, multiline = false }) {
  const Input = multiline ? 'textarea' : 'input'
  return <div className="staff-fields">
    <Field label={label + ' (SL)'}><Input required={required} value={item.sl} onChange={event => onChange({ ...item, sl: value(event) })}/></Field>
    <Field label={label + ' (EN)'}><Input value={item.en} onChange={event => onChange({ ...item, en: value(event) })}/></Field>
  </div>
}

function Bool({ label, current, onChange }) {
  return <label className="choice"><input type="checkbox" checked={current} onChange={event => onChange(checked(event))}/>{label}</label>
}

function AllergenEdit({ items, selection, onChange }) {
  return <details className="form-details allergen-editor"><summary>Alergeni {selection.length ? '· ' + selection.join(', ') : ''}</summary>
    <div className="staff-checks">{Object.entries(items).sort().map(([code, label]) => <Bool key={code} label={label.sl || code} current={selection.includes(code)} onChange={selected => onChange(selected ? [...selection, code] : selection.filter(item => item !== code))}/>)}</div>
  </details>
}

function UploadImage({ image, onChange }) {
  const upload = useAction()
  return <div className="image-field">
    {image && <img src={image} alt="Predogled fotografije"/>}
    <label className="upload-field"><Upload size={18}/>{upload.busy ? 'Nalaganje …' : image ? 'Zamenjaj fotografijo' : 'Naloži fotografijo'}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={upload.busy} onChange={async event => {
        const file = event.target.files?.[0]
        if (!file) return
        const result = await upload.perform(() => api('/control/media', { method: 'POST', body: file }))
        if (result) onChange(result.url)
      }}/></label>
    {image && <button className="icon-button" type="button" onClick={() => onChange('')} aria-label="Odstrani fotografijo"><X size={18}/></button>}
    <Feedback error={upload.error}/>
  </div>
}

function localTimestamp(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Ljubljana', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23'
  }).format(new Date(iso)).replace(' ', 'T')
}

function fromLocalTimestamp(input) {
  const naive = Date.parse(input + ':00Z')
  const candidates = [1, 2].map(offset => new Date(naive - offset * 3600000).toISOString())
  return candidates.find(date => localTimestamp(date) === input) || ''
}

export function DailyEditor({ data, mutate, selectDate }) {
  const [draft, setDraft] = useState(() => data.daily || initialDaily())
  const [sourceDate, setSourceDate] = useState('')
  const [product, setProduct] = useState('')
  const [schedule, setSchedule] = useState(() => localTimestamp(data.daily?.publishAt))
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const patchItem = (key, patch) => setDraft(current => ({ ...current, items: current.items.map(item => item.id === key ? { ...item, ...patch } : item) }))
  const addItem = item => setDraft(current => ({ ...current, items: [...current.items, item] }))
  const save = async stage => {
    const publishAt = stage === 'scheduled' && schedule ? fromLocalTimestamp(schedule) : ''
    if (stage === 'scheduled' && !publishAt) { setError('Izberi veljaven čas objave v časovnem pasu Europe/Ljubljana.'); return }
    setError('')
    const record = { ...draft, stage, publishAt }
    const updated = await mutate('/control/daily/' + data.date, 'PUT', record)
    if (updated) setDraft(updated)
  }
  return <div className="editor-stack">
    <section className="staff-panel edit-form"><div className="panel-title"><div><h2>{data.date}</h2><p className="fine">Časovni pas Europe/Ljubljana</p></div><Status value={draft.stage}/></div>
      <div className="staff-toolbar editor-tools">
        <select aria-label="Kopiraj meni z datuma" value={sourceDate} onChange={event => setSourceDate(value(event))}>
          <option value="">Kopiraj pretekli meni</option>{data.dailyDates.filter(date => date !== data.date).map(date => <option key={date}>{date}</option>)}
        </select>
        <button className="button outline" disabled={!sourceDate} onClick={async () => {
          try {
            const result = await api('/desk?date=' + encodeURIComponent(sourceDate))
            if (result.daily) setDraft(current => ({ ...current, stage: 'draft', publishAt: '', items: result.daily.items.map(item => ({ ...item, id: newId() })) }))
          } catch (issue) { setError(issue.message) }
        }}>Kopiraj</button>
        <select aria-label="Odpri dan" value={data.date} onChange={event => selectDate(value(event))}><option>{data.date}</option>{data.dailyDates.filter(date => date !== data.date).map(date => <option key={date}>{date}</option>)}</select>
        <button className="button outline" onClick={() => setPreview(!preview)}>{preview ? 'Uredi' : 'Predogled'}</button>
        {preview && <button className="button outline" onClick={() => window.print()}><Printer size={16}/> Natisni / PDF</button>}
      </div>
      <Feedback error={error}/>
    </section>
    {preview ? <section className="print-daily staff-panel"><p className="mono label">CITYBURGER KOPER · {data.date}</p><h2 className="display">DNEVNI MENI.</h2>{draft.items.filter(item => item.visible).map(item =>
      <article key={item.id}><div><strong>{item.name.sl}</strong><p>{item.description.sl}</p></div><strong>{item.stock === 0 || !item.available ? 'Razprodano' : money(item.price)}</strong></article>)}</section> :
      <form className="staff-panel edit-form" onSubmit={event => { event.preventDefault(); save(event.nativeEvent.submitter?.value || 'draft') }}>
        <div className="panel-title"><h2>Jedi</h2><button className="button outline" type="button" onClick={() => addItem(newDailyItem())}><Plus size={17}/> Nova jed</button></div>
        <div className="staff-toolbar editor-tools">
          <select aria-label="Jed iz jedilnika" value={product} onChange={event => setProduct(value(event))}><option value="">Izberi jed z jedilnika</option>{data.menu.items.map(item => <option key={item.id} value={item.id}>{item.name.sl}</option>)}</select>
          <button type="button" className="button outline" disabled={!product} onClick={() => {
            const item = data.menu.items.find(entry => entry.id === product)
            addItem({ ...newDailyItem(), menuItemId: item.id, name: item.name, description: item.description,
              price: item.variants[0].cents ?? 0, portion: item.variants[0].name.sl, allergens: item.allergens, image: item.image })
            setProduct('')
          }}>Dodaj</button>
        </div>
        {!draft.items.length && <p className="empty staff-empty">Za izbrani dan še ni jedi.</p>}
        {draft.items.map((item, index) => <details className="editor-item" key={item.id} open={draft.items.length === 1 || undefined}>
          <summary><span>{item.name.sl || 'Nova jed'}</span><strong>{money(item.price)}</strong></summary>
          <div className="editor-item-body">
            <TextEdit label="Ime jedi" item={item.name} required onChange={name => patchItem(item.id, { name })}/>
            <TextEdit label="Opis" item={item.description} multiline onChange={description => patchItem(item.id, { description })}/>
            <div className="staff-fields">
              <Field label="Cena (€)"><input type="number" step=".01" min="0" required value={price(item.price)} onChange={event => patchItem(item.id, { price: euros(event) })}/></Field>
              <Field label="Porcija"><input value={item.portion} onChange={event => patchItem(item.id, { portion: value(event) })}/></Field>
              <Field label="Preostale porcije (prazno = brez omejitve)"><input type="number" min="0" value={item.stock ?? ''} onChange={event => patchItem(item.id, { stock: value(event) === '' ? null : Number(value(event)) })}/></Field>
            </div>
            <div className="staff-checks">
              <Bool label="Vidna" current={item.visible} onChange={visible => patchItem(item.id, { visible })}/>
              <Bool label="Na voljo" current={item.available} onChange={available => patchItem(item.id, { available })}/>
              <Bool label="Prednaročilo" current={item.preorder} onChange={preorder => patchItem(item.id, { preorder })}/>
            </div>
            <AllergenEdit items={data.menu.allergens} selection={item.allergens} onChange={allergens => patchItem(item.id, { allergens })}/>
            <UploadImage image={item.image} onChange={image => patchItem(item.id, { image })}/>
            <button type="button" className="button outline" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, n) => n !== index) })}><Trash2 size={16}/> Odstrani jed</button>
          </div>
        </details>)}
        <Field label="Čas načrtovane objave"><input type="datetime-local" value={schedule} onChange={event => setSchedule(value(event))}/></Field>
        <div className="staff-actions">
          <button className="button outline" value="draft">Shrani osnutek</button>
          <button className="button outline" value="scheduled">Načrtuj objavo</button>
          <button className="button primary" value="published">Objavi zdaj <Check size={17}/></button>
          <button type="button" className="button outline" onClick={() => save('archived')}>Arhiviraj</button>
        </div>
      </form>}
  </div>
}

function ItemEditor({ product, menu, mutate, close }) {
  const [item, setItem] = useState(product)
  const patch = fields => setItem(current => ({ ...current, ...fields }))
  const changeVariant = (key, fields) => patch({ variants: item.variants.map(entry => entry.id === key ? { ...entry, ...fields } : entry) })
  const changeModifier = (key, fields) => patch({ modifiers: item.modifiers.map(entry => entry.id === key ? { ...entry, ...fields } : entry) })
  const submit = async event => {
    event.preventDefault()
    if (await mutate('/control/item', 'PUT', item)) close()
  }
  return <form className="staff-panel edit-form" onSubmit={submit}>
    <div className="panel-title"><h2>{item.name.sl || 'Nova jed'}</h2><button className="icon-button" type="button" onClick={close} aria-label="Zapri"><X/></button></div>
    <TextEdit label="Ime" item={item.name} onChange={name => patch({ name })} required/>
    <TextEdit label="Sestavine in opis" item={item.description} onChange={description => patch({ description })} multiline/>
    <div className="staff-fields">
      <Field label="Kategorija"><select value={item.category} onChange={event => patch({ category: value(event) })}>{menu.categories.map(category => <option key={category.id} value={category.id}>{category.name.sl}</option>)}</select></Field>
      <Field label="Vrstni red"><input type="number" min="0" max="9999" value={item.order ?? 9999} onChange={event => patch({ order: Number(value(event)) })}/></Field>
    </div>
    <div className="staff-checks">{[['available','Na voljo'],['featured','Izpostavljena'],['pickup','Prevzem'],['delivery','Dostava'],['preorder','Prednaročilo']].map(([key, label]) =>
      <Bool key={key} label={label} current={item[key]} onChange={enabled => patch({ [key]: enabled })}/>)}</div>
    <AllergenEdit items={menu.allergens} selection={item.allergens} onChange={allergens => patch({ allergens })}/>
    <div className="editor-group"><div className="panel-title"><h3>Porcije in cene</h3><button className="button outline" type="button" onClick={() => patch({ variants: [...item.variants, { id: newId(), name: blankText(), cents: 0 }] })}><Plus size={17}/> Porcija</button></div>
      {item.variants.map(variant => <div className="editor-inline" key={variant.id}>
        <Field label="Porcija (SL)"><input value={variant.name.sl} onChange={event => changeVariant(variant.id, { name: { ...variant.name, sl: value(event) } })}/></Field>
        <Field label="Porcija (EN)"><input value={variant.name.en} onChange={event => changeVariant(variant.id, { name: { ...variant.name, en: value(event) } })}/></Field>
        <Field label="Cena (€)"><input type="number" step=".01" min="0" value={price(variant.cents)} onChange={event => changeVariant(variant.id, { cents: euros(event) })}/></Field>
        <button type="button" className="icon-button" disabled={item.variants.length < 2} aria-label="Odstrani porcijo" onClick={() => patch({ variants: item.variants.filter(entry => entry.id !== variant.id) })}><Trash2 size={17}/></button>
      </div>)}
    </div>
    <div className="editor-group"><div className="panel-title"><h3>Dodatki</h3><button className="button outline" type="button" onClick={() => patch({ modifiers: [...item.modifiers, { id: newId(), name: blankText(), cents: 0 }] })}><Plus size={17}/> Dodatek</button></div>
      {item.modifiers.map(modifier => <div className="editor-inline" key={modifier.id}>
        <Field label="Dodatek (SL)"><input required value={modifier.name.sl} onChange={event => changeModifier(modifier.id, { name: { ...modifier.name, sl: value(event) } })}/></Field>
        <Field label="Dodatek (EN)"><input value={modifier.name.en} onChange={event => changeModifier(modifier.id, { name: { ...modifier.name, en: value(event) } })}/></Field>
        <Field label="Cena (€)"><input type="number" step=".01" min="0" required value={price(modifier.cents)} onChange={event => changeModifier(modifier.id, { cents: euros(event) })}/></Field>
        <button type="button" className="icon-button" aria-label="Odstrani dodatek" onClick={() => patch({ modifiers: item.modifiers.filter(entry => entry.id !== modifier.id) })}><Trash2 size={17}/></button>
      </div>)}
    </div>
    <UploadImage image={item.image} onChange={image => patch({ image })}/>
    <button className="button primary">Shrani jed <Check size={17}/></button>
  </form>
}

export function CatalogEditor({ data, mutate }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [item, setItem] = useState(null)
  const [categoryDraft, setCategoryDraft] = useState(null)
  const products = data.menu.items.filter(entry => (!category || category === entry.category) &&
    (!query || [entry.name.sl, entry.name.en].join(' ').toLowerCase().includes(query.toLowerCase())))
  return <>
    <div className="staff-toolbar">
      <label className="search-field"><Search size={18}/><input aria-label="Poišči jed" placeholder="Poišči jed" value={query} onChange={event => setQuery(value(event))}/></label>
      <select aria-label="Kategorija" value={category} onChange={event => setCategory(value(event))}><option value="">Vse kategorije</option>{data.menu.categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name.sl}</option>)}</select>
      <button className="button outline" onClick={() => setCategoryDraft({ id: newId(), name: blankText(), order: 999 })}>Nova kategorija</button>
      {category && <button className="button outline" onClick={() => setCategoryDraft(data.menu.categories.find(entry => entry.id === category))}>Uredi kategorijo</button>}
      <button className="button primary staff-add" onClick={() => setItem({
        id: newId(), category: category || data.menu.categories[0].id, name: blankText(), description: blankText(),
        variants: [{ id: 'regular', name: blankText(), cents: 0 }], modifiers: [], allergens: [], image: '',
        available: true, featured: false, pickup: true, delivery: false, preorder: false
      })}><Plus size={17}/> Nova jed</button>
    </div>
    {categoryDraft && <form className="staff-panel edit-form" onSubmit={async event => {
      event.preventDefault()
      if (await mutate('/control/category', 'PUT', categoryDraft)) setCategoryDraft(null)
    }}><div className="panel-title"><h2>Kategorija</h2><button type="button" className="icon-button" aria-label="Zapri" onClick={() => setCategoryDraft(null)}><X/></button></div>
      <TextEdit label="Ime kategorije" item={categoryDraft.name} required onChange={name => setCategoryDraft({ ...categoryDraft, name })}/>
      <Field label="Vrstni red"><input type="number" min="0" max="9999" value={categoryDraft.order ?? 999} onChange={event => setCategoryDraft({ ...categoryDraft, order: Number(value(event)) })}/></Field>
      <button className="button primary">Shrani kategorijo</button></form>}
    {item && <ItemEditor key={item.id} product={item} menu={data.menu} mutate={mutate} close={() => setItem(null)}/>}
    <section className="staff-panel records-panel"><div className="record-list-heading mono"><span>JED</span><span>STANJE</span><span>CENA</span><span/></div>
      {products.length ? products.map(entry => <button className="record-summary catalog-row" key={entry.id} onClick={() => setItem(entry)}>
        <span><strong>{entry.name.sl}</strong><small>{data.menu.categories.find(x => x.id === entry.category)?.name.sl}</small></span><Status value={entry.available ? 'available' : 'unavailable'}/><strong>{money(entry.variants[0]?.cents)}</strong><ArrowRight size={17}/>
      </button>) : <p className="empty staff-empty">Ni najdenih jedi.</p>}
    </section>
  </>
}

export function MediaEditor({ data, mutate }) {
  const [key, setKey] = useState('')
  const item = data.menu.items.find(entry => entry.id === key)
  return <section className="staff-panel edit-form"><div className="panel-title"><h2>Fotografije jedi</h2><ImagePlus size={21}/></div>
    <Field label="Jed"><select value={key} onChange={event => setKey(value(event))}><option value="">Izberi jed</option>{data.menu.items.map(entry => <option value={entry.id} key={entry.id}>{entry.name.sl}</option>)}</select></Field>
    {item && <UploadImage key={key} image={item.image} onChange={image => mutate('/control/item', 'PUT', { ...item, image })}/>}
    <div className="media-grid">{data.menu.items.filter(entry => entry.image).map(entry => <button key={entry.id} onClick={() => setKey(entry.id)}><img src={entry.image} alt=""/><span>{entry.name.sl}</span></button>)}</div>
  </section>
}

const active = ['pending','confirmed','arrived','dining','payment']
const appearance = { pending: 'reserved', confirmed: 'awaiting', arrived: 'occupied', dining: 'dining', payment: 'payment' }
const clamp = point => Math.max(5, Math.min(95, point))

export function FloorPlan({ data, mutate, owner }) {
  const [tableId, setTableId] = useState('')
  const [edit, setEdit] = useState(null)
  const [zone, setZone] = useState('')
  const [time, setTime] = useState('')
  const [dragging, setDragging] = useState(false)
  const selected = data.tables.find(table => table.id === tableId)
  const zones = [...new Set(data.tables.map(table => table.zone))]
  const records = data.reservations.filter(record => active.includes(record.status))
  const minute = input => Number(input.slice(0, 2)) * 60 + Number(input.slice(3, 5))
  const recordFor = table => records.find(record => record.tableIds.includes(table.id) &&
    (time ? minute(record.time) <= minute(time) && minute(time) < minute(record.time) + record.duration + record.buffer :
      ['arrived','dining','payment'].includes(record.status))) ||
    (!time ? records.find(record => record.tableIds.includes(table.id) && ['pending','confirmed'].includes(record.status)) : null)
  return <>
    <div className="staff-toolbar">
      <select aria-label="Območje" value={zone} onChange={event => setZone(value(event))}><option value="">Vsa območja</option>{zones.map(name => <option key={name}>{name}</option>)}</select>
      <Field label="Stanje ob uri"><input type="time" value={time} onChange={event => setTime(value(event))}/></Field>
      {owner && <button className="button primary staff-add" onClick={() => setEdit({ id: newId(), label: '', zone: zone || '', seats: 4, x: 50, y: 50, shape: 'square', status: 'available' })}><Plus size={17}/> Nova miza</button>}
    </div>
    {data.demo && <p className="demo-notice">Izmišljeni tloris za predstavitev.</p>}
    <div className="floor-grid">
      <section className="staff-panel floor-panel"><div className="panel-title"><h2>Tloris</h2><span className="mono fine">{data.tables.length} MIZ</span></div>
        <div className={'floor-canvas' + (dragging ? ' is-dragging' : '')} onDragOver={event => { if (owner && dragging) event.preventDefault() }} onDrop={event => {
          if (!owner || !dragging) return
          event.preventDefault()
          const table = data.tables.find(entry => entry.id === event.dataTransfer.getData('text/plain'))
          const rect = event.currentTarget.getBoundingClientRect()
          setDragging(false)
          if (table) mutate('/control/table', 'PUT', { ...table, x: clamp(Math.round((event.clientX - rect.left) / rect.width * 100)), y: clamp(Math.round((event.clientY - rect.top) / rect.height * 100)) })
        }}>
          {data.tables.filter(table => !zone || table.zone === zone).map(table => {
            const record = recordFor(table)
            const status = record ? appearance[record.status] : table.status
            return <button key={table.id} className={'floor-table table-' + table.shape + ' table-' + status} aria-pressed={selected?.id === table.id}
              style={{ '--x': table.x + '%', '--y': table.y + '%' }} onClick={() => setTableId(table.id)}
              draggable={owner} onDragStart={event => { event.dataTransfer.setData('text/plain', table.id); setDragging(true) }} onDragEnd={() => setDragging(false)}>
              <strong>{table.label}</strong><span>{table.seats} mest</span><small>{statusText(status)}</small>
            </button>
          })}
          {!data.tables.length && <p className="empty">Tloris še nima miz.</p>}
        </div>
      </section>
      <section className="staff-panel edit-form">
        <div className="panel-title"><h2>{selected ? 'Miza ' + selected.label : 'Izberi mizo'}</h2></div>
        {selected ? <><div className="fine">{selected.zone} · {selected.seats} mest</div>
          <Status value={recordFor(selected) ? appearance[recordFor(selected).status] : selected.status}/>
          {recordFor(selected) && <p>{recordFor(selected).time} · {recordFor(selected).name} · {recordFor(selected).party} gostov</p>}
          <div className="staff-actions">{['available', 'cleaning', 'unavailable'].filter(status => status !== selected.status).map(status =>
            <button className="button outline" key={status} onClick={() => mutate('/desk/tables/' + selected.id, 'PATCH', { status })}>{statusText(status)}</button>)}</div>
          {owner && <button className="button primary" onClick={() => setEdit({ ...selected })}>Uredi mizo</button>}
        </> : <p className="fine">Izberi mizo na tlorisu ali v seznamu.</p>}
        <div className="table-index">{data.tables.map(table => <button key={table.id} className="button outline" aria-pressed={table.id === tableId} onClick={() => setTableId(table.id)}>{table.label}</button>)}</div>
      </section>
    </div>
    {edit && owner && <form className="staff-panel edit-form" onSubmit={async event => {
      event.preventDefault()
      if (await mutate('/control/table', 'PUT', edit)) { setTableId(edit.id); setEdit(null) }
    }}>
      <div className="panel-title"><h2>{edit.label || 'Nova miza'}</h2><button className="icon-button" aria-label="Zapri" type="button" onClick={() => setEdit(null)}><X/></button></div>
      <div className="staff-fields">
        <Field label="Oznaka"><input required value={edit.label} onChange={event => setEdit({ ...edit, label: value(event) })}/></Field>
        <Field label="Območje"><input required value={edit.zone} onChange={event => setEdit({ ...edit, zone: value(event) })}/></Field>
        <Field label="Sedeži"><input type="number" min="1" max="100" required value={edit.seats} onChange={event => setEdit({ ...edit, seats: Number(value(event)) })}/></Field>
        <Field label="Oblika"><select value={edit.shape} onChange={event => setEdit({ ...edit, shape: value(event) })}><option value="square">Kvadratna</option><option value="round">Okrogla</option></select></Field>
        <Field label="Položaj X"><input type="range" min="5" max="95" value={edit.x} onChange={event => setEdit({ ...edit, x: Number(value(event)) })}/></Field>
        <Field label="Položaj Y"><input type="range" min="5" max="95" value={edit.y} onChange={event => setEdit({ ...edit, y: Number(value(event)) })}/></Field>
      </div>
      <div className="staff-actions"><button className="button primary">Shrani mizo</button>
      {data.tables.some(table => table.id === edit.id) && <button type="button" className="button outline" onClick={async () => {
        if (await mutate('/control/table/' + edit.id, 'DELETE')) { setTableId(''); setEdit(null) }
      }}><Trash2 size={16}/> Odstrani mizo</button>}</div>
    </form>}
  </>
}

const weekday = ['Nedelja','Ponedeljek','Torek','Sreda','Četrtek','Petek','Sobota']
const periodsText = periods => periods.map(period => period.join('–')).join(', ')
function parsePeriods(input) {
  return input.trim() ? input.split(',').map(period => period.trim().split(/[-–]/).map(time => time.trim())) : []
}

export function SettingsEditor({ data, mutate, delivery }) {
  const [settings, setSettings] = useState(data.settings)
  const [hours, setHours] = useState(() => settings.hours.map(periodsText))
  const [special, setSpecial] = useState(() => Object.entries(settings.specialHours).map(([date, periods]) => ({ date, periods: periodsText(periods) })))
  const [blackouts, setBlackouts] = useState(settings.blackouts.join(', '))
  const patch = fields => setSettings(current => ({ ...current, ...fields }))
  const submit = event => {
    event.preventDefault()
    mutate('/control/settings', 'PUT', {
      ...settings, hours: hours.map(parsePeriods),
      specialHours: Object.fromEntries(special.map(entry => [entry.date, parsePeriods(entry.periods)])),
      blackouts: blackouts.split(',').map(entry => entry.trim()).filter(Boolean)
    })
  }
  return <form className="staff-panel edit-form" onSubmit={submit}>
    <div className="panel-title"><h2>{delivery ? 'Območja in naročila' : 'Nastavitve storitve'}</h2></div>
    {delivery ? <>
      <div className="staff-checks"><Bool label="Začasno ustavi dostavo" current={settings.deliveryPaused} onChange={deliveryPaused => patch({ deliveryPaused })}/></div>
      <div className="staff-fields">{[['preparation','Čas priprave (min)',5,720],['orderLimit','Največ naročil na termin',1,1000]].map(([key, label, min, max]) =>
        <Field label={label} key={key}><input type="number" min={min} max={max} value={settings[key]} required onChange={event => patch({ [key]: Number(value(event)) })}/></Field>)}</div>
      <div className="panel-title"><h3>Poštne številke</h3><button type="button" className="button outline" onClick={() => patch({ deliveryZones: [...settings.deliveryZones, { postcode: '', minimum: 0, fee: 0 }] })}><Plus size={17}/> Območje</button></div>
      {settings.deliveryZones.map((entry, index) => {
        const change = fields => patch({ deliveryZones: settings.deliveryZones.map((item, i) => i === index ? { ...item, ...fields } : item) })
        return <div className="editor-inline" key={index}>
          <Field label="Poštna številka"><input required value={entry.postcode} onChange={event => change({ postcode: value(event) })}/></Field>
          <Field label="Minimalno naročilo (€)"><input type="number" step=".01" min="0" required value={price(entry.minimum)} onChange={event => change({ minimum: euros(event) })}/></Field>
          <Field label="Dostava (€)"><input type="number" step=".01" min="0" required value={price(entry.fee)} onChange={event => change({ fee: euros(event) })}/></Field>
          <button type="button" aria-label="Odstrani območje" className="icon-button" onClick={() => patch({ deliveryZones: settings.deliveryZones.filter((_, i) => i !== index) })}><Trash2 size={17}/></button>
        </div>
      })}
    </> : <>
      <div className="staff-checks">{[['bookings','Spletne rezervacije'],['ordering','Spletna naročila'],['catering','Catering obrazec'],['autoConfirm','Samodejno potrdi rezervacije']].map(([key, label]) =>
        <Bool key={key} label={label + (!data.demo && data.release?.[key] === false ? ' (izklopljeno v konfiguraciji)' : '')} current={settings[key]} onChange={enabled => patch({ [key]: enabled })}/>)}</div>
      <div className="staff-fields">
        {[
          ['capacity','Skupna kapaciteta',1,1000],['maxParty','Največ gostov na rezervacijo',1,100],
          ['duration','Trajanje rezervacije (min)',15,360],['buffer','Čas med rezervacijami (min)',0,180],
          ['advanceDays','Rezervacije vnaprej (dni)',1,365],['lead','Najkrajši rok prijave (min)',0,720],
          ['walkInSeats','Sedeži za nenapovedane goste',0,1000],['cancellationNotice','Rok za preklic (min)',0,1440]
        ].map(([key,label,min,max]) => <Field label={label} key={key}><input type="number" min={min} max={max} required value={settings[key]} onChange={event => patch({ [key]: Number(value(event)) })}/></Field>)}
      </div>
      <h3>Redne ure</h3><p className="fine">Primer 10:00–14:00, 17:00–22:00. Prazen dan je zaprt.</p>
      <div className="staff-fields">{[1,2,3,4,5,6,0].map(day => <Field label={weekday[day]} key={day}><input value={hours[day]} onChange={event => setHours(hours.map((entry, index) => index === day ? value(event) : entry))}/></Field>)}</div>
      <div className="panel-title"><h3>Posebne ure</h3><button type="button" className="button outline" onClick={() => setSpecial([...special, { date: data.date, periods: '' }])}><Plus size={17}/> Datum</button></div>
      {special.map((entry, index) => <div className="editor-inline" key={index}>
        <Field label="Datum"><input type="date" required value={entry.date} onChange={event => setSpecial(special.map((item, i) => i === index ? { ...item, date: value(event) } : item))}/></Field>
        <Field label="Ure"><input value={entry.periods} onChange={event => setSpecial(special.map((item, i) => i === index ? { ...item, periods: value(event) } : item))}/></Field>
        <button className="icon-button" type="button" aria-label="Odstrani datum" onClick={() => setSpecial(special.filter((_, i) => i !== index))}><Trash2 size={17}/></button>
      </div>)}
      <Field label="Dnevi brez rezervacij (LLLL-MM-DD, ločeno z vejico)"><input value={blackouts} onChange={event => setBlackouts(value(event))}/></Field>
    </>}
    <button className="button primary">Shrani nastavitve <Check size={17}/></button>
  </form>
}

export function StaffEditor({ data, mutate }) {
  const [user, setUser] = useState(null)
  return <section className="staff-panel edit-form">
    <div className="panel-title"><h2>Uporabniški računi</h2><button className="button outline" onClick={() => setUser({ username: '', name: '', role: 'floor', password: '', enabled: true })}><Plus size={17}/> Nov račun</button></div>
    {user && <form className="user-editor" onSubmit={async event => {
      event.preventDefault()
      if (await mutate('/control/staff', 'PUT', user)) setUser(null)
    }}><div className="staff-fields">
      <Field label="Uporabniško ime"><input required value={user.username} readOnly={data.staff.some(entry => entry.username === user.username) && user.existing} onChange={event => setUser({ ...user, username: value(event) })}/></Field>
      <Field label="Prikazno ime"><input required value={user.name} onChange={event => setUser({ ...user, name: value(event) })}/></Field>
      <Field label="Vloga"><select value={user.role} onChange={event => setUser({ ...user, role: value(event) })}><option value="floor">Strežba</option><option value="kitchen">Kuhinja</option><option value="owner">Vodja</option></select></Field>
      <Field label="Novo geslo (vsaj 12 znakov)"><input type="password" autoComplete="new-password" minLength={12} value={user.password} onChange={event => setUser({ ...user, password: value(event) })}/></Field>
    </div><Bool label="Aktiven račun" current={user.enabled} onChange={enabled => setUser({ ...user, enabled })}/>
    <div className="staff-actions"><button className="button primary">Shrani račun</button><button type="button" className="button outline" onClick={() => setUser(null)}>Zapri</button></div></form>}
    <div className="summary-list">{data.staff.map(entry => <button key={entry.username} onClick={() => setUser({ ...entry, existing: true, password: '' })}><span>{entry.name} · {entry.username}</span><Status value={entry.enabled ? 'available' : 'unavailable'}/></button>)}</div>
  </section>
}
