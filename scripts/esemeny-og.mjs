/**
 * Az esemeny megosztasi kepe (OG, 1200x630) a plakatbol, 2026-12-10: a teljes
 * plakat 630 magasra kicsinyitve, kozepen, vagas nelkul; a ket oldalt a plakat
 * szelenek szine soronkent (a szelso 8 px atlaga, fuggolegesen elmosva), igy a
 * hatter hatar nelkul folytatja a plakat szurkejet.
 *
 * Bongeszo (Chrome) kell hozza a playwright-core-ral, ami nincs a projekt
 * fuggosegei kozott; egy kulon mappaban:
 *   mkdir -p /tmp/og && cd /tmp/og && npm init -y >/dev/null && npm i playwright-core@1.57.0
 *   cp <repo>/scripts/esemeny-og.mjs /tmp/og/ && node /tmp/og/esemeny-og.mjs \
 *     <repo>/public/esemeny/outfitbattle.png <repo>/public/esemeny/outfitbattle-og.jpg
 * Az OG kep kulon fajl: kezzel is barmikor cserelheto (1200x630 JPG).
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const [be, ki] = process.argv.slice(2)
const adat = fs.readFileSync(be).toString('base64')
const b = await chromium.launch({ channel: 'chrome', headless: true })
const p = await b.newPage()
const jpg = await p.evaluate(async (adat) => {
  const img = new Image(); img.src = `data:image/png;base64,${adat}`; await img.decode()
  const W = 1200, H = 630
  const w = Math.round((img.naturalWidth * H) / img.naturalHeight)
  const x0 = Math.round((W - w) / 2)
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d')
  x.imageSmoothingQuality = 'high'
  // A ket sav szine soronkent: a plakat szelso 8 px-enek atlaga, fuggoleges
  // mozgoatlaggal (a szemcsekbol ne legyen csik), es a poszter magassagara skalazva
  const kicsi = document.createElement('canvas'); kicsi.width = img.naturalWidth; kicsi.height = H
  const kx = kicsi.getContext('2d'); kx.imageSmoothingQuality = 'high'
  kx.drawImage(img, 0, 0, img.naturalWidth, H)
  const szinek = (sx) => {
    const d = kx.getImageData(sx, 0, 8, H).data
    const sor = []
    for (let y = 0; y < H; y++) {
      let r = 0, g = 0, bb = 0
      for (let i = 0; i < 8; i++) { const k = (y * 8 + i) * 4; r += d[k]; g += d[k + 1]; bb += d[k + 2] }
      sor.push([r / 8, g / 8, bb / 8])
    }
    const R = 30
    return sor.map((_, y) => {
      let r = 0, g = 0, bb = 0, n = 0
      for (let j = Math.max(0, y - R); j <= Math.min(H - 1, y + R); j++) { r += sor[j][0]; g += sor[j][1]; bb += sor[j][2]; n++ }
      return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(bb / n)})`
    })
  }
  const bal = szinek(0), jobb = szinek(img.naturalWidth - 8)
  for (let y = 0; y < H; y++) {
    x.fillStyle = bal[y]; x.fillRect(0, y, x0 + 1, 1)
    x.fillStyle = jobb[y]; x.fillRect(x0 + w - 1, y, W - (x0 + w) + 1, 1)
  }
  x.drawImage(img, x0, 0, w, H)
  return c.toDataURL('image/jpeg', 0.9).split(',')[1]
}, adat)
fs.writeFileSync(ki, Buffer.from(jpg, 'base64'))
await b.close()
console.log('kesz', ki)
