/**
 * Build utani lepes. Harom dolgot csinal:
 *  1. elorendereli az oldalt, hogy a tartalom a statikus HTML-ben is benne legyen
 *  2. legyartja a partnerenkenti es a sajat oldalakat (/drop/, /ajandek/ ...)
 *     sajat <head>-del: cim, leiras, canonical, Open Graph, Twitter
 *     (szovegek: src/data/seo.json, megosztasi kepek: public/og/)
 *  3. kiirja a sitemap.xml-t (csak az indexelheto oldalak)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const gyoker = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(gyoker, 'dist')
const SITE_URL = 'https://sidequestbp.hu'

const KEZDET = '<!-- MEGOSZTAS ELEJE'
const VEG = '<!-- MEGOSZTAS VEGE -->'
const GYOKER = '<div id="root"></div>'

// A rejtett partner (pl. Padel King az elesites elott) csak elonezetben latszik:
// nincs sajat oldala es sitemap sora (a cime a 404.html-en at a fooldalt adja)
const partners = JSON.parse(readFileSync(join(gyoker, 'src/data/partners.json'), 'utf8')).filter((p) => p.rejtett !== true)
const moziBeallitas = JSON.parse(readFileSync(join(gyoker, 'src/data/movie-vote.json'), 'utf8'))
/** Ugyanaz a kapcsolo, mint a kliensben: hamisnal nincs /mozi oldal. */
const moziAktiv = moziBeallitas.aktiv === true
const kategoriaSzo = JSON.parse(readFileSync(join(gyoker, 'src/data/kategoriak.json'), 'utf8'))
const alap = readFileSync(join(dist, 'index.html'), 'utf8')
// Cimek es leirasok (csak a <head>-be): src/data/seo.json
const seo = JSON.parse(readFileSync(join(gyoker, 'src/data/seo.json'), 'utf8'))
// Esemeny oldal adatai (2026-12-10)
const esemeny = JSON.parse(readFileSync(join(gyoker, 'src/data/esemeny-outfitverseny.json'), 'utf8'))
const OG_ALAP = { kep: `${SITE_URL}/og-image.png`, alt: 'SideQuest Budapest: programok és kedvezmények fiataloknak' }

const eleje = alap.indexOf(KEZDET)
const vege = alap.indexOf(VEG)
if (eleje === -1 || vege === -1) {
  throw new Error('Nincs meg a megosztas jelolo az index.html-ben, a partner oldalak nem keszultek el.')
}
if (!alap.includes(GYOKER)) {
  throw new Error('Nincs meg az ures gyoker elem az index.html-ben, az elorendereles nem megy.')
}

const { render } = await import(pathToFileURL(join(gyoker, 'dist-ssr/entry-server.js')).href)

/** HTML attributumba irhato szoveg. */
const esc = (szoveg) =>
  String(szoveg)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/**
 * A kep alt szovege, ugyanaz, mint a kartyan: "Sugár Bowling, bowlingpálya
 * Budapesten". A kartya oldalan a ThumbCard kepLeiras fuggvenye adja.
 */
function kepLeiras(partner) {
  if (partner.kepAlt) return partner.kepAlt
  const szo = kategoriaSzo[partner.category] ?? partner.category.toLowerCase()
  return `${partner.name}, ${szo} Budapesten`
}

/**
 * A <head> megosztasi blokkja: title, description, canonical, robots, Open
 * Graph, Twitter, es oldalanként extra sorok (preload, JSON-LD). Minden
 * oldal ezt hasznalja; az oldalon semmi nem latszik belole.
 */
function fejBlokk({ utvonal, cim, leiras, kep = OG_ALAP.kep, kepAlt = OG_ALAP.alt, noindex = false, extra = [] }) {
  const url = `${SITE_URL}${utvonal}`
  return [
    `<title>${esc(cim)}</title>`,
    `<meta name="description" content="${esc(leiras)}" />`,
    ...(noindex ? ['<meta name="robots" content="noindex" />'] : []),
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="SideQuest Budapest" />`,
    `<meta property="og:locale" content="hu_HU" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${esc(cim)}" />`,
    `<meta property="og:description" content="${esc(leiras)}" />`,
    `<meta property="og:image" content="${kep}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(kepAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(cim)}" />`,
    `<meta name="twitter:description" content="${esc(leiras)}" />`,
    `<meta name="twitter:image" content="${kep}" />`,
    `<meta name="twitter:image:alt" content="${esc(kepAlt)}" />`,
    ...extra,
  ]
    .map((sor) => `    ${sor}`)
    .join('\n')
}

