/**
 * Helyszinkepek a kartyakhoz: eles, teljes kartyat kitolto foto, elmosas es
 * sotetites nelkul. Egy kep helyszinenkent, 4:3-ra vagva, ket meretben.
 *
 * A vegen a lenyilo panelbe kerulo kepek is elkeszulnek. Azokat nem vagjuk,
 * mert a rajtuk levo szoveg es logo nem eshet le a szelen.
 *
 * Futtatas: npm run helyszinek
 * Csak egy hely ujrageneralasa (a tobbi kep erintetlen marad):
 *   npm run helyszinek -- leonoria-kvizbox
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const FORRAS = 'kepek-eredeti'
const CEL = 'public/venues'
/** A kartya aranya. A kepet mar itt erre vagjuk, hogy ne toltsunk le felesleget. */
const ARANY = 4 / 3
const MERETEK = [960, 640]

/**
 * Helyszinenkent a nyers foto es a fuggoleges fokusz. A fokusz 0 = felso szel,
 * 0.5 = kozep, 1 = also szel. Ez donti el, mi marad benne a 4:3-as vagasban.
 */
const HELYSZINEK = {
  'sugar-bowling': { forras: 'sugar-bowling2.jpg', fokusz: 0.5 },
  'magic-rooms': { forras: 'magic-rooms-uj.jpg', fokusz: 0.45, fenyero: 1.12, kontraszt: 1.06 },
  'sugarmozi': { forras: 'sugarmozi-uj.jpg', fokusz: 0.45 },
  'timeheist': { forras: 'timeheist.jpg', fokusz: 0.38 },
  'szelfimuzeum': { forras: 'szelfimuzeum.jpg', fokusz: 0.42 },
  'baltadobalas': { forras: 'baltadobalas-uj.jpg', fokusz: 0.45 },
  // Allo kep (2026-11-27): a ket arc a kep kb. 30-45%-anal, a felemelt ujj es
  // a varazslosuveg is belefer; a 0.35 ugyanaz, mint az "object-position: center 35%"
  'leonoria-kvizbox': { forras: 'leonoria-uj.jpg', fokusz: 0.35 },
  'base-bar': { forras: 'base-bar-v2.jpg', fokusz: 0.45 },
  'pixity': { forras: 'pixity-v2.jpg', fokusz: 0.5, fenyero: 1.18, kontraszt: 1.08 },
  // Allo foto a boltrol (2026-11-27): boltiv csillarral, a hatso ajtoiv es a
  // ruhasorok; a 0.35 a fenti boltivet es a sorok kozepet tartja benne.
  // (A korabbi rajz: yoaron-regi*.webp.)
  'yoaron': { forras: 'yoaron-uj.webp', fokusz: 0.35 },
  // Allo foto (2026-11-27): a ket sarga sisak, a jobb oldali arc es az uto
  // benne; a "RA" graffiti felul reszben levagodhat. (A korabbi bika logo:
  // rage-room-budapest-regi*.webp.)
  'rage-room-budapest': { forras: 'rage-room-uj.jpg', fokusz: 0.4 },
  // A foto (padel-king.jpg) meg nincs meg; ha bekerul a kepek-eredeti mappaba:
  // npm run helyszinek -- padel-king-savoya
  'padel-king-savoya': { forras: 'padel-king.jpg', fokusz: 0.5 },
  // Csak az /osztalyprogram/ oldalon (nem partner; src/data/osztalyprogram.json "kep").
  // A foto a paintballzona.hu galeriajabol (kepernyokep, a lapozo pottyok nelkul vagva).
  // A barlangfal nagyon reszletes, es a forras mar eles (kepernyokep): elesites
  // nelkul, kisebb WebP minoseggel marad 200 KB alatt
  'pannon-paintball': { forras: 'pannon-paintball.jpg', fokusz: 0.5, minoseg: 72, elesites: 0 },
}

/** 4:3-as kivagas a megadott fuggoleges fokusz korul. */
function vagas(szeles, magas, fokusz) {
  if (szeles / magas > ARANY) {
    const uj = Math.round(magas * ARANY)
    return { left: Math.round((szeles - uj) / 2), top: 0, width: uj, height: magas }
  }
  const uj = Math.round(szeles / ARANY)
  const teteje = Math.round((magas - uj) * fokusz)
  return { left: 0, top: Math.max(0, Math.min(magas - uj, teteje)), width: szeles, height: uj }
}

