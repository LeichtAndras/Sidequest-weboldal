/**
 * Ket verzio egy oldalon, az automatikus ejfeli elesiteshez.
 *
 *   node scripts/ket-verzio.mjs <regi dist> <uj dist>
 *
 * A <regi dist> az eddigi elo oldal buildje (main, ce6fe4a), az <uj dist> az
 * uj oldale. Az eredmeny az <uj dist>-be kerul: minden HTML oldal fejeben egy
 * kis szkript az elso rajzolas elott eldonti, melyik verzio jon:
 *
 *   uj, ha most >= ELES_TOL (src/data/eles.json, 2026-11-28 00:00 Budapest),
 *   vagy ?uj=1 (megjegyezve, ?uj=0 torli). Kulonben a regi, valtozatlanul.
 *
 * A valasztott verzio CSS-et, JS-et es elorenderelt tartalmat a szkript
 * irja be (document.write), igy nincs villanas. A megosztasi meta tagek
 * (title, og:) statikusan az uj oldalbol vannak. Az ejfel utan betoltott
 * oldal mar az uj; ami ejfel elott nyilt meg, a kovetkezo betolteskor valt.
 *
 * Vesz-kapcsolo: az eles.json elesTol mezojet tavoli datumra allitod, es
 * push: mindenki ujra a regi oldalt kapja.
 *
 * A regi oldal sajat fajljai: ahol ugyanazon a cimen mas a tartalom (pl. a
 * Rage Room es a Yoáron uj fotoja), a regi fajl "sqr-" elotaggal kerul ki,
 * es a regi oldal HTML / JS / CSS szovegeiben a fajlnev erre cserelodik.
 */
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const [regiDist, ujDist] = process.argv.slice(2)
if (!regiDist || !ujDist) throw new Error('Hasznalat: node scripts/ket-verzio.mjs <regi dist> <uj dist>')

const gyoker = join(dirname(fileURLToPath(import.meta.url)), '..')
const { elesTol } = JSON.parse(readFileSync(join(gyoker, 'src/data/eles.json'), 'utf8'))
const ELES = Date.parse(elesTol)
if (!Number.isFinite(ELES)) throw new Error(`Hibas elesTol: ${elesTol}`)

/** Minden fajl relativ utja egy mappaban. */
function fajlok(mappa, alap = mappa) {
  return readdirSync(mappa).flatMap((n) => {
    const t = join(mappa, n)
    return statSync(t).isDirectory() ? fajlok(t, alap) : [relative(alap, t)]
  })
}

const hash = (p) => createHash('sha1').update(readFileSync(p)).digest('hex')
const SZOVEG = /\.(html|js|css|json|xml|txt|webmanifest)$/

// 1. Nem HTML fajlok: a regi oldale is kell. Utkozesnel "sqr-" elotag.
const regiFajlok = fajlok(regiDist)
const atnevezes = new Map() // regi alapnev -> uj alapnev
for (const f of regiFajlok) {
  if (f.endsWith('.html')) continue
  const ujUt = join(ujDist, f)
  if (!existsSync(ujUt)) {
    mkdirSync(dirname(ujUt), { recursive: true })
    copyFileSync(join(regiDist, f), ujUt)
  } else if (hash(ujUt) !== hash(join(regiDist, f)) && !SZOVEG.test(f)) {
    const uj = join(dirname(f), `sqr-${basename(f)}`)
    copyFileSync(join(regiDist, f), join(ujDist, uj))
    atnevezes.set(basename(f), `sqr-${basename(f)}`)
  }
}
// A szoveg fajlok (JS, CSS) hash-elt nevuek, nem utkoznek; ha megis (pl.
// sitemap), az uj marad.

/** A regi oldal szovegeiben a fajlnevek cserelve az "sqr-" valtozatra. */
function regiCsere(szoveg) {
  let s = szoveg
  for (const [regi, uj] of atnevezes) {
    // Csak teljes fajlnev: elotte / vagy idezojel, utana idezojel, ? vagy )
    s = s.replace(new RegExp(`([/"'\`(])${regi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=["'\`?)\\s,])`, 'g'), `$1${uj}`)
  }
  return s
}

