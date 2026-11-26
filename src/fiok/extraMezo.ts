import type { BevaltasExtra } from './fiok'

/**
 * A beváltás plusz mezoje (partners.json extraField): letszam vagy
 * vegosszeg. Itt a formazas es a helyi tarolas: az 5 percen belul
 * ujranyitott kodkepernyon is latsszon, akkor is, ha a szerver (meg) nem
 * adja vissza.
 */

export const LETSZAM_MIN = 1
export const LETSZAM_MAX = 30
export const LETSZAM_ALAP = 2
/** A vegosszeg felso hatara (Ft), elgepeles ellen. */
export const AR_MAX = 9_999_999

const SZAM = new Intl.NumberFormat('hu-HU')

/** 12500 -> "12 500" (sima szokozzel, hogy a beviteli mezoben is jol mozogjon). */
export const ezresek = (n: number) => SZAM.format(n).replace(/\s/g, ' ')

/** A kodkepernyo nagy felirata: "4 FŐ" / "12 500 Ft". */
export const extraFelirat = (e: BevaltasExtra) => (e.tipus === 'letszam' ? `${e.ertek} FŐ` : `${ezresek(e.ertek)} Ft`)

const KULCS = 'sq-bevaltas-extra'

export function extraMentese(id: string, extra: BevaltasExtra) {
  try {
    const t = JSON.parse(localStorage.getItem(KULCS) ?? '{}') as Record<string, BevaltasExtra & { ido: number }>
    // Csak a friss beváltások kellenek (a kepernyo 5 percig el)
    for (const [k, v] of Object.entries(t)) if (Date.now() - v.ido > 24 * 3600 * 1000) delete t[k]
    t[id] = { ...extra, ido: Date.now() }
    localStorage.setItem(KULCS, JSON.stringify(t))
  } catch {
    // Tarolo nelkul az ujranyitott kepernyon nem latszik, a beváltás attol meg jo
  }
}

export function extraOlvasasa(id: string): BevaltasExtra | null {
  try {
    const v = (JSON.parse(localStorage.getItem(KULCS) ?? '{}') as Record<string, BevaltasExtra>)[id]
    return v ? { tipus: v.tipus, ertek: v.ertek } : null
  } catch {
    return null
  }
}
