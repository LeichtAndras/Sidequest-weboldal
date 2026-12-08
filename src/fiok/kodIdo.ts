import type { Igenyles } from './fiok'
import type { Ajanlat } from './kinalat'

/**
 * Foglalas, aztan felfedes (2026-12-08, supabase/padel_felfedes.sql): drop
 * egyedi online koddal, ahol az ajanlaton be van allitva a felfedes ideje
 * (felfedes_nap). Igenyleskor a kod le van foglalva, de az igenylesben nincs
 * benne (claims.kod ures, kod_foglalva igaz); felfedeskor kerul bele, uj
 * lejarattal. Az udvozlo ajandekok es a kozos kodok nem igy mukodnek.
 */

/** Van-e az igenyleshez online kod (mar felfedve, vagy meg csak lefoglalva). */
export const vanOnlineKod = (c: Pick<Igenyles, 'kod' | 'kod_foglalva'>) => c.kod !== null || c.kod_foglalva === true

/** Lefoglalt, meg fel nem fedett kod (a kod meg nincs az igenylesben). */
export const rejtettFoglalas = (c: Pick<Igenyles, 'kod' | 'kod_foglalva' | 'felfedve'>) =>
  c.kod_foglalva === true && !c.felfedve && c.kod === null

const NAP_MS = 86400e3
const ROVID = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' })

/** "dec. 15" (budapesti ido; a "-ig" a hivonal) */
export const rovidNap = (ms: number | string) => ROVID.format(typeof ms === 'string' ? new Date(ms) : new Date(ms)).replace(/\.$/, '')

/** Hany nap van hatra (megkezdett 24 orak), legalabb 0. */
export const hatraNapok = (lejarat: string, most: number) => Math.max(0, Math.ceil((Date.parse(lejarat) - most) / NAP_MS))

/**
 * A felfedett kod hatralevo ideje: "Még 5 napod van · Érvényes: dec. 15-ig";
 * 48 oran belul kiemelve: "Már csak 1 napod van!".
 */
export function kodHatraSzoveg(lejarat: string, most: number): { szoveg: string; surgos: boolean } {
  const ms = Date.parse(lejarat) - most
  if (ms < 48 * 3600e3) return { szoveg: 'Már csak 1 napod van!', surgos: true }
  return { szoveg: `Még ${hatraNapok(lejarat, most)} napod van · Érvényes: ${rovidNap(lejarat)}-ig`, surgos: false }
}

/** Fel nem fedett foglalas: "Még 4 napig a tiéd a hely. Fedd fel a kódot, ha megvan az időpont." */
export function foglalasHatraSzoveg(lejarat: string, most: number): string {
  return `Még ${hatraNapok(lejarat, most)} napig a tiéd a hely. Fedd fel a kódot, ha megvan az időpont.`
}

/** Felfedes utan meddig lesz ervenyes: most + felfedes_nap, legkesobb a beváltási ablak vege. */
export function felfedesUtaniLejarat(a: Pick<Ajanlat, 'felfedes_nap' | 'ervenyes_nap' | 'bevalthato_ig'> | null | undefined, most: number): number {
  const napok = a?.felfedes_nap ?? a?.ervenyes_nap ?? 0
  const vege = most + napok * NAP_MS
  const ablak = a?.bevalthato_ig ? Date.parse(a.bevalthato_ig) : Infinity
  return Math.min(vege, ablak)
}

/** A felfedes megerositese: "Felfedés után 8 napod lesz felhasználni (dec. 15-ig). A felfedett kód nem adható vissza." */
export function felfedesKerdes(a: Pick<Ajanlat, 'felfedes_nap' | 'ervenyes_nap' | 'bevalthato_ig'> | null | undefined, most: number): string {
  const napok = a?.felfedes_nap ?? a?.ervenyes_nap ?? 0
  return `Felfedés után ${napok} napod lesz felhasználni (${rovidNap(felfedesUtaniLejarat(a, most))}-ig). A felfedett kód nem adható vissza.`
}