// A regi oldal JS / CSS fajljaiban is
for (const f of regiFajlok) {
  if (!/^assets\/.*\.(js|css)$/.test(f)) continue
  const ut = join(ujDist, f)
  const s = readFileSync(ut, 'utf8')
  const c = regiCsere(s)
  if (c !== s) writeFileSync(ut, c)
}

// 2. HTML oldalak
const fej = (html) => html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>'))
const torzs = (html) => html.slice(html.indexOf('>', html.indexOf('<body')) + 1, html.lastIndexOf('</body>'))

/** A fej "eszkoz" reszei (CSS, JS, inline szkript es stilus), amit a verzio maga hoz. */
function eszkozok(head) {
  const reszek = []
  const minta = /<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<link\b[^>]*rel="(?:stylesheet|modulepreload)"[^>]*>/g
  for (const m of head.matchAll(minta)) {
    if (/type="application\/ld\+json"/.test(m[0])) continue
    if (/fonts\.googleapis\.com/.test(m[0])) continue
    reszek.push(m[0])
  }
  return reszek.join('\n')
}

/** A fej statikus resze (meta, title, ikonok, betuk, ld+json): az uj oldalbol. */
function statikus(head) {
  return head
    .replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '')
    .replace(/<link\b[^>]*rel="(?:stylesheet|modulepreload)"[^>]*>/g, (m) => (/fonts\.googleapis\.com/.test(m) ? m : ''))
    .replace(/<!--[\s\S]*?-->/g, (m) => (/MEGOSZTAS/.test(m) ? m : ''))
    .replace(/<meta charset[^>]*>\s*/i, '')
    .replace(/<meta name="viewport"[^>]*>\s*/i, '')
    .replace(/<meta name="theme-color"[^>]*>\s*/i, '')
    .replace(/\n\s*\n+/g, '\n')
}

/** JS szoveg literal, ami <script>-ben is biztonsagos. */
const js = (s) => JSON.stringify(s).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--')

const ujHtmlek = fajlok(ujDist).filter((f) => f.endsWith('.html'))
let db = 0
for (const f of ujHtmlek) {
  const ujHtml = readFileSync(join(ujDist, f), 'utf8')
  // A regi oldalon nem letezo cim (pl. kesobbi uj oldal) a regi 404-et (fooldal) kapja
  const regiUt = existsSync(join(regiDist, f)) ? join(regiDist, f) : join(regiDist, '404.html')
  const regiHtml = regiCsere(readFileSync(regiUt, 'utf8'))

  const valaszto = `(function () {
  var uj = Date.now() >= ${ELES}
  try {
    var q = new URLSearchParams(location.search).get('uj')
    if (q === '1') localStorage.setItem('sq-uj', '1')
    else if (q === '0') localStorage.removeItem('sq-uj')
    if (localStorage.getItem('sq-uj') === '1') uj = true
  } catch (e) {
    try { if (new URLSearchParams(location.search).get('uj') === '1') uj = true } catch (e2) {}
  }
  window.__sqUj = uj
  var h = document.documentElement
  h.setAttribute('data-ver', uj ? 'uj' : 'regi')
  if (uj) { h.setAttribute('data-bg', 'feher'); h.setAttribute('data-bgv', '1') }
  document.write(uj ? ${js(eszkozok(fej(ujHtml)))} : ${js(eszkozok(fej(regiHtml)))})
})()`

  const kesz = `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#05202E" />
    <!-- Ket verzio: ${new Date(ELES).toISOString()} (2026-11-28 00:00 Budapest) elott a regi oldal, utana az uj; ?uj=1 elonezet. Lasd scripts/ket-verzio.mjs -->
    <script>${valaszto}</script>
${statikus(fej(ujHtml))}
  </head>
  <body>
    <script>document.write(window.__sqUj ? ${js(torzs(ujHtml))} : ${js(torzs(regiHtml))})</script>
  </body>
</html>
`
  writeFileSync(join(ujDist, f), kesz)
  db++
}

console.log(
  `Ket verzio: ${db} oldal, ${atnevezes.size} regi fajl sqr- nevvel (${[...atnevezes.keys()].join(', ') || 'nincs'}); eles: ${new Date(ELES).toISOString()}`,
)
