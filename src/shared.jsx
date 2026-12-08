import { cloneElement, useId, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, CircleAlert } from 'lucide-react'

export const nameFor = (value, language = 'sl') => typeof value === 'string' ? value : value?.[language] || value?.sl || ''
export const money = (cents, language = 'sl') => cents == null ? '—' :
  new Intl.NumberFormat(language === 'sl' ? 'sl-SI' : 'en-IE', { style: 'currency', currency: 'EUR' }).format(cents / 100)
export const localDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' }).format(new Date())
export const addDays = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10)
export const phone = '080 19 44'
export const tel = 'tel:0801944'
export const maps = 'https://www.google.com/maps/search/?api=1&query=Cityburger%2C%20Ankaranska%20cesta%207%2C%20Koper'
export const instagram = 'https://www.instagram.com/cityburger.koper/'
export const blankText = () => ({ sl: '', en: '' })
export const eventTypes = {
  wedding: ['Poroka', 'Wedding'], business: ['Poslovni dogodek', 'Business event'],
  picnic: ['Piknik', 'Picnic'], party: ['Zabava', 'Party'], other: ['Drugo', 'Other']
}
export const statusLabels = {
  pending: ['V pregledu', 'Pending review'], confirmed: ['Potrjeno', 'Confirmed'], arrived: ['Prihod', 'Arrived'],
  dining: ['Pri mizi', 'Dining'], payment: ['Plačilo', 'Awaiting payment'], accepted: ['Sprejeto', 'Accepted'],
  queued: ['V čakalni vrsti', 'Queued'], preparing: ['V pripravi', 'Preparing'], ready: ['Pripravljeno', 'Ready'],
  dispatched: ['Na poti', 'Dispatched'], served: ['Postreženo', 'Served'], completed: ['Zaključeno', 'Completed'],
  rejected: ['Zavrnjeno', 'Rejected'], cancelled: ['Preklicano', 'Cancelled'], available: ['Prosta', 'Available'],
  reserved: ['Rezervirana', 'Reserved'], awaiting: ['Pričakuje prihod', 'Awaiting arrival'],
  occupied: ['Zasedena', 'Occupied'], cleaning: ['Čiščenje', 'Cleaning'], unavailable: ['Nedostopna', 'Unavailable'],
  new: ['Novo', 'New'], replied: ['Odgovorjeno', 'Replied'], closed: ['Zaprto', 'Closed'],
  draft: ['Osnutek', 'Draft'], scheduled: ['Načrtovano', 'Scheduled'], published: ['Objavljeno', 'Published'],
  archived: ['Arhiv', 'Archived'], unpaid: ['Neplačano', 'Unpaid'], paid: ['Plačano', 'Paid'], refunded: ['Povrnjeno', 'Refunded']
}

export function statusText(value, en = false) {
  return statusLabels[value]?.[Number(en)] ?? value
}

export function Status({ value }) {
  return <span className={'status status-' + value}>{statusText(value)}</span>
}

export async function api(path, options = {}) {
  const { body, ...init } = options
  const headers = { ...options.headers }
  const raw = typeof Blob !== 'undefined' && body instanceof Blob
  if (body !== undefined) headers['Content-Type'] = raw ? body.type : 'application/json'
  const response = await fetch('/api' + path, { ...init, headers, body: body === undefined || raw ? body : JSON.stringify(body) })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'Storitev trenutno ni dosegljiva. Poskusite znova.'), { status: response.status })
  return data
}

export function useAction() {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const perform = async (action, success = '') => {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const result = await action()
      setMessage(success)
      return result
    } catch (issue) {
      setError(issue.message)
      return null
    } finally {
      setBusy(false)
    }
  }
  return { message, error, busy, perform }
}

export function Feedback({ error, message }) {
  return error ? <p role="alert" className="feedback error"><CircleAlert size={18}/>{error}</p> :
    message ? <p role="status" className="feedback">{message}</p> : null
}

export function ButtonLink({ children, href, tone = 'primary', diagonal = true, ...props }) {
  return <a className={'button ' + tone} href={href} {...props}>{children}{diagonal ? <ArrowUpRight size={19}/> : <ArrowDownRight size={19}/>}</a>
}

export function Field({ label, children }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>
}

export function loadLocal(key, fallback) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

export function saveLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Optional local persistence. */ }
}
