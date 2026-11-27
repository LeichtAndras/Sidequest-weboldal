import { useEffect } from 'react'
import partnersData from '../data/partners.json'
import { elesVan } from '../eles'
import type { Partner } from '../types'
import { useElonezet } from './kapcsolo'
import { kinalatFrissitese, type Ajanlat } from './kinalat'

/**
 * FOMO elemek (keszlet es ido szalag, LIMITÁLT jelveny, ELFOGYOTT pecset,
 * "Ma már X-en igényelték", Mai Drop valtas, fejlec drop gomb). Csak valodi
 * adatbol: a keszlet a szerver szabad darabszama (a teljes darabszam soha),
 * az ido a valodi hatarido. Kamu szam vagy kamu visszaszamlalas nincs.
 *
 * Kapcsolo: az elesitesig (src/eles.ts, 2026-11-28 00:00 Budapest) csak
 * elonezetben latszik (?uj=1 a fejlesztoi szerveren, az eles oldalon
 * tesztelonek), utana mindenkinek.
 */
export const FOMO_ELES = elesVan()

export function useFomo(): boolean {
  const elonezet = useElonezet()
  return FOMO_ELES || elonezet
}

const NAP = 86400e3
const ket = (n: number) => String(n).padStart(2, '0')

/** "51:12:09" (ora:perc:mp, az ora 24 folott is). */
export function oraPercMp(ms: number): string {
  const mp = Math.max(0, Math.ceil(ms / 1000))
  return `${ket(Math.floor(mp / 3600))}:${ket(Math.floor((mp % 3600) / 60))}:${ket(mp % 60)}`
}

/** Budapesti naptari nap, "2026-11-27". */
function bpNap(ms: number): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(ms)
}

/** A budapesti ido eltolasa UTC-hez kepest percben (telen 60, nyaron 120). */
function bpEltolas(ms: number): number {
  const nev = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', timeZoneName: 'shortOffset' })
    .formatToParts(ms)
    .find((p) => p.type === 'timeZoneName')?.value
  const t = nev?.match(/GMT([+-])(\d+)(?::(\d+))?/)
  if (!t) return 60
  return (t[1] === '-' ? -1 : 1) * (Number(t[2]) * 60 + Number(t[3] ?? 0))
}

/** Egy budapesti nap ("2026-12-06") utolso masodperce, ezredmasodpercben. */
export function bpNapVege(nap: string): number {
  const utc = Date.parse(`${nap}T23:59:59Z`)
  return utc - bpEltolas(utc) * 60000
}

/** Hany naptari nap van hatra a hatarido napjaig (budapesti napok). */
export function naptariNapok(hatarido: number, most: number): number {
  return Math.round((Date.parse(`${bpNap(hatarido)}T12:00:00Z`) - Date.parse(`${bpNap(most)}T12:00:00Z`)) / NAP)
}

export type IdoSzalag = {
  /** "CSAK MÉG 9 NAPIG", "MÉG", "MA LEJÁR!" */
  szoveg: string
  /** 72 oran belul: ora:perc:mp visszaszamlalas */
  ora: string | null
  /** Utolso 24 ora: pulzal */
  surgos: boolean
}

/**
 * Az ido szalag a hataridobol: 72 ora felett "CSAK MÉG X NAPIG", alatta
 * ora:perc:mp visszaszamlalas, az utolso 24 oraban "MA LEJÁR!". Egy honapnal
 * messzebbi hataridonel (pl. Padel King, jan. 15.) nincs ido szalag.
 */
export function idoSzalag(hatarido: number | null, most: number): IdoSzalag | null {
  if (hatarido === null) return null
  const ms = hatarido - most
  if (ms <= 0 || ms > 31 * NAP) return null
  if (ms > 72 * 3600e3) return { szoveg: `Csak még ${naptariNapok(hatarido, most)} napig`, ora: null, surgos: false }
  if (ms > 24 * 3600e3) return { szoveg: 'Még', ora: oraPercMp(ms), surgos: false }
  return { szoveg: 'Ma lejár!', ora: oraPercMp(ms), surgos: true }
}

/**
 * Az ajanlat hatarideje a FOMO-hoz: akcios alap kedvezmenynel az akcio
 * utolso napjanak vege, dropnal a drop vege, ajandeknal a valaszthatosag
 * vege. Null: nincs (pl. a sima alap kedvezmeny).
 */
export function hatarido(a: Ajanlat): number | null {
  if (a.tipus === 'alap') return a.akcio_ig ? bpNapVege(a.akcio_ig) : null
  if (a.tipus === 'drop') return a.drop_vege ? Date.parse(a.drop_vege) : null
  return a.igenyelheto_ig ? Date.parse(a.igenyelheto_ig) : null
}

/** A keszlet szintje: 10-tol normal, alatta keves (piros, pulzal), 3-tol utolso. */
export function keszletSzint(n: number): 'normal' | 'keves' | 'utolso' | 'elfogyott' {
  if (n < 1) return 'elfogyott'
  if (n <= 3) return 'utolso'
  if (n < 10) return 'keves'
  return 'normal'
}

/** "MÁR CSAK 20 DB", "MÁR CSAK 7 DB!", "UTOLSÓ 3!" (az /ajandek/ oldalon "MARADT"). */
export function keszletSzoveg(n: number, egyseg: 'db' | 'maradt' = 'db'): string {
  const szint = keszletSzint(n)
  if (szint === 'elfogyott') return 'Elfogyott'
  if (szint === 'utolso') return `Utolsó ${n}!`
  const vege = egyseg === 'db' ? 'db' : 'maradt'
  return `Már csak ${n} ${vege}${szint === 'keves' ? '!' : ''}`
}

