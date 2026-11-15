import { useSyncExternalStore } from 'react'
import { CIM, KULCS } from './kliens'

/**
 * A kiemelt hely adatai (supabase/kiemeles.sql, kiemeles() RPC): a most
 * kiemelt dropok (id es ablak) es a Mai Quest extrak partnerenkent.
 * Kijelentkezve is kell, ezert sima fetch. Ha az RPC nem el (meg nincs
 * lefuttatva) vagy hiba van, ures adatot adunk: akkor a regi Mai Quest
 * forgatas marad, kiemelt drop nelkul.
 */
export type MaiExtra = {
  slug: string
  /** A napi TELJES kedvezmeny, pl. 15 (a sima helyett). */
  szazalek: number | null
  /** Pl. "+1 ingyen ital". */
  szoveg: string | null
}

export type Kiemeles = {
  dropok: { id: number; featured_from: string; featured_until: string }[]
  extrak: MaiExtra[]
  /**
   * A mai (budapesti nap) Mai Quest extraval, a szerver dontese
   * (supabase/mai_quest.sql). Ezt valtja be a szerver is, ezert a kartya
   * csak ezt mutatja. Hianyzik vagy null: nincs extras Mai Quest ma.
   */
  mai_quest?: MaiExtra | null
}

const URES: Kiemeles = { dropok: [], extrak: [], mai_quest: null }

let adat: Kiemeles | null = null
let fut = false
const figyelok = new Set<() => void>()

/** Ujratoltes, pl. ejfelkor, amikor uj nap es uj Mai Quest jon. */
export function kiemelesFrissitese() {
  betoltes()
}

function betoltes() {
  if (fut) return
  fut = true
  fetch(`${CIM}/rest/v1/rpc/kiemeles`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: '{}',
  })
    .then((v) => (v.ok ? (v.json() as Promise<Kiemeles>) : null))
    .catch(() => null)
    .then((uj) => {
      adat = uj && Array.isArray(uj.dropok) && Array.isArray(uj.extrak) ? uj : URES
      figyelok.forEach((f) => f())
    })
    .finally(() => {
      fut = false
    })
}

function feliratkozas(f: () => void) {
  figyelok.add(f)
  if (adat === null) betoltes()
  return () => figyelok.delete(f)
}

/** Null, amig nincs betoltve. A szerveren is null. */
export function useKiemeles(): Kiemeles | null {
  return useSyncExternalStore(
    feliratkozas,
    () => adat,
    () => null,
  )
}

/**
 * A mai Mai Quest szovege egy helyre, ha ez a hely az, kulonben null.
 * Ugyanaz a forma, amit a szerver rogzit: "15% kedvezmény · Mai Quest ·
 * +1 ingyen ital". Ha csak szoveges az extra, az alap szoveg marad elol.
 */
export function maiQuestSzoveg(k: Kiemeles | null, slug: string, alapSzoveg: string): string | null {
  const mq = k?.mai_quest
  if (!mq || mq.slug !== slug) return null
  const fo = mq.szazalek ? `${mq.szazalek}% kedvezmény` : alapSzoveg
  return `${fo} · Mai Quest${mq.szoveg ? ` · ${mq.szoveg}` : ''}`
}