await mkdir(CEL, { recursive: true })

const partnerek = JSON.parse(await readFile('src/data/partners.json', 'utf8'))
const nevek = {}
// Ha a parancssorban helyneveket adunk meg, csak azok keszulnek el
const csak = process.argv.slice(2)

for (const [slug, be] of Object.entries(HELYSZINEK)) {
  if (csak.length > 0 && !csak.includes(slug)) continue
  if (!existsSync(`${FORRAS}/${be.forras}`)) {
    console.log(`${slug}: nincs meg a forras (${FORRAS}/${be.forras}), kihagyva`)
    continue
  }
  const kep = sharp(`${FORRAS}/${be.forras}`)
  const { width, height } = await kep.metadata()
  const keret = vagas(width, height, be.fokusz)

  for (const szeles of MERETEK) {
    let munka = sharp(`${FORRAS}/${be.forras}`).extract(keret).resize({
      width: szeles,
      height: Math.round(szeles / ARANY),
      fit: 'cover',
    })
    if (be.fenyero || be.kontraszt) {
      munka = munka.linear(be.kontraszt ?? 1, be.fenyero ? (be.fenyero - 1) * 90 : 0)
    }
    // Enyhe elesites, mert a kicsinyites mindig lagyit egy keveset
    const elesites = be.elesites ?? 0.7
    if (elesites > 0) munka = munka.sharpen({ sigma: elesites })
    // 2026-12-11: q80, effort 6, smartSubsample: kb. 10%-kal kisebb, a merheto
    // minoseg (PSNR) ugyanaz (korabban: quality 82, alap effort)
    const puffer = await munka.webp({ quality: be.minoseg ?? 80, effort: 6, smartSubsample: true }).toBuffer()
    const fajl = szeles === MERETEK[0] ? `${slug}.webp` : `${slug}-${szeles}.webp`
    await writeFile(`${CEL}/${fajl}`, puffer)
    if (szeles === MERETEK[0]) nevek[slug] = fajl
  }
  console.log(`${slug}: ${keret.width}x${keret.height} -> ${MERETEK.join(', ')}`)
}

// A fajlnev bekerul az adatokba, hogy uj helyszin egy sor legyen
let valtozott = 0
for (const partner of partnerek) {
  const fajl = nevek[partner.slug]
  if (fajl && partner.venue !== fajl) {
    partner.venue = fajl
    valtozott++
  }
}
await writeFile('src/data/partners.json', JSON.stringify(partnerek, null, 2) + '\n')
console.log(`Kesz. partners.json: ${valtozott} helyszinkep beirva.`)

/*
 * A lenyilo panel kepei. Ezeket nem vagjuk es nem tolteljuk ki: a sajat
 * aranyukban maradnak, mert rajtuk szoveg es logo is lehet, aminek a
 * szelen kellene lelognia. Csak kicsinyites megy, ket szelessegben.
 */
const PANELKEPEK = {
  'yoaron-ralph-lauren': 'yoaron-ralph-lauren.jpg',
}

const PANEL_CEL = 'public/partnerkepek'
await mkdir(PANEL_CEL, { recursive: true })

for (const [nev, forras] of Object.entries(csak.length > 0 ? {} : PANELKEPEK)) {
  const { width, height } = await sharp(`${FORRAS}/${forras}`).metadata()
  for (const szeles of MERETEK) {
    const puffer = await sharp(`${FORRAS}/${forras}`)
      .resize({ width: Math.min(szeles, width), withoutEnlargement: true })
      .sharpen({ sigma: 0.6 })
      .webp({ quality: 84 })
      .toBuffer()
    const fajl = szeles === MERETEK[0] ? `${nev}.webp` : `${nev}-${szeles}.webp`
    await writeFile(`${PANEL_CEL}/${fajl}`, puffer)
  }
  console.log(`panelkep ${nev}: ${width}x${height} (${(width / height).toFixed(2)}:1) -> ${MERETEK.join(', ')}`)
}
