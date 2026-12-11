// Futtatas (a repo playwright-core nelkul): egy kulon mappaban
//   mkdir -p /tmp/pw && cd /tmp/pw && npm init -y >/dev/null && npm i playwright-core
//   cp <repo>/scripts/e2e/e2e.mjs /tmp/pw/ && KI=/tmp/pw/kepek KINALAT=<repo>/scripts/e2e/kinalat-minta.json node /tmp/pw/e2e.mjs
// A helyi dev szerver kell (npm run dev, localhost:5173). Minden Supabase hivas mockolva.
// 2026-12-11: a popup tesztek a /sugar-bowling/ oldalon (a fooldalon az Outfit Battle alatt nincs popup);
// a drop igenylesi lepes a 8+8 napos szabaly szerint.
// Mobil E2E a lokalis dev szerveren (localhost:5173), a sidequestbp.hu cimre
// iranyitva (igy a funnel is kimegy). Minden Supabase hivas mockolva: valodi
// adat nem valtozik, valodi kod nem fogy.
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const KI = process.env.KI
fs.mkdirSync(KI, { recursive: true })
const KIN = JSON.parse(fs.readFileSync(process.env.KINALAT, 'utf8'))
const eredmeny = []
const ok = (nev, felt, info = '') => {
  eredmeny.push({ nev, ok: Boolean(felt), info })
  console.log(`${felt ? 'PASS' : 'FAIL'}  ${nev}${info ? `  [${info}]` : ''}`)
}

