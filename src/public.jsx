import { useEffect, useRef, useState } from 'react'
import { FoodStudio, FoodStudioLink } from './food/FoodStudio.jsx'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, Clock3, MapPin, Menu,
  Minus, Phone, Plus, Search, ShoppingBag, X
} from 'lucide-react'
import {
  addDays, api, ButtonLink, eventTypes, Feedback, Field, instagram, loadLocal, localDate,
  maps, money, nameFor, phone, saveLocal, statusText, tel, useAction
} from './shared.jsx'

const emptyData = { categories: [], items: [], allergens: {}, daily: [], today: localDate() }
const paths = {
  menu: ['/jedilni-list', '/menu'], reservation: ['/rezervacije', '/reservation'],
  catering: ['/catering', '/en/catering'], checkout: ['/narocilo', '/checkout']
}
const initialLanguage = path => path.startsWith('/en') || ['/menu', '/reservation', '/checkout'].includes(path) ? 'en' : loadLocal('cb-language', 'sl')
const fold = value => String(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const cartLine = (item, variant, modifiers) => ({
  key: [item.id, variant.id, ...modifiers.map(x => x.id).sort()].join(':'),
  id: item.id, variant: variant.id, name: item.name, portion: variant.name,
  quantity: 1, cents: variant.cents + modifiers.reduce((sum, option) => sum + option.cents, 0), modifiers
})
const choicesFrom = lines => lines.map(line => ({
  id: line.id, variant: line.variant, quantity: line.quantity,
  quotedCents: line.cents, modifiers: line.modifiers.map(option => option.id)
}))

function Mark({ footer = false }) {
  return <a href="/" className={'wordmark' + (footer ? ' wordmark-footer' : '')} aria-label="Cityburger"><span>CITY<span>BURGER</span><sup>®</sup></span></a>
}

function Header({ language, setLanguage, cart, openCart }) {
  const [open, setOpen] = useState(false)
  const en = language === 'en'
  const t = (sl, english) => en ? english : sl
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') setOpen(false) }
    if (open) document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  return <header className="site-header">
    <div className="header-inner">
      <Mark/>
      <nav id="public-nav" aria-label={t('Glavna navigacija', 'Main navigation')} className={open ? 'main-nav is-open' : 'main-nav'}>
        <a href={paths.menu[Number(en)]}>{t('Jedilni list', 'Menu')}</a>
        <a href="/#malice" onClick={() => setOpen(false)}>{t('Malice', 'Lunch')}</a>
        <a href={paths.reservation[Number(en)]}>{t('Rezervacije', 'Reservations')}</a>
        <a href={paths.catering[Number(en)]}>Catering</a>
      </nav>
      <div className="header-actions">
        <button className="language-control" type="button" onClick={() => setLanguage(en ? 'sl' : 'en')} aria-label={t('Switch to English', 'Preklopi na slovenščino')}>{t('EN', 'SL')}</button>
        <button type="button" className="icon-button bag-button" onClick={openCart} aria-label={t('Odpri seznam naročila', 'Open order list')}>
          <ShoppingBag size={21}/>{cart.length > 0 && <span>{cart.reduce((sum, line) => sum + line.quantity, 0)}</span>}
        </button>
        <a className="header-call" href={tel}>{t('Naroči', 'Order')} <ArrowUpRight size={16}/></a>
        <button type="button" className="icon-button nav-toggle" onClick={() => setOpen(!open)} aria-controls="public-nav" aria-expanded={open} aria-label={open ? t('Zapri meni', 'Close menu') : t('Odpri meni', 'Open menu')}>{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
  </header>
}

function Hero({ en }) {
  const hero = useRef(null)
  useEffect(() => {
    const target = hero.current
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    if (!target || motion.matches) return
    let frame = 0
    const update = () => {
      frame = 0
      if (motion.matches) return
      const { top, height } = target.getBoundingClientRect()
      if (top > innerHeight || top + height <= 0) return
      const compact = innerWidth <= 650
      target.style.setProperty('--food-offset', Math.max(-38, Math.min(compact ? 14 : 42, -top * (compact ? .035 : .09))) + 'px')
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    addEventListener('scroll', onScroll, { passive: true })
    return () => { removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])

  return <section className="hero" ref={hero} aria-labelledby="hero-title">
    <div className="hero-inner frame">
      <div className="hero-overline mono"><span><span className="red-dot"/> KOPER, SLOVENIJA</span><span>{en ? 'EST. 1988' : 'OD LETA 1988'}</span></div>
      <h1 className="hero-title display" id="hero-title">CITYBURGER<sup>®</sup></h1>
      <div className="hero-stage">
        <div className="hero-copy">
          <div className="hero-campaign display">{en ? <>HUNGER<br/> DOESN’T WAIT.</> : <>LAKOTA<br/> NE ČAKA.</>}</div>
          <p>{en ? 'Burgers, pizza and lunch in Koper.' : 'Burgerji, pice in malice v Kopru.'}</p>
          <div className="hero-buttons">
            <ButtonLink href={paths.menu[Number(en)]}>{en ? 'Explore the menu' : 'Poglej jedilni list'}</ButtonLink>
            <a className="hero-reserve" href={paths.reservation[Number(en)]}>{en ? 'Book a table' : 'Rezerviraj mizo'} <ArrowUpRight size={15}/></a>
          </div>
          <FoodStudioLink en={en}/>
        </div>
        <div className="hero-food">
          <div className="hero-disc"/>
          <img className="hero-burger" src="/media/burger.webp" srcSet="/media/burger-small.webp 580w, /media/burger.webp 1050w" sizes="(max-width: 650px) 85vw, 52vw" alt={en ? 'Editorial photograph of a double burger' : 'Kampanjska fotografija dvojnega burgerja'} fetchPriority="high"/>
          <span className="hero-side mono">45°32′ N<br/>13°43′ E</span>
        </div>
      </div>
      <div className="hero-baseline mono"><span>{en ? 'ANKARANSKA CESTA 7, KOPER' : 'ANKARANSKA CESTA 7, KOPER'}</span><a href="#ponudba" aria-label={en ? 'Scroll to the menu' : 'Pomakni se do ponudbe'}><ArrowDown size={17}/></a><span>{en ? 'DAILY 10:00–22:00' : 'VSAK DAN 10.00–22.00'}</span></div>
    </div>
  </section>
}

function Daily({ data, en, standalone = false }) {
  return <section id="malice" className={standalone ? 'lunch lunch-standalone' : 'lunch'}>
    <div className="frame lunch-inner">
      <div>
        <p className="mono label"><span className="red-dot"/> {en ? 'DAILY MENU' : 'DNEVNA PONUDBA'}</p>
        <h2 className="display">{en ? <>WHAT’S FOR<br/>LUNCH?</> : <>KAJ JE<br/>ZA MALICO?</>}</h2>
      </div>
      <div className="lunch-content">
        <p className="mono label">{new Intl.DateTimeFormat(en ? 'en-GB' : 'sl-SI', { dateStyle: 'full', timeZone: 'Europe/Ljubljana' }).format(new Date(data.today + 'T12:00Z'))}</p>
        {data.daily.length ? <div className="daily-public-list">{data.daily.map(item => <article key={item.id}>
          {item.image && <img src={item.image} alt="" loading="lazy"/>}
          <div><h3>{nameFor(item.name, en ? 'en' : 'sl')}</h3>{nameFor(item.description, en ? 'en' : 'sl') && <p>{nameFor(item.description, en ? 'en' : 'sl')}</p>}
            {item.portion && <small>{item.portion}</small>}
            {item.allergens.length > 0 && <small>{en ? 'Allergens' : 'Alergeni'} · {item.allergens.map(code => nameFor(data.allergens[code], en ? 'en' : 'sl') || code).join(', ')}</small>}
          </div>
          <strong>{item.available && item.stock !== 0 ? money(item.price, en ? 'en' : 'sl') : en ? 'Sold out' : 'Razprodano'}</strong>
        </article>)}</div> : <p>{en ? 'Call us for today’s lunch selection.' : 'Za današnjo ponudbo malic in kosil nas pokliči.'}</p>}
        <ButtonLink href={data.bookings ? paths.reservation[Number(en)] : tel} tone="outline">{data.bookings ? (en ? 'Book a table' : 'Rezerviraj mizo') : phone}</ButtonLink>
      </div>
    </div>
  </section>
}

function Homepage({ data, en }) {
  const content = useRef(null)
  useEffect(() => {
    const targets = content.current?.querySelectorAll('[data-editorial-motion]')
    if (!targets || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const reveal = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('motion-arrived')
        reveal.unobserve(entry.target)
      }
    }, { threshold: .12 })
    targets.forEach(target => reveal.observe(target))
    return () => reveal.disconnect()
  }, [])
  return <div ref={content}>
    <Hero en={en}/>
    <div className="service-band"><div className="frame"><span><MapPin size={16}/> Ankaranska cesta 7, Koper</span><span><Clock3 size={16}/> {en ? 'Open daily 10:00–22:00' : 'Vsak dan 10.00–22.00'}</span><a href={tel}><Phone size={15}/> {en ? 'Free delivery' : 'Brezplačna dostava'} · {phone}</a></div></div>
    <FoodStudio en={en}/>
    <section className="signature" id="ponudba">
      <div className="frame signature-inner">
        <div className="section-lead" data-editorial-motion><div><p className="mono label"><span className="red-dot"/> {en ? 'THE CITYBURGER MENU' : 'JEDILNI LIST'}</p><h2 className="display">{en ? <>KOPER<br/>CLASSICS.</> : <>KOPRSKE<br/>KLASIKE.</>}</h2></div>
          <ButtonLink href={paths.menu[Number(en)]} tone="light">{en ? 'See the full menu' : 'Celoten jedilni list'}</ButtonLink></div>
        <div className="signature-grid">
          <a className="signature-card signature-burger" data-editorial-motion href={paths.menu[Number(en)] + '?category=burgerji'}>
            <div className="signature-image"><img src="/media/burger.webp" alt="" loading="lazy"/></div>
            <span className="display">{en ? 'BURGERS' : 'BURGERJI'}</span><ArrowUpRight/>
          </a>
          <a className="signature-card signature-pizza" data-editorial-motion href={paths.menu[Number(en)] + '?category=pizze'}>
            <div className="signature-image"><img src="/media/pizza.webp" alt="" loading="lazy"/></div>
            <span className="display">{en ? 'PIZZA' : 'PICE'}</span><ArrowUpRight/>
          </a>
        </div>
        <div className="category-links">{data.categories.filter(category => !['burgerji','pizze'].includes(category.id)).map(category => <a key={category.id} href={paths.menu[Number(en)] + '?category=' + category.id}>{nameFor(category.name, en ? 'en' : 'sl')}<ArrowUpRight size={16}/></a>)}</div>
      </div>
    </section>
    <Daily data={data} en={en}/>
    <section className="visit-strip"><div className="frame">
      <article><p className="mono label">{en ? 'AT OUR PLACE' : 'PRI NAS'}</p><h2 className="display">{en ? 'TAKE A SEAT.' : 'USEDI SE.'}</h2><p>{en ? 'Reserve a table on Ankaranska cesta.' : 'Rezerviraj mizo na Ankaranski cesti.'}</p><ButtonLink href={paths.reservation[Number(en)]} tone="light">{en ? 'Book a table' : 'Rezerviraj mizo'}</ButtonLink></article>
      <article><p className="mono label">{en ? 'AT YOUR PLACE' : 'PRI TEBI'}</p><h2 className="display">{en ? 'WE DELIVER.' : 'MI PRIPELJEMO.'}</h2><p>{en ? 'Free delivery in Koper and nearby. Pay by cash or card.' : 'Brezplačna dostava po Kopru in okolici. Plačilo z gotovino ali kartico.'}</p><ButtonLink href={tel} tone="light">{phone}</ButtonLink></article>
    </div></section>
    <section className="catering-feature"><div className="frame catering-feature-inner">
      <img data-editorial-motion src="/media/catering.webp" alt={en ? 'An outdoor table set for a catered meal' : 'Pogrnjena miza na prostem'} loading="lazy"/>
      <div><p className="mono label"><span className="red-dot"/> CATERING</p><h2 className="display">{en ? <>MAKE IT<br/>AN OCCASION.</> : <>KO SE<br/>ZBEREMO.</>}</h2><p>{en ? 'Weddings, business events, picnics and parties.' : 'Poroke, poslovni dogodki, pikniki in zabave.'}</p><ButtonLink href={paths.catering[Number(en)]}>{en ? 'Explore catering' : 'Poglej catering'}</ButtonLink></div>
    </div></section>
    <section className="heritage"><div className="frame heritage-inner"><p className="mono label">{en ? 'KOPER, SLOVENIA' : 'KOPER, SLOVENIJA'}</p><h2 className="display">1988<span>.</span></h2><p>{en ? 'Cityburger has been part of Koper since 1988.' : 'Cityburger je del Kopra od leta 1988.'}</p></div></section>
  </div>
}

function Footer({ en, demo, preview }) {
  return <footer className="site-footer" id="kontakt"><div className="frame">
    <div className="footer-top"><Mark footer/><ButtonLink href={maps} tone="light" target="_blank" rel="noreferrer">{en ? 'Get directions' : 'Navodila za pot'}</ButtonLink></div>
    <div className="footer-details">
      <div><p className="mono label">{en ? 'FIND US' : 'NAJDEŠ NAS'}</p><p>Ankaranska cesta 7<br/>6000 Koper</p></div>
      <div><p className="mono label">{en ? 'OPENING HOURS' : 'ODPIRALNI ČAS'}</p><p>{en ? 'Daily, 10:00–22:00' : 'Vsak dan, 10.00–22.00'}</p></div>
      <div><p className="mono label">{en ? 'CALL US' : 'POKLIČI NAS'}</p><a href={tel}>{phone}</a></div>
      <div><p className="mono label">{en ? 'FOLLOW US' : 'SLEDI NAM'}</p><a href={instagram} target="_blank" rel="noreferrer">Instagram <ArrowUpRight size={15}/></a></div>
    </div>
    <div className="footer-bottom mono"><small>© CITYBURGER • KOPER</small>{demo && <small>{en ? 'DEMO • Use fictional contact information' : 'DEMO • Uporabi izmišljene kontaktne podatke'}</small>}{preview && <small>{en ? 'Website concept' : 'Predstavitvena različica'}</small>}<a href="/admin">Control <ArrowUpRight size={14}/></a></div>
  </div></footer>
}

function PageBanner({ label, title, copy, extra }) {
  return <div className="page-banner"><div className="frame">
    <p className="mono label"><span className="red-dot"/> {label}</p>
    <h1 className="display">{title}</h1>
    <div className="banner-bottom">{copy && <p>{copy}</p>}{extra}</div>
  </div></div>
}

function MenuView({ data, language, onAdd }) {
  const en = language === 'en'
  const initialCategory = new URLSearchParams(location.search).get('category') || 'all'
  const [category, setCategory] = useState(initialCategory)
  const [query, setQuery] = useState('')
  const [available, setAvailable] = useState(false)
  const [excluded, setExcluded] = useState('')
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState('')
  const items = data.items.filter(item => (!available || item.available) && (!excluded || (item.allergens.length && !item.allergens.includes(excluded))) &&
    (!query || fold([nameFor(item.name, language), nameFor(item.description, language)].join(' ')).includes(fold(query))))
  const categories = data.categories.filter(entry => category === 'all' || entry.id === category)
  return <>
    <PageBanner label={en ? 'CITYBURGER MENU' : 'CITYBURGER PONUDBA'} title={en ? 'THE MENU.' : 'JEDILNI LIST.'}
      copy={en ? 'Build your list, then call to order.' : 'Sestavi svoj seznam in naroči po telefonu.'} extra={<ButtonLink href={tel}>{phone}</ButtonLink>}/>
    <div className="menu-toolbar"><div className="frame">
      <div className="menu-categories" aria-label={en ? 'Menu categories' : 'Kategorije jedi'}>
        {[{ id: 'all', name: { sl: 'Vse jedi', en: 'All dishes' } }, ...data.categories].map(entry =>
          <button key={entry.id} type="button" aria-pressed={category === entry.id} onClick={() => setCategory(entry.id)}>{nameFor(entry.name, language)}</button>)}
      </div>
    </div></div>
    <div className="frame menu-content">
      <div className="menu-filters">
        <label className="search-field"><Search size={20}/><input aria-label={en ? 'Search dishes' : 'Išči jedi'} value={query} onChange={event => setQuery(event.target.value)} placeholder={en ? 'Search the menu' : 'Poišči jed …'}/></label>
        <label className="choice"><input type="checkbox" checked={available} onChange={event => setAvailable(event.target.checked)}/>{en ? 'Available only' : 'Samo na voljo'}</label>
        <select aria-label={en ? 'Filter listed allergens' : 'Filtriraj označene alergene'} value={excluded} onChange={event => setExcluded(event.target.value)}>
          <option value="">{en ? 'Allergens' : 'Alergeni'}</option>
          {Object.entries(data.allergens).sort().map(([code, value]) => <option value={code} key={code}>{en ? 'Without listed' : 'Brez oznake'} · {nameFor(value, language)}</option>)}
        </select>
      </div>
      {excluded && <p className="fine">{en ? 'This filter uses published allergen labels. Ask staff about ingredients and traces.' : 'Filter upošteva objavljene oznake. O sestavinah in sledeh alergenov vprašaj osebje.'}</p>}
      <p className="sr-only" aria-live="polite">{notice}</p>
      {categories.every(entry => !items.some(item => item.category === entry.id)) && <p className="empty">{en ? 'No dishes found.' : 'Ni najdenih jedi.'}</p>}
      {categories.map(entry => {
        const products = items.filter(item => item.category === entry.id)
        return products.length > 0 && <section className="menu-group" key={entry.id} id={entry.id}>
          <div className="menu-group-head"><h2 className="display">{nameFor(entry.name, language)}</h2><span className="mono">{products.length}</span></div>
          <div className="menu-products">{products.map(item => <button key={item.id} className="menu-item" onClick={() => setSelected(item)}>
            {item.image && <img src={item.image} alt="" loading="lazy"/>}
            <span className="menu-item-text"><strong>{nameFor(item.name, language)}</strong>{nameFor(item.description, language) && <small>{nameFor(item.description, language)}</small>}</span>
            <span className="menu-price">{item.available ? money(item.variants[0]?.cents, language) : en ? 'Sold out' : 'Razprodano'}</span>
            <span className="item-plus"><Plus size={19}/></span>
          </button>)}</div>
        </section>
      })}
    </div>
    {selected && <ProductDialog key={selected.id} item={selected} language={language} allergens={data.allergens} close={() => setSelected(null)}
      onAdd={(item, variant, modifiers) => { onAdd(item, variant, modifiers); setNotice((en ? 'Added ' : 'Dodano: ') + nameFor(item.name, language)); setSelected(null) }}/>}
  </>
}

function Modal({ label, children, close, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={label} className={'dialog ' + className} onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="dialog-content">
      <button className="icon-button dialog-close" type="button" onClick={close} aria-label={label === 'Your list' ? 'Close' : 'Zapri / Close'}><X/></button>
      {children}
    </div>
  </dialog>
}

function ProductDialog({ item, language, allergens, close, onAdd }) {
  const en = language === 'en'
  const [variant, setVariant] = useState(item.variants[0].id)
  const [options, setOptions] = useState([])
  const selected = item.variants.find(entry => entry.id === variant)
  const modifiers = item.modifiers.filter(entry => options.includes(entry.id))
  const total = selected.cents === null ? null : selected.cents + modifiers.reduce((sum, entry) => sum + entry.cents, 0)
  return <Modal label={nameFor(item.name, language)} close={close}>
    {item.image && <img src={item.image} className="product-photo" alt=""/>}
    <h2 className="display">{nameFor(item.name, language)}</h2>
    {nameFor(item.description, language) && <p>{nameFor(item.description, language)}</p>}
    <div className="product-allergens"><strong>{en ? 'Allergens' : 'Alergeni'}</strong>
      <p>{item.allergens.length ? item.allergens.map(code => nameFor(allergens[code], language) || code).join(', ') : en ? 'Ask our staff for allergen information.' : 'Za informacije o alergenih vprašaj osebje.'}</p>
      <small>{en ? 'Dishes may contain traces of allergens.' : 'Jedi lahko vsebujejo sledi alergenov.'}</small></div>
    {item.variants.length > 1 && <fieldset><legend>{en ? 'Portion' : 'Porcija'}</legend>{item.variants.map(entry => <label className="choice" key={entry.id}>
      <input type="radio" name="portion" checked={variant === entry.id} onChange={() => setVariant(entry.id)}/>{nameFor(entry.name, language)} · {money(entry.cents, language)}</label>)}</fieldset>}
    {item.modifiers.length > 0 && <fieldset><legend>{en ? 'Extras' : 'Dodatki'}</legend>{item.modifiers.map(entry => <label className="choice" key={entry.id}>
      <input type="checkbox" checked={options.includes(entry.id)} onChange={event => setOptions(event.target.checked ? [...options, entry.id] : options.filter(key => key !== entry.id))}/>
      {nameFor(entry.name, language)} · {money(entry.cents, language)}</label>)}</fieldset>}
    <button className="button primary wide" disabled={!item.available || total === null} onClick={() => onAdd(item, selected, modifiers)}>
      {item.available ? en ? 'Add to list' : 'Dodaj na seznam' : en ? 'Sold out' : 'Razprodano'} <span>{money(total, language)}</span>
    </button>
  </Modal>
}

function CartDialog({ items, language, setQuantity, close, ordering }) {
  const en = language === 'en'
  const total = items.reduce((sum, line) => sum + line.quantity * line.cents, 0)
  return <Modal className="cart-dialog" label={en ? 'Your list' : 'Tvoj seznam'} close={close}>
    <h2 className="display">{en ? 'YOUR LIST.' : 'TVOJ SEZNAM.'}</h2>
    {items.length > 0 ? <><div className="cart-lines">{items.map(line => <article key={line.key}>
      <div><strong>{nameFor(line.name, language)}</strong><small>{[nameFor(line.portion, language), ...line.modifiers.map(x => nameFor(x.name, language))].filter(Boolean).join(' · ')}</small></div>
      <div className="stepper"><button className="icon-button" aria-label={en ? 'Decrease quantity' : 'Zmanjšaj količino'} onClick={() => setQuantity(line.key, line.quantity - 1)}><Minus size={16}/></button><span>{line.quantity}</span><button className="icon-button" aria-label={en ? 'Increase quantity' : 'Povečaj količino'} onClick={() => setQuantity(line.key, line.quantity + 1)}><Plus size={16}/></button></div>
      <strong>{money(line.quantity * line.cents, language)}</strong>
    </article>)}</div>
    <div className="cart-total"><span>{en ? 'Subtotal' : 'Vrednost jedi'}</span><strong>{money(total, language)}</strong></div>
    {ordering && <ButtonLink href={paths.checkout[Number(en)]} tone="primary wide">{en ? 'Continue to checkout' : 'Nadaljuj na naročilo'}</ButtonLink>}
    <ButtonLink href={tel} tone={ordering ? 'outline wide' : 'primary wide'}>{en ? 'Call to order' : 'Pokliči in naroči'} · {phone}</ButtonLink>
    </> : <><p>{en ? 'Your list is empty.' : 'Tvoj seznam je prazen.'}</p><ButtonLink href={paths.menu[Number(en)]}>{en ? 'Browse dishes' : 'Poglej jedilni list'}</ButtonLink></>}
  </Modal>
}

function useAvailability(date, party, type, enabled) {
  const [result, setResult] = useState({})
  useEffect(() => {
    if (!date || !enabled) return
    let alive = true
    api('/availability?' + new URLSearchParams({ date, party, type }))
      .then(data => { if (alive) setResult({ ...data, date, party }) })
      .catch(error => { if (alive) setResult({ date, party, error: error.message }) })
    return () => { alive = false }
  }, [date, party, type, enabled])
  return result.date === date && result.party === party ? result : {}
}

function ContactFields({ en, optional = true }) {
  return <div className="form-grid">
    <Field label={en ? 'Name' : 'Ime in priimek'}><input autoComplete="name" name="name" required minLength={2} maxLength={100}/></Field>
    <Field label={en ? 'Phone' : 'Telefon'}><input autoComplete="tel" name="phone" type="tel" required minLength={5} maxLength={35}/></Field>
    <Field label={en ? 'Email' : 'E-pošta'}><input autoComplete="email" name="email" type="email" required={!optional} maxLength={254}/></Field>
  </div>
}

function Reservation({ data, en }) {
  const [date, setDate] = useState(addDays(data.today, 1))
  const [party, setParty] = useState(2)
  const [time, setTime] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [picked, setPicked] = useState({})
  const key = useRef(crypto.randomUUID())
  const action = useAction()
  const availability = useAvailability(date, party, 'booking', data.bookings)
  const times = availability.times || []
  const language = en ? 'en' : 'sl'
  const options = [...(availability.preorderItems || []), ...(availability.daily || []).filter(item => item.available && item.preorder && item.stock !== 0).map(item =>
    ({ ...item, id: 'daily-' + item.id, variants: [{ id: 'regular', cents: item.price, name: { sl: item.portion, en: item.portion } }] }))]
  const submit = async event => {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const selections = options.flatMap(item => item.variants.flatMap(variant => {
      const quantity = picked[item.id + ':' + variant.id]
      return quantity ? [{ id: item.id, variant: variant.id, quantity, quotedCents: variant.cents }] : []
    }))
    const result = await action.perform(() => api('/bookings', { method: 'POST', body: { ...fields, date, party, time, selections, idempotencyKey: key.current } }))
    if (result) setReceipt(result)
  }
  return <>
    <PageBanner label={en ? 'VISIT CITYBURGER' : 'OBIŠČI CITYBURGER'} title={en ? 'BOOK A TABLE.' : 'REZERVIRAJ MIZO.'}
      copy={en ? 'Ankaranska cesta 7, Koper.' : 'Ankaranska cesta 7, Koper.'} extra={<ButtonLink href={tel}>{phone}</ButtonLink>}/>
    <div className="frame page-body">
      {receipt ? <div className="receipt"><Check/><h2>{statusText(receipt.status, en)}</h2><p>{receipt.reference}</p>
        {receipt.cancelToken && <ButtonLink href={'/preklic#' + receipt.cancelToken} tone="outline">{en ? 'Manage cancellation' : 'Prekliči rezervacijo'}</ButtonLink>}</div>
        : data.bookings ? <form className="public-form" onSubmit={submit}>
          {data.demo && <p className="demo-notice">{en ? 'Demo. Use fictional contact information.' : 'Demo. Uporabi izmišljene kontaktne podatke.'}</p>}
          <div className="form-grid">
            <Field label={en ? 'Date' : 'Datum'}><input type="date" min={data.today} value={date} required onChange={event => { setDate(event.target.value); setTime(''); setPicked({}) }}/></Field>
            <Field label={en ? 'Guests' : 'Gostje'}><input type="number" min="1" max={availability.maxParty || 100} value={party} required onChange={event => { setParty(Number(event.target.value)); setTime('') }}/></Field>
            <Field label={en ? 'Time' : 'Ura'}><select value={time} onChange={event => setTime(event.target.value)} required><option value="">{times.length ? en ? 'Select' : 'Izberi' : en ? 'No times available' : 'Ni prostih terminov'}</option>{times.map(slot => <option key={slot}>{slot}</option>)}</select></Field>
          </div>
          <ContactFields en={en}/>
          <Field label={en ? 'Special arrangements' : 'Posebne želje'}><textarea name="notes" rows="2" maxLength={600}/></Field>
          <Field label={en ? 'Accessibility requirements' : 'Potrebe glede dostopnosti'}><textarea name="accessibility" rows="2" maxLength={600}/></Field>
          {options.length > 0 && <details className="form-details"><summary>{en ? 'Preorder food' : 'Prednaroči jedi'}</summary>
            {options.flatMap(item => item.variants.filter(variant => variant.cents !== null).map(variant => {
              const key = item.id + ':' + variant.id
              return <Field key={key} label={[nameFor(item.name, language), nameFor(variant.name, language), money(variant.cents, language)].filter(Boolean).join(' · ')}><input type="number" min="0" max={Math.min(25, party * 3)} value={picked[key] || 0} onChange={event => setPicked({ ...picked, [key]: Number(event.target.value) })}/></Field>
            }))}</details>}
          <Feedback error={action.error || availability.error}/>
          <button className="button primary" disabled={!time || !times.includes(time) || action.busy}>{en ? 'Request a table' : 'Pošlji prošnjo za rezervacijo'} <ArrowRight size={18}/></button>
        </form> : <div className="form-fallback"><p>{en ? 'Call us to reserve a table. You can also choose your dishes in advance.' : 'Za rezervacijo mize nas pokliči. Jedi lahko izbereš vnaprej.'}</p><ButtonLink href={tel}>{phone}</ButtonLink></div>}
    </div>
  </>
}

function Catering({ data, en }) {
  const [receipt, setReceipt] = useState(null)
  const action = useAction()
  const submit = async event => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const result = await action.perform(() => api('/catering', { method: 'POST', body: { ...values, guests: Number(values.guests) } }))
    if (result) setReceipt(result)
  }
  return <>
    <PageBanner label="CITYBURGER CATERING" title={en ? 'BRING US TO THE TABLE.' : 'CATERING ZA TVOJ DOGODEK.'} copy={en ? 'Weddings, business events, picnics and parties.' : 'Poroke, poslovni dogodki, pikniki in zabave.'}/>
    <div className="frame page-body catering-page">
      <img src="/media/catering.webp" alt={en ? 'Catering table outdoors' : 'Pogrnjena miza na prostem'}/>
      {receipt ? <div className="receipt"><Check/><h2>{en ? 'Inquiry received' : 'Povpraševanje prejeto'}</h2><p>{receipt.reference}</p></div>
        : data.catering ? <form className="public-form" onSubmit={submit}>
          {data.demo && <p className="demo-notice">{en ? 'Demo. Use fictional contact information.' : 'Demo. Uporabi izmišljene kontaktne podatke.'}</p>}
          <div className="form-grid">
            <Field label={en ? 'Event type' : 'Vrsta dogodka'}><select name="type">{Object.entries(eventTypes).map(([key, title]) => <option value={key} key={key}>{title[Number(en)]}</option>)}</select></Field>
            <Field label={en ? 'Date' : 'Datum'}><input name="date" type="date" min={data.today} required/></Field>
            <Field label={en ? 'Guests' : 'Število gostov'}><input name="guests" type="number" min="1" max="4000" required/></Field>
          </div>
          <Field label={en ? 'Location' : 'Lokacija'}><input name="location" required minLength={2} maxLength={200}/></Field>
          <ContactFields en={en} optional={false}/>
          <Field label={en ? 'Tell us about your event' : 'Opiši svoj dogodek'}><textarea name="notes" rows="3" maxLength={1500}/></Field>
          <Feedback error={action.error}/><button className="button primary" disabled={action.busy}>{en ? 'Send inquiry' : 'Pošlji povpraševanje'} <ArrowRight size={18}/></button>
        </form> : <div className="form-fallback"><p>{en ? 'Tell us what you’re planning.' : 'Pokliči nas in povej, kaj načrtuješ.'}</p><ButtonLink href={tel}>{phone}</ButtonLink></div>}
    </div>
  </>
}

function Checkout({ data, lines, en, clear }) {
  const [date, setDate] = useState(data.today)
  const [time, setTime] = useState('')
  const [channel, setChannel] = useState('pickup')
  const [postcode, setPostcode] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [estimate, setEstimate] = useState(null)
  const action = useAction()
  const key = useRef(crypto.randomUUID())
  const availability = useAvailability(date, 1, 'order', data.ordering)
  const times = availability.times || []
  const quoteKey = JSON.stringify({ date, channel, postcode, selections: choicesFrom(lines) })
  useEffect(() => {
    if (!data.ordering || !lines.length || !date || (channel === 'delivery' && postcode.trim().length < 2)) return
    let alive = true
    const refresh = setTimeout(() => {
      api('/quote', { method: 'POST', body: JSON.parse(quoteKey) })
        .then(result => { if (alive) setEstimate({ key: quoteKey, result }) })
        .catch(error => { if (alive) setEstimate({ key: quoteKey, error: error.message }) })
    }, 350)
    return () => { alive = false; clearTimeout(refresh) }
  }, [channel, postcode, quoteKey, data.ordering, lines.length, date])
  const quote = estimate?.key === quoteKey ? estimate : null
  const submit = async event => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const result = await action.perform(() => api('/orders', { method: 'POST', body: { ...values, date, time, channel, selections: choicesFrom(lines), idempotencyKey: key.current } }))
    if (result) { setReceipt(result); clear() }
  }
  return <>
    <PageBanner label="CITYBURGER" title={en ? 'YOUR ORDER.' : 'TVOJE NAROČILO.'}/>
    <div className="frame page-body">
      {receipt ? <div className="receipt"><Check/><h2>{statusText(receipt.status, en)}</h2><p>{receipt.reference} · {money(receipt.total, en ? 'en' : 'sl')}</p>
        {receipt.trackingToken && <ButtonLink href={'/sledenje#' + receipt.trackingToken}>{en ? 'Track order' : 'Spremljaj naročilo'}</ButtonLink>}</div>
        : !data.ordering ? <div className="form-fallback"><ButtonLink href={tel}>{en ? 'Call to order' : 'Pokliči in naroči'} · {phone}</ButtonLink></div>
        : !lines.length ? <ButtonLink href={paths.menu[Number(en)]}>{en ? 'Explore the menu' : 'Poglej jedilni list'}</ButtonLink>
        : <form className="public-form" onSubmit={submit}>
          {data.demo && <p className="demo-notice">{en ? 'Demo. Use fictional contact information.' : 'Demo. Uporabi izmišljene kontaktne podatke.'}</p>}
          <div className="checkout-lines">{lines.map(line => <div key={line.key}><span>{line.quantity} × {nameFor(line.name, en ? 'en' : 'sl')}</span><strong>{money(line.quantity * line.cents, en ? 'en' : 'sl')}</strong></div>)}</div>
          <div className="form-grid">
            <Field label={en ? 'Order type' : 'Način naročila'}><select value={channel} onChange={event => setChannel(event.target.value)}><option value="pickup">{en ? 'Pickup' : 'Prevzem'}</option>{data.delivery && <option value="delivery">{en ? 'Delivery' : 'Dostava'}</option>}<option value="dine-in">{en ? 'Dine-in preorder' : 'Prednaročilo v lokalu'}</option></select></Field>
            <Field label={en ? 'Date' : 'Datum'}><input type="date" min={data.today} required value={date} onChange={event => { setDate(event.target.value); setTime('') }}/></Field>
            <Field label={en ? 'Time' : 'Ura'}><select value={time} onChange={event => setTime(event.target.value)} required><option value="">{en ? 'Select time' : 'Izberi uro'}</option>{times.map(slot => <option key={slot}>{slot}</option>)}</select></Field>
          </div>
          <ContactFields en={en}/>
          {channel === 'delivery' && <div className="form-grid">
            <Field label={en ? 'Address' : 'Naslov'}><input name="address" autoComplete="street-address" required maxLength={220}/></Field>
            <Field label={en ? 'Postal code' : 'Poštna številka'}><input name="postcode" autoComplete="postal-code" required maxLength={16} value={postcode} onChange={event => setPostcode(event.target.value)}/></Field>
            <Field label={en ? 'Delivery instructions' : 'Navodila za dostavo'}><input name="instructions" maxLength={400}/></Field>
          </div>}
          <Field label={en ? 'Pay at handover' : 'Plačilo ob prevzemu'}><select name="payment"><option value="cash">{en ? 'Cash' : 'Gotovina'}</option><option value="card">{en ? 'Card' : 'Kartica'}</option></select></Field>
          <Field label={en ? 'Order notes' : 'Opombe k naročilu'}><textarea rows="2" name="notes" maxLength={600}/></Field>
          {quote?.result && <div className="checkout-lines">
            {channel === 'delivery' && <div><span>{en ? 'Delivery' : 'Dostava'}</span><strong>{money(quote.result.fee, en ? 'en' : 'sl')}</strong></div>}
            <div><strong>{en ? 'Total' : 'Skupaj'}</strong><strong>{money(quote.result.total, en ? 'en' : 'sl')}</strong></div>
          </div>}
          <Feedback error={action.error || availability.error || quote?.error}/><button className="button primary" disabled={!time || !quote?.result || action.busy}>{en ? 'Send order request' : 'Pošlji naročilo'} <ArrowRight size={18}/></button>
        </form>}
    </div>
  </>
}

function ReceiptAction({ cancel, en }) {
  const [result, setResult] = useState(null)
  const action = useAction()
  const token = location.hash.slice(1)
  useEffect(() => {
    if (cancel || !token) return
    let active = true
    const refresh = () => api('/track', { method: 'POST', body: { token } })
      .then(data => { if (active) setResult(data) })
      .catch(() => { if (active) setResult({ error: en ? 'Tracking link is invalid or unavailable.' : 'Povezava za sledenje ni veljavna ali trenutno ni na voljo.' }) })
    const timer = setInterval(refresh, 8000)
    refresh()
    return () => { active = false; clearInterval(timer) }
  }, [cancel, token, en])
  return <>
    <PageBanner label="CITYBURGER" title={cancel ? en ? 'CANCEL BOOKING.' : 'PREKLIC REZERVACIJE.' : en ? 'TRACK ORDER.' : 'SLEDI NAROČILU.'}/>
    <div className="frame page-body">
      {result?.error ? <Feedback error={result.error}/> : result ? <div className="receipt"><h2>{statusText(result.status, en)}</h2><p>{[result.reference, result.date, result.time].filter(Boolean).join(' · ')}</p>{result.paymentStatus && <p>{statusText(result.paymentStatus, en)}</p>}</div> :
        cancel && token ? <button className="button primary" onClick={async () => {
          const value = await action.perform(() => api('/cancel', { method: 'POST', body: { token } }))
          if (value) setResult(value)
        }} disabled={action.busy}>{en ? 'Confirm cancellation' : 'Potrdi preklic'}</button> :
          <p role="status">{token ? en ? 'Checking order status…' : 'Preverjamo naročilo …' : en ? 'The link is missing a reference.' : 'Povezava je nepopolna.'}</p>}
      <Feedback error={action.error}/>
    </div>
  </>
}

export function PublicSite({ path }) {
  const [language, setLanguage] = useState(() => initialLanguage(path))
  const [data, setData] = useState(emptyData)
  const [loadError, setLoadError] = useState('')
  const [cart, setCart] = useState(() => loadLocal('cb-cart-v1', []))
  const [cartOpen, setCartOpen] = useState(false)
  const en = language === 'en'
  useEffect(() => {
    document.documentElement.lang = language
    saveLocal('cb-language', language)
  }, [language])
  useEffect(() => {
    let alive = true
    const refresh = () => api('/public').then(result => {
      if (alive) { setData(result); setLoadError('') }
    }).catch(error => { if (alive) setLoadError(error.message) })
    refresh()
    const interval = setInterval(refresh, 30000)
    return () => { alive = false; clearInterval(interval) }
  }, [])
  useEffect(() => { saveLocal('cb-cart-v1', cart) }, [cart])
  const onAdd = (item, variant, modifiers) => {
    const line = cartLine(item, variant, modifiers)
    setCart(current => current.some(entry => entry.key === line.key)
      ? current.map(entry => entry.key === line.key ? { ...line, quantity: Math.min(entry.quantity + 1, 25) } : entry)
      : [...current, line])
  }
  const setQuantity = (key, quantity) => setCart(current => quantity < 1 ? current.filter(line => line.key !== key) :
    current.map(line => line.key === key ? { ...line, quantity: Math.min(quantity, 25) } : line))
  let page
  if (paths.menu.includes(path)) page = <MenuView data={data} language={language} onAdd={onAdd}/>
  else if (paths.reservation.includes(path)) page = <Reservation data={data} en={en}/>
  else if (paths.catering.includes(path)) page = <Catering data={data} en={en}/>
  else if (paths.checkout.includes(path)) page = <Checkout data={data} en={en} lines={cart} clear={() => setCart([])}/>
  else if (path === '/preklic' || path === '/sledenje') page = <ReceiptAction cancel={path === '/preklic'} en={en}/>
  else if (path === '/malice') page = <Daily data={data} en={en} standalone/>
  else if (path === '/' || path === '/en') page = <Homepage data={data} en={en}/>
  else page = <div className="frame page-body"><h1>{en ? 'Page not found' : 'Strani ni mogoče najti'}</h1><a href="/"><ArrowLeft size={17}/> Cityburger</a></div>
  const switchLanguage = next => {
    const pair = Object.values(paths).find(alternatives => alternatives.includes(path))
    if (pair) history.replaceState(null, '', pair[Number(next === 'en')] + location.search + location.hash)
    setLanguage(next)
  }
  return <div className="public-site">
    <a className="skip" href="#main">{en ? 'Skip to content' : 'Preskoči na vsebino'}</a>
    <Header language={language} setLanguage={switchLanguage} cart={cart} openCart={() => setCartOpen(true)}/>
    <main id="main">{loadError && <div className="frame"><Feedback error={loadError}/></div>}{page}</main>
    <Footer en={en} demo={data.demo} preview={data.preview}/>
    {cartOpen && <CartDialog items={cart} language={language} setQuantity={setQuantity} close={() => setCartOpen(false)} ordering={data.ordering}/>}
  </div>
}
