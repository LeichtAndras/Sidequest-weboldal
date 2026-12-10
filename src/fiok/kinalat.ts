import { useEffect, useState, useSyncExternalStore } from 'react'
import { CIM, KULCS } from './kliens'
import { rejtettPartner, useElonezet } from './kapcsolo'

/**
 * Az aktiv ajanlatok (alap, welcome, drop) a szabad darabszammal, a
 * kovetkezo keretinditassal es a szerver idejevel. Kijelentkezve is kell,
 * ezert sima fetch megy, a Supabase konyvtar nelkul.
 *
 * Hogy mennyi a szabad darab, mindig a szerver szamolja (kinalat RPC).
 */
export type Ajanlat = {
  id: number
  tipus: 'alap' | 'welcome' | 'drop'
  partner_slug: string
  partner: string
  szoveg: string
  jelveny: string | null
  mod: 'helyszini' | 'online_kod'
  keret: number
  szabad: number
  /** Alap kedvezmeny: nincs keret, nem mutatunk darabszamot. */
  korlatlan?: boolean
  /**
   * Kozos online kod (pl. Pixity SIDEQUEST10): regisztracio nelkul is
   * kerheto. A kod maga nincs a kinalatban, csak a kereskor jon.
   */
  kozos?: boolean
  /** Ha most akcio van (pl. Baltadobalas 25%): az utolso napja, "2026-12-06". */
  akcio_ig?: string | null
  /** Feltetel a kartyan, pl. "Legfeljebb 6 fő foglalásonként." */
  feltetel?: string | null
  /** Beváltási ablak az igenyelt kodra (dropnal): ettol ... eddig. */
  bevalthato_tol?: string | null
  bevalthato_ig?: string | null
  /** Welcome: eddig valaszthato; utana "Lejárt"-kent szurke a listaban. */
  igenyelheto_ig?: string | null
  /** A keret osszesen ertendo (nem indul ujra a honap elejen). */
  keret_osszesen?: boolean
  napi_limit: number | null
  napok: number[] | null
  ervenyes_nap: number
  /**
   * Drop foglalas (2026-12-08): a felfedes utani napok. Ha meg van adva, az
   * igenyles csak foglal (ervenyes_nap napig), a kod felfedesig rejtve.
   */
  felfedes_nap?: number | null
  drop_kezdes: string | null
  drop_vege: string | null
  /**
   * Ismetelheto drop (pl. Padel King): ennyi ora varakozas a kod
   * hasznalata / lejarata utan, aztan ujra igenyelheto. Ures: fiokonkent egyszer.
   */
  varakozas_ora?: number | null
  /** A drop foglalasi modja (offers.foglalas): telefonos vagy kodos, lasd DropFoglalas.tsx. */
  foglalas?: FoglalasBeallitas | null
  /** Ma (budapesti nap) ennyi igenyles / beváltás volt (supabase/fomo.sql). */
  ma_igenyelt?: number
  utolso_igenyles: string | null
}

/** A drop foglalasi beallitasa egy helyen (offers.foglalas, supabase/indulas_ejfel.sql). */
export type FoglalasBeallitas = {
  mod: 'telefon' | 'kod'
  /** Telefonnal: a kiirt szam ("+36 30 012 1489") es a tel: cel ("+36300121489") */
  telefon?: string
  tel?: string
  /** Telefonnal: kicsiben a lepes alatt ("Mondd, hogy SideQuesttel jössz...") */
  mondd?: string
  /** Kiemelt megjegyzes es figyelmeztetes a lepesek folott */
  megjegyzes?: string
  figyelmeztetes?: string
  /** A megerosites kotelezo pipaja */
  pipa?: string
  /** Koddal: a foglalasi oldal, a gomb felirata es a lepes szovege */
  url?: string
  felirat?: string
  lepes?: string
}

export type Kinalat = {
  /** A szerver ideje a valasz pillanataban. */
  most: string
  /** A kovetkezo havi keret elso napja, pl. "2026-12-01". */
  uj_keret: string
  ajanlatok: Ajanlat[]
  /**
   * A szerver es a telefon orajanak kulonbsege ezredmasodpercben (kliens
   * szamolja). A drop visszaszamlaloja ehhez igazodik, nem a telefonhoz.
   */
  eltolas: number
}