/**
 * A szam utan a "-an / -en" rag (hárman, négyen, hatan, tízen, húszan,
 * százan, ezren), hogy "Ma már 3-an / 4-en igényelték" helyes legyen.
 */
export function anEn(n: number): string {
  if (n % 1000 === 0 && n > 0) return 'en'
  if (n % 100 === 0 && n > 0) return 'an'
  const egyes = n % 10
  if (egyes !== 0) return [3, 6, 8].includes(egyes) ? 'an' : 'en'
  const tizes = Math.floor(n / 10) % 10
  return [2, 3, 6, 8].includes(tizes) ? 'an' : 'en'
}

/** "Ma már 4-en igényelték", csak 3-tol es csak valodi adatbol. */
export function maIgenyeltSzoveg(a: Pick<Ajanlat, 'ma_igenyelt' | 'tipus'>): string | null {
  const n = a.ma_igenyelt ?? 0
  if (n < 3) return null
  return a.tipus === 'alap' ? `Ma már ${n}-${anEn(n)} beváltották` : `Ma már ${n}-${anEn(n)} igényelték`
}

/**
 * Elo keszlet: amig van FOMO elem az oldalon, a kinalat 30 mp-enkent
 * frissul. Egy kozos idozito, akarhany elem kerul ki.
 */
let figyelok = 0
let idozito: number | undefined
export function useKeszletFrissites(aktiv: boolean) {
  useEffect(() => {
    if (!aktiv) return
    figyelok++
    if (figyelok === 1) idozito = window.setInterval(() => void kinalatFrissitese(), 30000)
    return () => {
      figyelok--
      if (figyelok === 0) window.clearInterval(idozito)
    }
  }, [aktiv])
}

/** A partner rovid neve a fejlec gombjahoz: "PADEL", "BALTA". */
export function rovidNev(slug: string, nev: string): string {
  const kezi: Record<string, string> = { 'padel-king-savoya': 'Padel', baltadobalas: 'Balta' }
  return kezi[slug] ?? nev.split(/\s+/)[0]
}

/** Az uj rendszerben bekapcsolt partnerek (az akcios alap csak naluk drop). */
const UJ_PARTNER = new Set((partnersData as Partner[]).filter((p) => p.ujBevaltas === true).map((p) => p.slug))

export type FomoElem = {
  ajanlat: Ajanlat
  /** drop: valodi drop (keszlettel); akcio: idoszakos alap kedvezmeny (pl. Balta 25%) */
  fajta: 'drop' | 'akcio'
  elfogyott: boolean
  /** A FOMO hatarido (ezredmasodperc), null: nincs */
  ig: number | null
}

/**
 * A most futo "dropok" a Mai Drophoz, a fejlec gombhoz es a /drop/ oldalhoz:
 * az elo dropok (az elfogyottak a vegen) es az akcios alap kedvezmenyek (pl.
 * Baltadobálás 25% dec. 6-ig). Elol a hamarabb lejaro.
 */
export function fomoElemek(ajanlatok: Ajanlat[], most: number): FomoElem[] {
  const elemek: FomoElem[] = []
  for (const a of ajanlatok) {
    if (a.tipus === 'alap' && a.akcio_ig && a.mod === 'helyszini' && UJ_PARTNER.has(a.partner_slug)) {
      elemek.push({ ajanlat: a, fajta: 'akcio', elfogyott: false, ig: hatarido(a) })
    } else if (
      a.tipus === 'drop' &&
      a.drop_kezdes &&
      a.drop_vege &&
      most >= Date.parse(a.drop_kezdes) &&
      most < Date.parse(a.drop_vege)
    ) {
      elemek.push({ ajanlat: a, fajta: 'drop', elfogyott: a.szabad < 1, ig: hatarido(a) })
    }
  }
  return elemek.sort(
    (x, y) => Number(x.elfogyott) - Number(y.elfogyott) || (x.ig ?? Infinity) - (y.ig ?? Infinity),
  )
}

const NAP_ROVID = ['', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V']

/** "P-Szo-V" a beváltási napokbol (gondolatjel nelkul); minden nap: null. */
export function napokRovid(napok: number[] | null): string | null {
  if (!napok || napok.length === 0 || napok.length >= 7) return null
  return [...napok].sort((a, b) => a - b).map((n) => NAP_ROVID[n]).join('-')
}

const LATOTT = 'sq-latott-ajandekok'

/** A mar latott (az /ajandek/ oldalon megnyitott) ajandekok azonositoi. */
export function latottAjandekok(): Set<number> {
  try {
    return new Set((JSON.parse(localStorage.getItem(LATOTT) ?? '[]') as number[]).filter(Number.isFinite))
  } catch {
    return new Set()
  }
}

/** Az /ajandek/ oldal megnyitasakor: a mostani ajandekok mind latottak. */
export function ajandekokLatva(idk: number[]) {
  try {
    const mind = latottAjandekok()
    idk.forEach((id) => mind.add(id))
    localStorage.setItem(LATOTT, JSON.stringify([...mind]))
  } catch {
    // Tarolo nelkul legfeljebb a piros potty marad
  }
}

const REGISZTRALT = 'sq-regisztralt'

/** Ebben a bongeszoben mar volt belepve (regisztralt): a regisztracios popup nem jon fel. */
export function regisztraltMar(): boolean {
  try {
    return localStorage.getItem(REGISZTRALT) === '1'
  } catch {
    return false
  }
}

export function regisztraltJelolese() {
  try {
    localStorage.setItem(REGISZTRALT, '1')
  } catch {
    // Tarolo nelkul legfeljebb ujra feljon
  }
}
