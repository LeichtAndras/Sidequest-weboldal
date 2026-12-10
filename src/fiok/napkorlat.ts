import type { Ajanlat } from './kinalat'
import { honapNap } from './datum'
import mikorAdat from '../data/ajanlat-mikor.json'

/**
 * Napkorlatos ajanlatok (pl. a Baltadobalas drop: csak hetfotol csutortokig,
 * nov. 30. es dec. 3. kozott) szovegei, az ajanlat adataibol. Barmelyik
 * jovobeli drop ugyanezt kapja, ha van napok vagy beváltási ablak.
 * Gondolatjel nincs: a tartomany "... és ... között".
 */

const TOL = ['', 'hétfőtől', 'keddtől', 'szerdától', 'csütörtöktől', 'péntektől', 'szombattól', 'vasárnaptól']
const IG = ['', 'hétfőig', 'keddig', 'szerdáig', 'csütörtökig', 'péntekig', 'szombatig', 'vasárnapig']
const ON = ['', 'hétfőn', 'kedden', 'szerdán', 'csütörtökön', 'pénteken', 'szombaton', 'vasárnap']

const nagy = (s: string) => s.charAt(0).toLocaleUpperCase('hu-HU') + s.slice(1)

/** Felsorolas "a, b és c" alakban. */
function felsorol(t: string[]): string {
  return t.length <= 1 ? (t[0] ?? '') : `${t.slice(0, -1).join(', ')} és ${t[t.length - 1]}`
}

/** A het napjai, rendezve; ures vagy hianyzo lista: minden nap (null). */
function napok(a: Pick<Ajanlat, 'napok'>): number[] | null {
  if (!a.napok || a.napok.length === 0 || a.napok.length >= 7) return null
  return [...a.napok].sort((x, y) => x - y)
}

/** Van-e napkorlat vagy beváltási ablak (ilyenkor kell a megerosito lepes). */
export function vanKorlat(a: Pick<Ajanlat, 'napok' | 'bevalthato_tol'>): boolean {
  return napok(a) !== null || Boolean(a.bevalthato_tol)
}

/** "hétfőtől csütörtökig" (egymas utani napok) vagy "hétfőn és szerdán". */
function napResz(n: number[]): string {
  const egybefuggo = n.every((x, i) => i === 0 || x === n[i - 1] + 1)
  if (n.length === 1) return ON[n[0]]
  return egybefuggo ? `${TOL[n[0]]} ${IG[n[n.length - 1]]}` : felsorol(n.map((x) => ON[x]))
}

/** "Pénteken és hétvégén nem érvényes." a ki nem engedett napokbol. */
function kizartResz(n: number[]): string {
  const ki = [1, 2, 3, 4, 5, 6, 7].filter((x) => !n.includes(x))
  const hetvege = ki.includes(6) && ki.includes(7)
  const tobbi = ki.filter((x) => !(hetvege && (x === 6 || x === 7))).map((x) => ON[x])
  const reszek = [...tobbi, ...(hetvege ? ['hétvégén'] : [])]
  return reszek.length > 0 ? `${nagy(felsorol(reszek))} nem érvényes.` : ''
}

/** "nov. 30. és dec. 3. között" a beváltási ablakbol (ha van). */
function ablakResz(a: Pick<Ajanlat, 'bevalthato_tol' | 'bevalthato_ig'>): string | null {
  if (!a.bevalthato_tol) return null
  const tol = honapNap(Date.parse(a.bevalthato_tol))
  return a.bevalthato_ig ? `${tol} és ${honapNap(Date.parse(a.bevalthato_ig))} között` : `${tol} után`
}

type Korlatos = Pick<Ajanlat, 'napok' | 'bevalthato_tol' | 'bevalthato_ig'> & { id?: number; tipus?: string; partner_slug?: string }

/**
 * Kezzel megadott "mikor valthato be" szoveg (src/data/ajanlat-mikor.json),
 * ha a szamolt nem pontos (pl. Baltadobálás 50%: dec. 3-ig es dec. 7-10.,
 * kozte hetvege nelkul). Null: a szamolt szoveg marad.
 */