let adat: Kinalat | null = null

/**
 * A mar betoltott kinalat, feliratkozas es letoltes nelkul (null, ha meg
 * nincs). Ott hasznald, ahol egy kattintashoz kell, es nem szabad miatta
 * Supabase-t hivni (pl. a regi rendszerben maradt kartya megosztas gombja).
 */
export const kinalatMost = (): Kinalat | null => adat
let folyamatban: Promise<void> | null = null
/** Az utolso sikeres letoltes ideje (Date.now()), 0: meg nem volt. */
let frissitve = 0
export const kinalatFrissIdeje = (): number => frissitve
const figyelok = new Set<() => void>()

/** Ujratolti a kinalatot. Hiba eseten a regi marad. */
export function kinalatFrissitese(): Promise<void> {
  if (folyamatban) return folyamatban
  const kuldve = Date.now()
  folyamatban = fetch(`${CIM}/rest/v1/rpc/kinalat`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: '{}',
  })
    .then((valasz) => (valasz.ok ? (valasz.json() as Promise<Kinalat>) : null))
    .catch(() => null)
    .then((uj) => {
      if (uj && Array.isArray(uj.ajanlatok)) {
        // A halozati ido felet hozzaadjuk, igy a szerver ideje pontos marad
        const megjott = Date.now()
        // A teszt ajandek (PROBA Helyszíni) ne latsszon az ajandekok kozott,
        // akkor sem, ha az adatbazisban meg aktiv (supabase/bevaltas_extra.sql 4.)
        const ajanlatok = uj.ajanlatok.filter((a) => !(a.tipus === 'welcome' && a.partner_slug.startsWith('proba-')))
        adat = { ...uj, ajanlatok, eltolas: Date.parse(uj.most) - (kuldve + megjott) / 2 }
        frissitve = megjott
        figyelok.forEach((f) => f())
      }
    })
    .finally(() => {
      folyamatban = null
    })
  return folyamatban
}

/**
 * Idoszakos kinalat frissites (elo keszlet): egyetlen kozos, 30 mp-es
 * idozito, akarhany elem kéri. Csak amig a ful latszik; rejtett fulnel
 * szunetel, es amikor ujra latszik, azonnal frissit. Igenyles / beváltás
 * utan a fiok.ts muveletei amugy is azonnal frissitenek.
 */
const FRISSITES_MS = 30_000
let frissitoDb = 0
let frissitoIdo: number | undefined

function frissitoInditasa() {
  window.clearInterval(frissitoIdo)
  frissitoIdo = undefined
  if (frissitoDb > 0 && document.visibilityState === 'visible') {
    frissitoIdo = window.setInterval(() => void kinalatFrissitese(), FRISSITES_MS)
  }
}

function lathatosagValtas() {
  if (frissitoDb > 0 && document.visibilityState === 'visible') void kinalatFrissitese()
  frissitoInditasa()
}

export function useKinalatFrissites(aktiv: boolean) {
  useEffect(() => {
    if (!aktiv) return
    frissitoDb++
    if (frissitoDb === 1) {
      document.addEventListener('visibilitychange', lathatosagValtas)
      frissitoInditasa()
    }
    return () => {
      frissitoDb--
      if (frissitoDb === 0) {
        document.removeEventListener('visibilitychange', lathatosagValtas)
        frissitoInditasa()
      }
    }
  }, [aktiv])
}

function feliratkozas(f: () => void) {
  figyelok.add(f)
  if (adat === null) void kinalatFrissitese()
  return () => figyelok.delete(f)
}

/** A rejtett partnerek (partners.json "rejtett") ajanlatai nelkul, ugyanazzal az objektummal, ha nincs mit kivenni. */
let szurtForras: Kinalat | null = null
let szurt: Kinalat | null = null
function rejtettNelkul(k: Kinalat | null): Kinalat | null {
  if (!k) return k
  if (k !== szurtForras) {
    szurtForras = k
    const ajanlatok = k.ajanlatok.filter((a) => !rejtettPartner(a.partner_slug) && !felvaltott(a, k.ajanlatok))
    szurt = ajanlatok.length === k.ajanlatok.length ? k : { ...k, ajanlatok }
  }
  return szurt
}