/** A seo.json bejegyzese, kulonben hiba (minden oldalnak kell sajat cim). */
function seoAdat(kulcs) {
  const a = seo[kulcs]
  if (!a?.cim || !a?.leiras) throw new Error(`Hianyzo SEO cim / leiras: ${kulcs} (src/data/seo.json)`)
  if (/[–—]/.test(a.cim + a.leiras)) throw new Error(`Gondolatjel a SEO szovegben: ${kulcs}`)
  return a
}

/**
 * Az LCP elem a fooldalon, a partner oldalakon (a fejlec nagy logoja) es a
 * /drop/-on (a popup logoja) ugyanaz a CSS hatterkep: a fejben elore toltjuk,
 * kulonben csak a CSS (a /drop/-on a JS) utan indulna.
 */
const LOGO_ELORE = '<link rel="preload" as="image" href="/sidequest-logo-uj-540.webp" fetchpriority="high" />'

/** Kisebb kep fajlneve: "base-bar.webp" -> "base-bar-640.webp". */
const kisebb = (fajl) => fajl.replace(/\.webp$/, '-640.webp')

/**
 * A partner oldal betoltes utan a partner kartyajahoz gorget: ott a kartya
 * fotoja is LCP jelolt. A logoval egyutt elore toltjuk (ugyanaz a srcset es
 * sizes, mint a kartyan), hogy a gorgetes elott kirajzolodjon.
 */
const fotoElore = (venue) =>
  `<link rel="preload" as="image" href="/venues/${venue}" imagesrcset="/venues/${kisebb(venue)} 640w, /venues/${venue} 960w" imagesizes="(min-width: 768px) 440px, 92vw" fetchpriority="high" />`

function partnerBlokk(partner) {
  const { cim, leiras } = seoAdat(partner.slug)
  return fejBlokk({
    utvonal: `/${partner.slug}/`,
    cim,
    leiras,
    kep: partner.venue ? `${SITE_URL}/og/${partner.slug}.jpg` : OG_ALAP.kep,
    kepAlt: kepLeiras(partner),
    // 2026-12-11: a partner oldali esemeny csik is eltunjon a vege utan (ESEMENY_LEJART)
    extra: [...(fooldalEsemeny ? [ESEMENY_LEJART] : []), LOGO_ELORE, ...(partner.venue ? [fotoElore(partner.venue)] : [])],
  })
}

/**
 * A filmszavazas oldal meta adatai. Kozossegi megosztasra a kozos
 * megosztasi kep megy, amig nincs sajat hero kep.
 */
function moziBlokk() {
  const url = `${SITE_URL}/mozi/`
  const cim = 'Te választod a filmet! | SideQuest Budapest'
  const leiras =
    'Szavazz, melyik filmet vetítsük a SideQuest filmesten. A legtöbb szavazatot kapott film nyer.'

  return [
    `<title>${esc(cim)}</title>`,
    `<meta name="description" content="${esc(leiras)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="SideQuest" />`,
    `<meta property="og:locale" content="hu_HU" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${esc(cim)}" />`,
    `<meta property="og:description" content="${esc(leiras)}" />`,
    `<meta property="og:image" content="${SITE_URL}/images/mozi/og-mozi.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="SideQuest filmest a SugárMoziban, te választod a filmet" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(cim)}" />`,
    `<meta name="twitter:description" content="${esc(leiras)}" />`,
    `<meta name="twitter:image" content="${SITE_URL}/images/mozi/og-mozi.png" />`,
  ]
    .map((sor) => `    ${sor}`)
    .join('\n')
}