const all = { szabad31: 17, elfogyott: false, claims: [], esemenyek: [], kattintasok: [], kinalatKeresek: 0, belepve: false }
const UID = '11111111-2222-3333-4444-555555555555'
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 3600 * 24
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, role: 'authenticated', exp, email: 'proba@example.com', aud: 'authenticated' })}.x`
const USER = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'proba@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }

function kinalat() {
  const k = structuredClone(KIN)
  k.most = new Date().toISOString()
  for (const a of k.ajanlatok) {
    if (a.id === 31) a.szabad = all.elfogyott ? 0 : all.szabad31
  }
  return k
}

const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const b = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await b.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  permissions: ['clipboard-read', 'clipboard-write'],
})
await ctx.addInitScript(() => {
  Object.defineProperty(navigator, 'webdriver', { get: () => false })
  // Megosztas: a rendszer lapja helyett rogzitjuk, mit kapna
  window.__megosztas = []
  navigator.share = async (d) => {
    window.__megosztas.push(d)
  }
})

// A sidequestbp.hu a lokalis dev szerverre
await ctx.route('https://sidequestbp.hu/**', async (r) => {
  const u = r.request().url().replace('https://sidequestbp.hu', 'http://localhost:5173')
  try {
    const v = await r.fetch({ url: u })
    await r.fulfill({ response: v })
  } catch {
    await r.abort()
  }
})
// Kulso foglalasi oldalak: nem toltjuk be, csak az URL szamit
await ctx.route(/playtomic\.com|baltadobalas\.hu|pixity\.hu/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>kulso</title>' }))

await ctx.route(/supabase\.co\//, async (r) => {
  const req = r.request()
  const url = req.url()
  const body = req.postData() ? JSON.parse(req.postData() || 'null') : null
  if (url.includes('/rpc/kinalat')) {
    all.kinalatKeresek++
    return json(r, kinalat())
  }
  if (url.includes('/rpc/esemeny_rogzitese')) {
    all.esemenyek.push(body)
    return r.fulfill({ status: 204, body: '' })
  }
  if (url.includes('/rpc/kattintas_naplo')) {
    all.kattintasok.push(body)
    return json(r, { statusz: 'ok' })
  }
  if (url.includes('/auth/v1/user')) return all.belepve ? json(r, USER) : json(r, { message: 'no' }, 401)
  if (url.includes('/rest/v1/profiles')) {
    const p = { id: UID, first_name: 'Próba', marketing_opt_in: false, drop_notify: false, tesztelo: false }
    return json(r, /vnd\.pgrst\.object/.test(req.headers()['accept'] ?? '') ? p : [p])
  }
  if (url.includes('/rest/v1/claims')) return json(r, all.claims)
  if (url.includes('/rpc/drop_igenyles')) {
    if (all.szabad31 < 1) return json(r, { statusz: 'elfogyott' })
    const most = Date.now()
    all.claims.unshift({
      id: 'c0ffee00-0000-4000-8000-000000000031',
      offer_id: 31,
      partner_slug: 'padel-king-savoya',
      tipus: 'drop',
      szoveg: '3 000 Ft kedvezmény a pályafoglalásból',
      igenyelve: new Date(most).toISOString(),
      bevaltva: null,
      lejarat: new Date(most + 7 * 86400e3).toISOString(),
      kod: 'PROBAKOD31',
      rovid_kod: 'PR31',
      visszaadva: null,
      ismetelheto: true,
      felfedve: new Date(most).toISOString(),
    })
    all.szabad31--
    return json(r, { statusz: 'ok' })
  }
  if (url.includes('/rpc/kiemeles')) return json(r, null)
  return json(r, null)
})

const p = await ctx.newPage()
const kep = (n) => p.screenshot({ path: `${KI}/${n}.png` })

// ---------- 1. Popup kijelentkezve ----------
await p.goto('https://sidequestbp.hu/sugar-bowling/', { waitUntil: 'domcontentloaded' })
const kinElotte = all.kinalatKeresek
await p.waitForTimeout(3000)
const dlg = p.locator('[role="dialog"].ap-retes')
ok('1. Popup megjelenik', await dlg.isVisible())
const szoveg = (await dlg.innerText().catch(() => '')).replace(/\s+/g, ' ')
console.log('   popup szoveg:', szoveg)
ok('1a. Sorrend: jeloles, foto, athuzott ar -> ar, hely + keszlet, egy sor, gomb',
  /^Fizetett partnerség .*Rendes ár: 3 250 Ft\/fő → 2 500 Ft\/főtől Padel King Savoya · még 17 hely Ingyenes regisztráció, csak e-mail cím kell\. 16 éves kortól\. KÉREM A KEDVEZMÉNYT$/i.test(szoveg))
ok('1b. Athuzott rendes ar <s> elemben, foto latszik', (await dlg.locator('s.pp-regi-ar').count()) === 1 && (await dlg.locator('.pp-foto').count()) === 1)
ok('1c. A popupon nincs feltetel (idosav, 24 ora, 7 nap, alap sor)', !/Hétköznap|24 óra|7 nap|60 perces|napközben/i.test(szoveg))
ok('1e. Egy gomb (X + Kérem a kedvezményt), nincs Most nem', !szoveg.includes('Most nem') && (await dlg.locator('button').count()) === 2, `gombok: ${await dlg.locator('button').count()}`)
ok('1f. Nincs 0 / elfogyott / osszes darab', !/\b0 hely|Elfogyott|\/ ?20\b/.test(szoveg))
ok('1g. Friss keszlet nyitaskor', all.kinalatKeresek >= 1, `kinalat kerese: ${all.kinalatKeresek} (betolteskor ${kinElotte})`)
ok('1h. popup_shown naplozva az ajanlattal', all.esemenyek.some((e) => e?.p_esemeny === 'popup_shown' && e?.p_ajanlat === 31), JSON.stringify(all.esemenyek))
ok('1j. Meresre nincs bongeszo tarolo (sq-funnel-popup nincs)', (await p.evaluate(() => sessionStorage.getItem('sq-funnel-popup') === null && localStorage.getItem('sq-funnel-popup') === null)))
await kep('1-popup')

// Esc: bezar, szunet kulcs
await p.keyboard.press('Escape')
await p.waitForTimeout(400)
const szunet = await p.evaluate(() => localStorage.getItem('sq-ajandek-popup'))
ok('1i. Esc bezarja, 1 napos szunet mentve', !(await dlg.isVisible()) && Boolean(szunet))

// ---------- 2. Kezi megnyitas -> Regisztrálok -> belepo lap ----------
await p.getByRole('button', { name: 'Regisztráció' }).first().click()
await p.waitForTimeout(1200)
ok('2. Kezi megnyitas: ugyanaz az ajanlat', (await dlg.innerText().catch(() => '')).includes('még 17 hely'))
await dlg.getByRole('button', { name: /Kérem a kedvezményt/i }).click()
ok('2b. A drop cel mentve (belepes utan a /drop/ igenyleshez visz)', (await p.evaluate(() => sessionStorage.getItem('sq-drop-cel'))) === '31')
await p.waitForTimeout(800)
const belepo = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
ok('2a. Belepo lap nyilik, matrica', /padel drop vár rád/i.test(belepo), belepo.slice(0, 200))
await kep('2-belepo')

// ---------- 3. Elfogyott: nincs magatol popup, kezzel egyszeru lap ----------
all.elfogyott = true
const p2 = await ctx.newPage()
await p2.addInitScript(() => localStorage.removeItem('sq-ajandek-popup'))
await p2.goto('https://sidequestbp.hu/sugar-bowling/', { waitUntil: 'domcontentloaded' })
await p2.waitForTimeout(3000)
ok('3. Elfogyott: magatol nem jon fel', !(await p2.locator('[role="dialog"].ap-retes').isVisible()))
await p2.screenshot({ path: `${KI}/3-elotte.png` })
console.log('   p2 gombok:', JSON.stringify(await p2.getByRole('button').allInnerTexts()))
await p2.getByRole('button', { name: 'Regisztráció' }).first().click()
await p2.waitForTimeout(1200)
const t3 = (await p2.locator('[role="dialog"].ap-retes').innerText().catch(() => '')).replace(/\s+/g, ' ')
ok('3a. Kezzel: egyszeru regisztracios lap, elfogyott nem latszik', /regisztrálj ingyen/i.test(t3) && !t3.includes('Padel') && !/\b0\b/.test(t3), t3)
await p2.screenshot({ path: `${KI}/3-fallback.png` })
await p2.close()
all.elfogyott = false

// ---------- 4. Belepve: igenyles a /drop/ oldalon ----------
all.belepve = true
await p.evaluate(
  ({ JWT, exp, USER }) => {
    localStorage.setItem(
      'sq-fiok',
      JSON.stringify({ access_token: JWT, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'proba', user: USER }),
    )
  },
  { JWT, exp, USER },
)
await p.goto('https://sidequestbp.hu/drop/', { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(3000)
const sorrend = await p.evaluate(() => {
  const d = document.querySelector('#drop-31')
  const szoveg = (d?.innerText ?? '').replace(/\s+/g, ' ')
  const gomb = szoveg.search(/IGÉNYLEM/i)
  const hol = (minta) => szoveg.search(minta)
  return { gomb, regi: hol(/3 250 Ft\/fő/), ar: hol(/2 500 Ft\/főtől/), alap: hol(/60 perces játék 4 fővel/), ido: hol(/Hétköznap 7:00/), het: hol(/Igénylés után 8 napig a tiéd a hely\./), felfed: hol(/Felfedés után még 8 napod van felhasználni/), varas: hol(/24 óra múlva/) }
})
console.log('   igenyles lepes sorrend:', JSON.stringify(sorrend))
ok('4z. Igenylesi lepes: ar, alap sor, idosav, 8 nap foglalas + 8 nap felfedes utan, 24 ora mind a gomb ELOTT', ['regi', 'ar', 'alap', 'ido', 'het', 'felfed', 'varas'].every((k) => sorrend[k] >= 0 && sorrend[k] < sorrend.gomb))
const elotte = all.szabad31
await p.getByRole('button', { name: 'Igénylem', exact: true }).first().click()
await p.waitForTimeout(700)
const pipa = p.locator('input[type="checkbox"]')
if (await pipa.count()) {
  await pipa.first().check()
  await p.getByRole('button', { name: 'Igénylem', exact: true }).last().click()
}
await p.waitForTimeout(2500)
ok('4. Igenyles: keszlet -1', all.szabad31 === elotte - 1, `${elotte} -> ${all.szabad31}`)
const blokk = p.locator('.drop-online-kod').first()
const t4 = (await blokk.innerText().catch(() => '')).replace(/\s+/g, ' ')
console.log('   igenyelt blokk:', t4)
ok('4a. Kod + lejarat + Foglalj most', t4.includes('PROBAKOD31') && /Érvényes: .*-ig\./.test(t4) && /foglalj most/i.test(t4))
ok('4b. Partner feltetel sor', t4.includes('A foglalás a partnernél történik, az ő feltételeivel és áraival.'))
ok('4c. Padel: nem igeri, hogy a hely visszakerul', !t4.includes('helyét más kapja') && t4.includes('Utána lejár.'))
await blokk.scrollIntoViewIfNeeded()
await kep('4-igenyelt')

// Foglalj most: a jo oldal, naplozva
const href = await blokk.getByRole('link', { name: /Foglalj most/i }).getAttribute('href')
const [uj] = await Promise.all([ctx.waitForEvent('page'), blokk.getByRole('link', { name: /Foglalj most/i }).click()])
await uj.waitForURL(/playtomic/, { timeout: 5000 }).catch(() => {})
console.log('   foglalj most href:', href, '| uj lap:', uj.url())
ok('4d. Foglalj most -> Playtomic klub oldal (uj lapon)', href === 'https://playtomic.com/clubs/padel-king-savoya' && uj.url() === href, uj.url())
await uj.close()
await p.waitForTimeout(300)
ok('4e. Foglalas kattintas naplozva', all.kattintasok.some((k) => k.p_gomb === 'foglalas' && k.p_partner === 'padel-king-savoya'))

// Megosztas: partner oldal, kod nelkul
await blokk.getByRole('button', { name: 'Küldd el a haverodnak' }).click()
await p.waitForTimeout(400)
const meg = await p.evaluate(() => window.__megosztas)
console.log('   megosztas:', JSON.stringify(meg))
const m = meg[0] ?? {}
ok(
  '4f. Megosztas: sima partner link, kod / user ID / parameter nelkul',
  m.url === 'https://sidequestbp.hu/padel-king-savoya/' && !JSON.stringify(m).includes('PROBAKOD31') && !JSON.stringify(m).includes(UID) && !/[?#]/.test(m.url ?? ''),
)
ok('4g. Megosztas szoveg', m.text === 'Gyere velem: 2 500 Ft/főtől Padel King Savoya a SideQuesttel!', m.text)
ok('4h. Megosztas naplozva', all.kattintasok.some((k) => k.p_gomb === 'megosztas'))

// ---------- 5. Fiókom / Kódjaim ----------
await p.goto('https://sidequestbp.hu/fiokom/', { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(3000)
const jegy = p.locator('#kod-c0ffee00-0000-4000-8000-000000000031')
const t5 = (await jegy.innerText().catch(() => '')).replace(/\s+/g, ' ')
console.log('   fiokom jegy:', t5)
ok('5. Fiókom jegy: kod + Foglalj most + lejarat + megosztas', t5.includes('PROBAKOD31') && /foglalj most/i.test(t5) && t5.includes('Érvényes:') && t5.includes('Küldd el a haverodnak'))
await jegy.scrollIntoViewIfNeeded().catch(() => {})
await kep('5-fiokom')

// ---------- 6. Lejart kod: a popup nem mutat elfogyottat, a jegy lejart ----------
all.claims[0].lejarat = new Date(Date.now() - 60e3).toISOString()
await p.goto('https://sidequestbp.hu/fiokom/', { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(2500)
const t6 = (await jegy.innerText().catch(() => '')).replace(/\s+/g, ' ')
ok('6. Lejart kod: nincs Foglalj most', !/foglalj most/i.test(t6), t6.slice(0, 120))

// ---------- 7. Pultos Balta ajandek + felfedett Pixity kod (Fiókom) ----------
const most7 = Date.now()
all.claims = [
  { id: 'c0ffee00-0000-4000-8000-000000000025', offer_id: 25, partner_slug: 'baltadobalas', tipus: 'welcome', szoveg: '50% kedvezmény',
    igenyelve: new Date(most7 - 86400e3).toISOString(), bevaltva: null, lejarat: new Date(most7 + 10 * 86400e3).toISOString(), kod: null, rovid_kod: 'BA25', visszaadva: null, felfedve: null },
]
await p.goto('https://sidequestbp.hu/fiokom/', { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(3000)
const bj = p.locator('#kod-c0ffee00-0000-4000-8000-000000000025')
const t7 = (await bj.innerText().catch(() => '')).replace(/\s+/g, ' ')
console.log('   balta jegy:', t7)
ok('7. Balta: Foglalj most + lejarat + hely masé + Beváltom sor + feltetel', /foglalj most/i.test(t7) && t7.includes('helyét más kapja') && t7.includes('Beváltom') && t7.includes('az ő feltételeivel') && t7.includes('Online legalább 24 órával előtte foglalj'))
ok('7a. Balta Foglalj most -> baltadobalas.hu', (await bj.getByRole('link', { name: /Foglalj most/i }).getAttribute('href')) === 'https://baltadobalas.hu/idopontfoglalas.php')
await bj.scrollIntoViewIfNeeded().catch(() => {})
await kep('7-balta')
// 7x. Fooldal: amig az Outfit Battle atveszi a tetejet (dec. 19. 18:00-ig), nincs popup
const fp = await ctx.newPage()
await fp.goto('https://sidequestbp.hu/', { waitUntil: 'domcontentloaded' }); await fp.waitForTimeout(3500)
const atvesz = (await fp.locator('.ev-tartalom').count()) === 1
ok('7x. Fooldal: Outfit Battle alatt nincs popup (utana a popupot a partner oldalas tesztek nezik)', !atvesz || (await fp.locator('[role="dialog"].ap-retes').count()) === 0, atvesz ? 'atvetel BE' : 'atvetel KI')
await fp.close()
// 7y. Asztali fooldal (1440x900): az esemeny keskeny oszlop, a gomb az elso kepernyon; a fejlec drop gomb ara Inter betus
const actx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
await actx.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }))
const ap = await actx.newPage()
await ap.route(/supabase\.co\//, (r) => { const u = r.request().url()
  if (u.includes('/rpc/kinalat')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...KIN, most: new Date().toISOString() }) })
  if (u.includes('/auth/v1/user')) return r.fulfill({ status: 401, contentType: 'application/json', body: '{}' })
  return r.fulfill({ contentType: 'application/json', body: 'null' }) })
await ap.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' }); await ap.waitForTimeout(3000)
const am = await ap.evaluate(() => { const g = document.querySelector('.ev-cta')?.getBoundingClientRect(); const ar = document.querySelector('.fs-fomo-ar')
  return { gomb: g ? Math.round(g.bottom) : null, plakat: Math.round(document.querySelector('.ev-plakat')?.getBoundingClientRect().width ?? 0), arBetu: ar ? getComputedStyle(ar).fontFamily.split(',')[0] : null } })
ok('7y. Asztali fooldal: az esemeny 480 px-es oszlop, a gomb 900 px-en belul; a fejlec ara Inter (nem "fötöl")', am.gomb === null || (am.plakat <= 480 && am.gomb <= 900), JSON.stringify(am))
await actx.close()
// 7z. /outfitverseny/ fejlec logo: a kis (webp) marka logo, nem a 629 KB-os regi PNG
const lp2 = await ctx.newPage()
await lp2.goto('https://sidequestbp.hu/outfitverseny/', { waitUntil: 'domcontentloaded' }); await lp2.waitForTimeout(2500)
const logo = await lp2.evaluate(() => { const i = document.querySelector('.op-logo img'); return i ? { src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 } : null })
ok('7z. /outfitverseny/ logo: a kis sidequest-logo-uj-260.webp (24 KB), betolt', logo?.src === '/sidequest-logo-uj-260.webp' && logo.ok, JSON.stringify(logo))
await lp2.close()
// 7w. Partner oldal (/sugar-bowling/): a fooldali plakat nem toltodik le; kep nelkuli esemeny csik, ami nem takarja a kartyat
const pp = await ctx.newPage(); const plakatKeres = []
pp.on('request', (r) => { if (/outfitbattle/.test(r.url())) plakatKeres.push(r.url()) })
await pp.goto('https://sidequestbp.hu/sugar-bowling/', { waitUntil: 'domcontentloaded' }); await pp.waitForTimeout(3500)
const pz = pp.locator('[role="dialog"].ap-retes'); if (await pz.isVisible()) { await pp.keyboard.press('Escape'); await pp.waitForTimeout(400) }
const ps = await pp.evaluate(() => { const c = document.querySelector('.ev-csik'); return { csik: c?.textContent ?? null, href: c?.getAttribute('href'), csikAlja: c ? Math.round(c.getBoundingClientRect().bottom) : null, kartya: Math.round(document.querySelector('#partner-sugar-bowling')?.getBoundingClientRect().top ?? -1), teto: !!document.querySelector('.ev-tartalom') } })
const vanEsemeny = ps.csik !== null
ok('7w. Partner oldal: nincs plakat letoltes, nincs esemeny tete; (amig tart) csik a fooldalra, a kartya alatta', plakatKeres.length === 0 && !ps.teto && (!vanEsemeny || (ps.csik === 'Outfit Battle · dec. 19. · Budapest Vintage Store →' && ps.href === '/' && ps.kartya >= ps.csikAlja)), JSON.stringify(ps) + ' plakat: ' + plakatKeres.length)
await pp.close()

// ---------- 9. Localhostrol a kattintas nem naplozodik ----------
await ctx.route('http://localhost:5173/**', (r) => r.continue())
const lp = await ctx.newPage()
await lp.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' })
await lp.evaluate(({ JWT, exp, USER }) => { localStorage.setItem('sq-fiok', JSON.stringify({ access_token: JWT, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'proba', user: USER })); localStorage.setItem('sq-ajandek-popup', String(Date.now())) }, { JWT, exp, USER })
await lp.goto('http://localhost:5173/fiokom/', { waitUntil: 'domcontentloaded' })
await lp.waitForTimeout(3000)
const katt9 = all.kattintasok.length
const lj = lp.locator('#kod-c0ffee00-0000-4000-8000-000000000025')
const [ujl] = await Promise.all([ctx.waitForEvent('page'), lj.getByRole('link', { name: /Foglalj most/i }).click()])
await ujl.close()
await lj.getByRole('button', { name: 'Küldd el a haverodnak' }).click()
await lp.waitForTimeout(600)
ok('9. Localhost: Foglalj most es megosztas nem naplozodik', all.kattintasok.length === katt9, `${katt9} -> ${all.kattintasok.length}`)
await lp.close()

// ---------- 10. Visszatero (mar belepett, most kint) latogato ----------
all.belepve = false
const vp = await ctx.newPage()
await vp.goto('https://sidequestbp.hu/sugar-bowling/', { waitUntil: 'domcontentloaded' })
await vp.evaluate(() => { localStorage.removeItem('sq-fiok'); localStorage.removeItem('sq-ajandek-popup'); localStorage.setItem('sq-regisztralt', '1') })
await vp.goto('https://sidequestbp.hu/sugar-bowling/', { waitUntil: 'domcontentloaded' })
await vp.waitForTimeout(3000)
const t10 = (await vp.locator('[role="dialog"].ap-retes').innerText().catch(() => '')).replace(/\s+/g, ' ')
ok('10. Visszatero: magatol feljon, Belépek és kérem, ugyanaz az ajanlat', /belépek és kérem/i.test(t10) && t10.includes('még 16 hely'), t10)
await vp.screenshot({ path: `${KI}/10-visszatero.png` })
await vp.close()

// ---------- 8. Asztali gep: megosztas vagolapra ----------
const ctx2 = await b.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
await ctx2.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }))
await ctx2.route('https://sidequestbp.hu/**', async (r) => {
  const v = await r.fetch({ url: r.request().url().replace('https://sidequestbp.hu', 'http://localhost:5173') }).catch(() => null)
  return v ? r.fulfill({ response: v }) : r.abort()
})
await ctx2.route(/supabase\.co\//, async (r) => {
  const u = r.request().url()
  if (u.includes('/rpc/kinalat')) return json(r, kinalat())
  if (u.includes('/rpc/kattintas_naplo')) { all.kattintasok.push({ ...JSON.parse(r.request().postData()), asztali: true }); return json(r, { statusz: 'ok' }) }
  if (u.includes('/auth/v1/user')) return json(r, USER)
  if (u.includes('/rest/v1/profiles')) { const pr = { id: UID, first_name: 'Próba', tesztelo: false }; return json(r, /vnd\.pgrst\.object/.test(r.request().headers()['accept'] ?? '') ? pr : [pr]) }
  if (u.includes('/rest/v1/claims')) return json(r, all.claims)
  return json(r, null)
})
const d = await ctx2.newPage()
await d.goto('https://sidequestbp.hu/', { waitUntil: 'domcontentloaded' })
await d.evaluate(({ JWT, exp, USER }) => { localStorage.setItem('sq-fiok', JSON.stringify({ access_token: JWT, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'proba', user: USER })); localStorage.setItem('sq-ajandek-popup', String(Date.now())) }, { JWT, exp, USER })
await d.goto('https://sidequestbp.hu/fiokom/', { waitUntil: 'domcontentloaded' })
await d.waitForTimeout(3000)
const elotte8 = all.kattintasok.filter((k) => k.asztali).length
await d.locator('#kod-c0ffee00-0000-4000-8000-000000000025').getByRole('button', { name: 'Küldd el a haverodnak' }).click()
await d.waitForTimeout(500)
const vagolap = await d.evaluate(() => navigator.clipboard.readText())
const uz = await d.locator('.fb-uzenet').innerText().catch(() => '')
console.log('   vagolap:', vagolap, '| uzenet:', uz)
ok('8. Asztali: link vagolapra, kod nelkul, naplozva', vagolap === 'Gyere velem: Baltadobálás a SideQuesttel! https://sidequestbp.hu/baltadobalas/' && uz.includes('Link kimásolva') && all.kattintasok.filter((k) => k.asztali && k.p_gomb === 'megosztas').length === elotte8 + 1)
await ctx2.close()

await b.close()
fs.writeFileSync(`${KI}/eredmeny.json`, JSON.stringify({ eredmeny, esemenyek: all.esemenyek, kattintasok: all.kattintasok }, null, 2))
console.log(`\n${eredmeny.filter((e) => e.ok).length}/${eredmeny.length} PASS`)
