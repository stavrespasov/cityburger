import { load } from 'cheerio'
import { readFile, writeFile } from 'node:fs/promises'

const urls = ['https://cityburger.si/jedilni-list/', 'https://cityburger.si/en/menu/']
const keys = [
  ['pizze', 'pizzas', 'Pice', 'Pizzas'],
  ['burgerji', 'burgers', 'Burgerji', 'Burgers'],
  ['posebna-ponudba', 'special-offer', 'Posebna ponudba', 'Specials'],
  ['testenine', 'pasta', 'Testenine', 'Pasta'],
  ['sendvici', 'sandwiches', 'Sendviči', 'Sandwiches'],
  ['solate', 'salads', 'Solate', 'Salads'],
  ['priloge', 'sides', 'Priloge', 'Sides'],
  ['sladice', 'desserts', 'Sladice', 'Desserts']
]
const tidy = value => String(value ?? '').replace(/\s+/g, ' ').trim()
const cents = input => {
  const value = tidy(input).replace(',', '.')
  return /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) > 0 ? Math.round(Number(value) * 100) : null
}
const html = await Promise.all(urls.map(async (url, index) => {
  if (process.argv[index + 2]) return readFile(process.argv[index + 2], 'utf8')
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw Error(`Import failed for ${url} (${response.status})`)
  return response.text()
}))
const sources = html.map(markup => load(markup))
const issues = []
const items = []
const allergens = {}
for (const [index, $] of sources.entries()) {
  $('#legend-allergens .gap-1').each((_, node) => {
    const code = tidy($(node).find('p').first().text())
    const label = tidy($(node).find('p').eq(1).text())
    if (!/^\d{2}$/.test(code) || !label) return
    allergens[code] ||= { sl: '', en: '' }
    allergens[code][index === 0 ? 'sl' : 'en'] = label
  })
}
function getRows($, section) {
  return $(`#${section} .food-item`).toArray().map(node => {
    const item = $(node)
    const description = item.find('.food-content').first()
    const paragraphs = description.nextUntil('.quantity-wrapper, .radio-wrapper, .mt-3').filter('p:not([class])')
    const variants = item.find('input[data-portion]').toArray().map(input => ({
      name: tidy($(input).attr('data-portion')), cents: cents($(input).attr('data-price'))
    }))
    return {
      sourceId: item.find('.input-quantity').attr('id')?.replace('quantity-', ''),
      name: tidy(item.find('.food-name').text()),
      description: tidy([description.text(), ...paragraphs.toArray().map(p => $(p).text())].join(' ')),
      photo: item.find('.food-image img').attr('src') || null,
      price: cents(item.find('.price').attr('data-price') ?? item.find('.price').text()),
      allergens: item.find('.allergen').toArray().map(tag => ({
        code: tidy($(tag).text()), label: tidy($(tag).attr('data-tooltip'))
      })),
      variants
    }
  })
}
for (const [id, enId] of keys) {
  const sl = getRows(sources[0], id)
  const en = getRows(sources[1], enId)
  if (!sl.length || !en.length) throw Error(`Missing menu category ${id}`)
  if (sl.length !== en.length) issues.push(`${id}: localized row counts differ (${sl.length} SL / ${en.length} EN).`)
  const matched = new Set()
  const photoKey = row => row.photo?.split('/').at(-1)?.toLowerCase()
  const signature = row => JSON.stringify([row.price, row.variants.map(x => x.cents)])
  for (const [index, row] of sl.entries()) {
    if (!row.name || !row.sourceId) {
      issues.push(`${id} row ${index + 1}: skipped unnamed or unidentified record.`)
      continue
    }
    const photoMatches = en.filter(x => row.photo && photoKey(x) === photoKey(row) && !matched.has(x))
    const nameMatches = en.filter(x => x.name.toLowerCase() === row.name.toLowerCase() && !matched.has(x))
    const positional = en[index]
    const counterpart = photoMatches.length === 1 ? photoMatches[0]
      : nameMatches.length === 1 ? nameMatches[0]
      : en.length === sl.length && positional?.name && !matched.has(positional) &&
        signature(row) === signature(positional) ? positional : null
    if (counterpart) matched.add(counterpart)
    const label = `${id} / ${row.name}`
    if (!counterpart) issues.push(`${label}: English row could not be matched reliably.`)
    if (counterpart && signature(row) !== signature(counterpart)) issues.push(`${label}: SL and EN prices differ. The SL price is used.`)
    if (!row.description) issues.push(`${label}: no ingredient or item description published.`)
    if (!row.allergens.length) issues.push(`${label}: no allergen codes published. Verify before enabling direct sales.`)
    if (row.price === null || row.variants.some(x => x.cents === null)) issues.push(`${label}: missing price or variant price.`)
    for (const tag of row.allergens) {
      const enTag = counterpart?.allergens.find(x => x.code === tag.code)
      allergens[tag.code] ||= { sl: tag.label, en: '' }
      if (enTag?.label) allergens[tag.code].en ||= enTag.label
    }
    items.push({
      id: `cb-${row.sourceId}`, category: id,
      name: { sl: row.name, en: counterpart?.name || '' },
      description: { sl: row.description, en: counterpart?.description || '' },
      allergens: row.allergens.map(x => x.code),
      variants: row.variants.length ? row.variants.map((variant, idx) => ({
        id: `v${idx + 1}`, cents: variant.cents,
        name: { sl: variant.name, en: counterpart?.variants[idx]?.name || '' }
      })) : [{ id: 'regular', cents: row.price, name: { sl: '', en: '' } }],
      sourceImage: row.photo, image: '', available: true, featured: false, pickup: true,
      delivery: true, preorder: false, modifiers: []
    })
  }
  for (const row of en.filter(x => x.name && !matched.has(x))) {
    issues.push(`${enId} / ${row.name}: English-only or unpaired record. Review against the Slovenian menu.`)
  }
}
if (new Set(items.map(item => item.id)).size !== items.length) throw Error('Duplicate menu IDs')
const categories = keys.map(([id, , sl, en]) => ({ id, name: { sl, en } }))
await writeFile('data/menu.json', JSON.stringify({ categories, allergens, items }, null, 2) + '\n')
await writeFile('docs/MENU-IMPORT.md', [
  '# Menu import report',
  '',
  `Imported ${items.length} Slovenian records and ${items.reduce((sum, item) => sum + item.variants.length, 0)} price variants across ${categories.length} categories.`,
  '',
  ...urls.map(url => `- <${url}>`),
  '',
  'Slovenian is authoritative. Item photographs are recorded for provenance and are excluded from the interface pending approval. Blank allergen lists mean the source did not publish codes.',
  '',
  '## Review items',
  '',
  ...issues.map(issue => `- ${issue}`),
  ''
].join('\n'))
console.log(`Imported ${items.length} items across ${keys.length} categories. See docs/MENU-IMPORT.md for ${issues.length} source notes.`)