/** A kesz oldal: sajat meta blokk, es a gyoker elemben a kirajzolt tartalom. */
function oldal(utvonal, meta) {
  const fejjel = meta
    ? alap.slice(0, eleje) + meta.trimStart() + '\n    ' + alap.slice(vege + VEG.length)
    : alap
  return fejjel.replace(GYOKER, `<div id="root">${render(utvonal)}</div>`)
}

// Fooldal: sajat blokk (seo.json), a logo elore (LCP), es WebSite JSON-LD
const WEBSITE_LD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'SideQuest Budapest',
  alternateName: ['SideQuest', 'Side Quest Budapest'],
  url: `${SITE_URL}/`,
  inLanguage: 'hu',
  publisher: { '@type': 'Organization', name: 'SideQuest Budapest', url: `${SITE_URL}/` },
})
const fooldal = seoAdat('/')
// Esemeny (2026-12-12): amig atveszi a fooldal tetejet (kapcsolo be), a plakat
// a fo kep (elotoltes), es a lejart elorenderelt atvetel nem villan fel: a
// kis szkript meg a rajzolas elott elrejti (html.ev-lejart, index.css).
// 2026-12-11: a plakat webp (a JPG a <picture> tartaleka)
const PLAKAT_ELORE = `<link rel="preload" as="image" type="image/webp" href="${esemeny.plakatKicsiWebp}" imagesrcset="${esemeny.plakatKicsiWebp} ${esemeny.plakatKicsiSzel}w, ${esemeny.plakatWebp} ${esemeny.plakatSzel}w" imagesizes="(max-width: 520px) calc(100vw - 2.5rem), 480px" fetchpriority="high" />`
const ESEMENY_LEJART = `<script>if(Date.now()>=${Date.parse(esemeny.vege)})document.documentElement.classList.add('ev-lejart')</script>`
const fooldalEsemeny = esemeny.fooldalBlokk === true && Date.now() < Date.parse(esemeny.vege)
writeFileSync(
  join(dist, 'index.html'),
  oldal(
    '/',
    fejBlokk({
      utvonal: '/',
      ...fooldal,
      extra: [
        ...(fooldalEsemeny ? [ESEMENY_LEJART, PLAKAT_ELORE] : [LOGO_ELORE]),
        `<script type="application/ld+json">${WEBSITE_LD}</script>`,
      ],
    }),
  ),
)

let db = 0
for (const partner of partners) {
  if (!partner.slug) throw new Error(`Hianyzo slug: ${partner.name}`)
  const mappa = join(dist, partner.slug)
  mkdirSync(mappa, { recursive: true })
  writeFileSync(join(mappa, 'index.html'), oldal(`/${partner.slug}/`, partnerBlokk(partner)))
  db++
}

// Filmszavazas oldal, csak ha a vetites be van kapcsolva
if (moziAktiv) {
  mkdirSync(join(dist, 'mozi'), { recursive: true })
  writeFileSync(join(dist, 'mozi/index.html'), oldal('/mozi/', moziBlokk()))
}

// Az uj rendszer oldalai: sajat, elorenderelt fajl, igy 200-zal jonnek (eddig
// a 404.html szolgalta ki oket). A /drop/ indexelheto; a /ajandek/, /fiokom/,
// /adatkezeles/ es /admin/ noindex, es a sitemapbe sem kerulnek.
const SAJAT_OLDALAK = [
  { utvonal: '/drop/', noindex: false },
  { utvonal: '/ajandek/', noindex: true },
  { utvonal: '/fiokom/', noindex: true },
  { utvonal: '/adatkezeles/', noindex: true },
  { utvonal: '/impresszum/', noindex: false },
  { utvonal: '/admin/', noindex: true },
  // Osztalyprogram (osztalyfonokoknek): indexelheto, de az oldalon sehonnan nem linkeljuk
  { utvonal: '/osztalyprogram/', noindex: false },
  // Esemeny (2026-12-10): sajat megosztasi kep (src/data/esemeny-outfitverseny.json "ogKep", 1200x630)
  { utvonal: `/${esemeny.slug}/`, noindex: false, kep: `${SITE_URL}${esemeny.ogKep}`, kepAlt: esemeny.ogKepAlt },
  { utvonal: `/${esemeny.slug}/szabalyzat/`, noindex: false, kep: `${SITE_URL}${esemeny.ogKep}`, kepAlt: esemeny.ogKepAlt },
]
for (const { utvonal, noindex, kep, kepAlt } of SAJAT_OLDALAK) {
  const { cim, leiras } = seoAdat(utvonal)
  mkdirSync(join(dist, utvonal), { recursive: true })
  const extra = utvonal === '/drop/' ? [LOGO_ELORE] : utvonal === `/${esemeny.slug}/` ? [PLAKAT_ELORE] : []
  writeFileSync(join(dist, utvonal, 'index.html'), oldal(utvonal, fejBlokk({ utvonal, cim, leiras, noindex, extra, ...(kep ? { kep, kepAlt } : {}) })))
}