/**
 * Felvaltott drop: ugyanannal a partnernel egy ujabb drop ott indult, ahol
 * ez lezarult (pl. a Padel King telefonos dropja -> Playtomic kodos drop).
 * A regi a nyilvanos helyeken (drop oldal, fejlec, Mai drop, popup) nem
 * latszik; a meglevo igenylesei a Fiókomban igen (useTeljesKinalat).
 */
function felvaltott(a: Ajanlat, mind: Ajanlat[]): boolean {
  if (a.tipus !== 'drop' || !a.drop_vege) return false
  const vege = Date.parse(a.drop_vege)
  return mind.some(
    (b) => b.id !== a.id && b.tipus === 'drop' && b.partner_slug === a.partner_slug && b.drop_kezdes !== null && Date.parse(b.drop_kezdes) >= vege,
  )
}

/**
 * A teljes kinalat (a felvaltott dropokkal), a Fiókom igenyleseihez: a regi
 * igenyles a sajat ajanlatanak szabalyait (pl. telefonos foglalas) mutatja.
 */
export function useTeljesKinalat(): Kinalat | null {
  const elonezet = useElonezet()
  const k = useSyncExternalStore(
    feliratkozas,
    () => adat,
    () => null,
  )
  if (!k || elonezet) return k
  return k.ajanlatok.some((a) => rejtettPartner(a.partner_slug)) ? { ...k, ajanlatok: k.ajanlatok.filter((a) => !rejtettPartner(a.partner_slug)) } : k
}

/**
 * Null, amig nincs betoltve. A szerveren is null. A rejtett partnerek
 * ajanlatai (pl. a Padel King drop elesites elott) csak elonezetben vannak
 * benne, igy a drop oldal, a fejlec es a kiemelt hely sem mutatja oket.
 */
export function useKinalat(): Kinalat | null {
  const elonezet = useElonezet()
  const k = useSyncExternalStore(
    feliratkozas,
    () => adat,
    () => null,
  )
  return elonezet ? k : rejtettNelkul(k)
}

/** A partner aktiv alap ajanlata, ha van. */
export function alapAjanlat(k: Kinalat | null, slug: string): Ajanlat | null {
  return k?.ajanlatok.find((a) => a.tipus === 'alap' && a.partner_slug === slug) ?? null
}

/** A partner welcome ajanlata (elfogyva is), pl. a Magic Rooms kartyajahoz. */
export function partnerAjandek(k: Kinalat | null, slug: string): Ajanlat | null {
  return k?.ajanlatok.find((a) => a.tipus === 'welcome' && a.partner_slug === slug) ?? null
}

/** A partner welcome ajanlata, ha van meg belole szabad darab. */
export function welcomeAjanlat(k: Kinalat | null, slug: string): Ajanlat | null {
  return k?.ajanlatok.find((a) => a.tipus === 'welcome' && a.partner_slug === slug && a.szabad > 0) ?? null
}

const HONAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'long' })

/** "december 1-jén": a kovetkezo havi keret indulasa. */
export const ujKeretNap = (k: Kinalat) => `${HONAP.format(new Date(`${k.uj_keret}T12:00:00Z`))} 1-jén`

/**
 * A szamlalo szovege a hely kartyajan. Az alap kedvezmeny korlatlan: nincs
 * szamlalo (null). Csak online partnernel fogyhat ki, ha nincs szabad kod.
 * Welcome-nal es dropnal a darabszam: "Még X db", 0-nal "Elfogyott".
 */
export function keretSzoveg(a: Ajanlat, k: Kinalat): string | null {
  if (a.tipus === 'alap') return a.szabad > 0 ? null : 'Most nincs szabad kód, nézz vissza később'
  if (a.szabad > 0) return `Még ${a.szabad} db`
  return a.tipus === 'drop' ? 'Elfogyott' : `Elfogyott · Új keret ${ujKeretNap(k)}`
}

const NAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric' })

/** "november 17" alak, a vegso pont nelkul, hogy moge johessen a "-ig". */
export const hataridoNap = (iso: string) => NAP.format(new Date(iso)).replace(/\.$/, '')

/**
 * A szerver szerinti most, masodpercenkent frissulve. Csak a bongeszoben
 * ketyeg; kikapcsolt ketyegesnel (aktiv = false) egyszer szamol.
 */
