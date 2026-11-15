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
}

const URES: Kiemeles = { dropok: [], extrak: [] }

let adat: Kiemeles | null = null
let fut = false
const figyelok = new Set<() => void>()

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