// Az esemeny naptarfajlja (.ics, Apple / Outlook), a JSON-bol; a public-ba is
// (igy a fejlesztoi szerver is adja, es a repoban is latszik)
const icsIdo = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsSzoveg = (s) => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`)
const icsHely = [esemeny.helyszin, esemeny.cim].filter((x) => x && !x.startsWith('[')).join(', ')
const ics = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//SideQuest Budapest//Esemeny//HU',
  'CALSCALE:GREGORIAN',
  'METHOD:PUBLISH',
  'BEGIN:VEVENT',
  `UID:${esemeny.slug}-${icsIdo(esemeny.kezdes)}@sidequestbp.hu`,
  `DTSTAMP:${icsIdo(esemeny.kezdes)}`,
  `DTSTART:${icsIdo(esemeny.kezdes)}`,
  `DTEND:${icsIdo(esemeny.vege)}`,
  `SUMMARY:${icsSzoveg(esemeny.nev)}`,
  `LOCATION:${icsSzoveg(icsHely || esemeny.helyszin)}`,
  `DESCRIPTION:${icsSzoveg(`Részletek: ${SITE_URL}/${esemeny.slug}/`)}`,
  `URL:${SITE_URL}/${esemeny.slug}/`,
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n') + '\r\n'
mkdirSync(join(dist, 'esemeny'), { recursive: true })
writeFileSync(join(dist, 'esemeny', `${esemeny.slug}.ics`), ics)
writeFileSync(join(gyoker, 'public', 'esemeny', `${esemeny.slug}.ics`), ics)

// Ismeretlen cimre is a weboldal jojjon be, ne a GitHub hibaoldala.
// (A GitHub Pages 404-es kodot ad hozza; a noindex biztos, ami biztos.)
writeFileSync(
  join(dist, '404.html'),
  // 2026-12-11: '/404/' utvonallal: az esemeny tete (es a plakat) csak a valodi fooldalon
  oldal('/404/', fejBlokk({ utvonal: '/', ...fooldal, noindex: true })),
)

// Sitemap: a fooldal es minden partner megoszthato cime.
const ma = new Date().toISOString().slice(0, 10)
const cimek = [
  `${SITE_URL}/`,
  `${SITE_URL}/drop/`,
  `${SITE_URL}/osztalyprogram/`,
  `${SITE_URL}/${esemeny.slug}/`,
  `${SITE_URL}/impresszum/`,
  ...(moziAktiv ? [`${SITE_URL}/mozi/`] : []),
  ...partners.map((partner) => `${SITE_URL}/${partner.slug}/`),
]
const sitemap =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  cimek.map((url) => `  <url>\n    <loc>${url}</loc>\n    <lastmod>${ma}</lastmod>\n  </url>`).join('\n') +
  `\n</urlset>\n`

// A public mappaba is bekerul, igy a repoban is latszik, nem csak a buildben.
writeFileSync(join(dist, 'sitemap.xml'), sitemap)
writeFileSync(join(gyoker, 'public/sitemap.xml'), sitemap)

console.log(
  `Elorenderelve: fooldal${moziAktiv ? ' + mozi' : ''} + ${db} partner oldal + 404.html, ` +
    `sitemap: ${cimek.length} cim${moziAktiv ? '' : ' (a vetites ki van kapcsolva)'}`,
)