export function useSzerverIdo(eltolas: number, aktiv = true): number {
  const [most, setMost] = useState(() => Date.now() + eltolas)
  useEffect(() => {
    setMost(Date.now() + eltolas)
    if (!aktiv) return
    const ido = window.setInterval(() => setMost(Date.now() + eltolas), 1000)
    return () => window.clearInterval(ido)
  }, [eltolas, aktiv])
  return most
}

export type DropAllapot = 'kozelgo' | 'elo' | 'lezart'

/** Kozelgo (meg nem indult), elo, vagy lezart (vege van, vagy elfogyott). */
export function dropAllapot(a: Ajanlat, most: number): DropAllapot {
  if (most < Date.parse(a.drop_kezdes!)) return 'kozelgo'
  if (most >= Date.parse(a.drop_vege!) || a.szabad < 1) return 'lezart'
  return 'elo'
}

/** "Elfogyott 4 perc alatt" (utolso igenyles minusz kezdes), vagy "Lezárult". */
export function dropZaroSzoveg(a: Ajanlat): string {
  // Hosszan futo (ismetelheto) dropnal az ido nem mond semmit: csak "Elfogyott"
  if (a.varakozas_ora && a.szabad < 1) return 'Elfogyott'
  if (a.szabad > 0 || !a.utolso_igenyles) return 'Lezárult'
  const mp = Math.max(1, Math.round((Date.parse(a.utolso_igenyles) - Date.parse(a.drop_kezdes!)) / 1000))
  return mp < 60 ? `Elfogyott ${mp} másodperc alatt` : `Elfogyott ${Math.round(mp / 60)} perc alatt`
}

const INDULAS = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** "csütörtök, november 12. 19:30" alak (a hu-HU alapbol a nap nevet a datum moge tenne). */
export function dropIndulas(a: Ajanlat): string {
  const r = Object.fromEntries(INDULAS.formatToParts(new Date(a.drop_kezdes!)).map((p) => [p.type, p.value]))
  return `${r.weekday}, ${r.month} ${r.day}. ${r.hour}:${r.minute}`
}

/** A kovetkezo elo, vagy ha nincs, a legkozelebbi kozelgo drop. */
export function kiemeltDrop(k: Kinalat | null, most: number): Ajanlat | null {
  const dropok = (k?.ajanlatok ?? []).filter((a) => a.tipus === 'drop')
  const elo = dropok.find((a) => dropAllapot(a, most) === 'elo')
  if (elo) return elo
  return (
    dropok
      .filter((a) => dropAllapot(a, most) === 'kozelgo')
      .sort((x, y) => Date.parse(x.drop_kezdes!) - Date.parse(y.drop_kezdes!))[0] ?? null
  )
}

/**
 * Idoszakos akcio az alap kedvezmenyen (pl. Baltadobalas 25% dec. 6-ig):
 * "25% a hét bármelyik napján, december 6-ig." Csak amig tart; a szerver
 * mar az aktualis szoveget es jelvenyt kuldi, ez csak a hatarido.
 */
export function akcioSzoveg(a: Pick<Ajanlat, 'akcio_ig' | 'jelveny' | 'napok'>): string | null {
  if (!a.akcio_ig || !a.jelveny) return null
  const minden = !a.napok || a.napok.length === 0 || a.napok.length >= 7
  return `${a.jelveny}${minden ? ' a hét bármelyik napján' : ''}, ${hataridoNap(`${a.akcio_ig}T12:00:00Z`)}-ig.`
}

/**
 * Egy udvozlo ajandek allapota a listaban. Az ajandek sosem tunik el:
 * elfogyva vagy lejarva szurken marad.
 *   szabad:    valaszthato
 *   elfogyott: nincs tobb darab
 *   lejart:    vege a valaszthato idoszaknak (de maradt darab)
 */
export function ajandekAllapot(
  a: Pick<Ajanlat, 'szabad' | 'igenyelheto_ig'>,
  most: number,
): 'szabad' | 'elfogyott' | 'lejart' {
  if (a.szabad < 1) return 'elfogyott'
  if (a.igenyelheto_ig && Date.parse(a.igenyelheto_ig) < most) return 'lejart'
  return 'szabad'
}
