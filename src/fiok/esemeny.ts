import { useEffect, useState } from 'react'
import ESEMENY from '../data/esemeny-outfitverseny.json'
import { useElonezet } from './kapcsolo'
import { CIM, KULCS } from './kliens'
import { FiokHiba, sbKliens } from './fiok'

/**
 * Esemenyek es elojelentkezes (2026-12-10, supabase/esemenyek.sql).
 *
 * Az allapot kijelentkezve sima fetch-csel jon (anon kulcs, a Supabase
 * konyvtar nelkul, hogy a hirdetesbol erkezo elso betoltes gyors maradjon);
 * belepve a kliensen at, mert akkor a sajat jelentkezes is kell.
 */
export type EsemenyAllapot = {
  statusz: 'ok'
  /** A szerver ideje (a visszaszamlalo ehhez igazodik). */
  most: string
  slug: string
  nev: string
  kezdes: string
  vege: string
  /** "Már X-en jelentkeztek": csak a kuszob felett, kulonben null. */
  db: number | null
  jelentkezett: boolean
}

export async function esemenyAllapot(slug: string, belepve: boolean): Promise<EsemenyAllapot | null> {
  try {
    if (belepve) {
      const sb = await sbKliens()
      const { data, error } = await sb.rpc('esemeny_allapot', { p_slug: slug })
      if (error) return null
      return (data as { statusz?: string })?.statusz === 'ok' ? (data as EsemenyAllapot) : null
    }
    if (!CIM || !KULCS) return null
    const v = await fetch(`${CIM}/rest/v1/rpc/esemeny_allapot`, {
      method: 'POST',
      headers: { apikey: KULCS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
    })
    if (!v.ok) return null
    const data = (await v.json()) as { statusz?: string }
    return data?.statusz === 'ok' ? (data as EsemenyAllapot) : null
  } catch {
    return null
  }
}

/**
 * Honnan jott (UTM es hivatkozo): az oldal betoltesekor olvassuk ki a cimbol,
 * es csak memoriaban tartjuk. A belepes ugyanazon az oldalon, ujratoltes
 * nelkul megy, igy bongeszo tarolo nem kell hozza.
 */
export type Forras = Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'utm_term' | 'hivatkozo', string>>

let forras: Forras | null = null

export function forrasRogzitese(): Forras {
  if (forras) return forras
  const f: Forras = {}
  try {
    const q = new URLSearchParams(window.location.search)
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const) {
      const v = q.get(k)?.trim()
      if (v) f[k] = v.slice(0, 200)
    }
    // Csak kulso hivatkozo, domain es utvonal (lekerdezes nelkul)
    if (document.referrer) {
      const r = new URL(document.referrer)
      if (r.host !== window.location.host) f.hivatkozo = `${r.host}${r.pathname}`.slice(0, 300)
    }
  } catch {
    // Hibas cim vagy hivatkozo: forras nelkul megy tovabb
  }
  forras = f
  return f
}

const JELENTKEZES_UZENET: Record<string, string> = {
  nincs_belepve: 'Lépj be, és már jelentkezhetsz is.',
  nincs_profil: 'Előbb add meg a keresztneved.',
  nincs_esemeny: 'Ezt az eseményt nem találjuk.',
  lezarult: 'Az esemény már véget ért.',
}

export async function esemenyJelentkezes(slug: string): Promise<{ db: number | null }> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('esemeny_jelentkezes', { p_slug: slug, p_forras: forrasRogzitese() })
  if (error) throw new FiokHiba('Nem sikerült a jelentkezés. Próbáld újra.')
  const v = data as { statusz?: string; db?: number | null }
  if (v?.statusz !== 'ok') throw new FiokHiba(JELENTKEZES_UZENET[v?.statusz ?? ''] ?? 'Nem sikerült a jelentkezés. Próbáld újra.')
  return { db: v.db ?? null }
}

export async function esemenyLemondas(slug: string) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('esemeny_lemondas', { p_slug: slug })
  if (error || (data as { statusz?: string })?.statusz !== 'ok') throw new FiokHiba('Nem sikerült lemondani. Próbáld újra.')
}

export type EsemenyJelentkezo = {
  keresztnev: string | null
  email: string | null
  letrehozva: string
  ujra: string | null
  lemondva: string | null
  tesztelo: boolean
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_content: string | null
  utm_term: string | null
  hivatkozo: string | null
}

export type EsemenyJelentkezok =
  | { statusz: 'nem_admin' }
  | {
      statusz: 'ok'
      esemeny: { slug: string; nev: string; kezdes: string; vege: string; szamlalo_kuszob: number } | null
      aktiv: number
      lista: EsemenyJelentkezo[]
    }

/** Admin: a jelentkezok listaja (belepteto lista, CSV). */
export async function esemenyJelentkezok(slug: string): Promise<EsemenyJelentkezok> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('esemeny_jelentkezok', { p_slug: slug })
  if (error) throw new FiokHiba('Nem sikerült betölteni. Próbáld újra.')
  return data as EsemenyJelentkezok
}

/** Az esemeny szakasza a szerver ideje szerint. */
export type EsemenySzakasz = 'elotte' | 'zajlik' | 'vege'
export function esemenySzakasz(kezdes: number, vege: number, most: number): EsemenySzakasz {
  if (most < kezdes) return 'elotte'
  if (most < vege) return 'zajlik'
  return 'vege'
}

const ATVETEL_VEGE = Date.parse(ESEMENY.vege)

/**
 * Atveszi-e az esemeny a fooldal tetejet (2026-12-10): a kapcsolo
 * (esemeny-outfitverseny.json "fooldalBlokk") be van kapcsolva, vagy
 * elonezet (?uj=1 / tesztelo), es meg nincs vege (dec. 19. 18:00). A vege
 * pillanataban magatol visszaall, akkor is, ha az oldal nyitva van.
 * Elorendereleskor (nincs ido) a kapcsolo dont; a lejart elorenderelt
 * oldalt a <head> kis szkriptje rejti el (generate-partner-pages.mjs).
 */
export function useEsemenyAtvetel(): boolean {
  const elonezet = useElonezet()
  const [lejart, setLejart] = useState(false)
  useEffect(() => {
    const hatra = ATVETEL_VEGE - Date.now()
    if (hatra <= 0) {
      setLejart(true)
      return
    }
    // setTimeout legfeljebb ~24,8 napot var; ennel messzebbre nem kell
    if (hatra > 2 ** 31 - 1) return
    const ido = window.setTimeout(() => setLejart(true), hatra)
    return () => window.clearTimeout(ido)
  }, [])
  return (ESEMENY.fooldalBlokk || elonezet) && !lejart
}