export function mikorFelulir(a: { id?: number; tipus?: string; partner_slug?: string } | null | undefined): string | null {
  if (!a) return null
  const adat = mikorAdat as Record<string, string>
  // Ajanlat id szerint, vagy (2026-12-11) tipus es partner szerint, pl. "welcome:magic-rooms"
  const t = (a.id !== undefined ? adat[String(a.id)] : undefined) ?? (a.tipus && a.partner_slug ? adat[`${a.tipus}:${a.partner_slug}`] : undefined)
  return t?.trim() || null
}

/** Mikor: "hétfőtől csütörtökig" / "nov. 30. és dec. 3. között". */
function mikor(a: Korlatos): string {
  const n = napok(a)
  return n ? napResz(n) : (ablakResz(a) ?? '')
}

/**
 * A kartyara es a megerositesre: "Csak hétfőtől csütörtökig váltható be
 * (nov. 30. és dec. 3. között). Pénteken és hétvégén nem érvényes."
 */
export function korlatMondat(a: Korlatos, eleje = 'Csak'): string {
  const felul = mikorFelulir(a)
  if (felul) return felul
  const n = napok(a)
  const ablak = ablakResz(a)
  if (!n) return `${eleje} ${ablak} váltható be.`
  return `${eleje} ${napResz(n)} váltható be${ablak ? ` (${ablak})` : ''}. ${kizartResz(n)}`.trim()
}

/** Egy mondatban, a tartomannyal: "Hétfőtől csütörtökig váltható be (nov. 30. és dec. 3. között)." */
export function korlatRovid(a: Korlatos): string {
  const felul = mikorFelulir(a)
  if (felul) return felul
  const n = napok(a)
  const ablak = ablakResz(a)
  const nap = n ? nagy(napResz(n)) : 'Csak'
  return `${nap} váltható be${ablak ? ` (${ablak})` : ''}.`
}

/** A kotelezo pipa szovege: "Értem, csak hétfőtől csütörtökig tudom beváltani." */
export const pipaSzoveg = (a: Korlatos) => `Értem, csak ${mikor(a)} tudom beváltani.`

/** Kódjaim sor: "Hétfőtől csütörtökig, nov. 30. és dec. 3. között" */
export function ervenyesNapok(a: Korlatos): string {
  const felul = mikorFelulir(a)
  if (felul) return felul.replace(/\.$/, '')
  const n = napok(a)
  const ablak = ablakResz(a)
  return nagy([n ? napResz(n) : null, ablak].filter(Boolean).join(', '))
}

/**
 * Most beváltható-e a pultnal (a szerver bevaltas_tilto() fuggvenyenek
 * tukre; a dontes a szervere, ez csak a gombot allitja):
 *   ok | elotte (az ablak elott) | ma_nem (rossz nap) | lejart
 */
export function bevalthatoMost(a: Korlatos, lejarat: string, most: number): 'ok' | 'elotte' | 'ma_nem' | 'lejart' {
  if (Date.parse(lejarat) <= most) return 'lejart'
  if (a.bevalthato_tol && most < Date.parse(a.bevalthato_tol)) return 'elotte'
  const n = napok(a)
  if (n) {
    const nev = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', weekday: 'short' }).format(most)
    const hetnap = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(nev)
    if (!n.includes(hetnap)) return 'ma_nem'
  }
  return 'ok'
}

/** A letiltott gomb felirata az ablak elott: "Hétfőtől váltható be". */
export function mikortolGomb(a: Korlatos): string {
  if (!a.bevalthato_tol) return 'Még nem váltható be'
  const nev = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', weekday: 'short' }).format(
    Date.parse(a.bevalthato_tol),
  )
  const hetnap = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(nev)
  return `${nagy(TOL[hetnap])} váltható be`
}

/**
 * A foglalasi tanacs napkorlatos ajandeknal: "Hétfőtől csütörtökig foglalj
 * időpontot, nov. 30. és dec. 3. között." (gondolatjel nelkul).
 */
export function foglalasMondat(a: Korlatos): string {
  const felul = mikorFelulir(a)
  // A pontos ablak a korlat sorban mar ott all (korlatMondat): itt nem ismeteljuk
  if (felul) return 'Foglalj időpontot.'
  const n = napok(a)
  const ablak = ablakResz(a)
  const mikorNap = n ? nagy(napResz(n)) : null
  if (mikorNap) return `${mikorNap} foglalj időpontot${ablak ? `, ${ablak}` : ''}.`
  return ablak ? `Foglalj időpontot ${ablak}.` : 'Foglalj időpontot.'
}
