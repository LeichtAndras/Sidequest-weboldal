import { useSyncExternalStore } from 'react'

/**
 * A regisztracios popup kezi megnyitasa (Regisztráció gomb, drop "Regisztrálj
 * és megszerzem" gombja, fejlec drop gomb, Mai Drop). A popup maga az
 * AjandekPopup; ez csak azt mondja meg, hogy nyiljon, es miert (drop id).
 *
 * A drop cel (sessionStorage, csak ezen a fulon): regisztracio vagy belepes
 * utan a /drop/ oldalon ennel a dropnal magatol nyilik az igenyles
 * megerositese.
 */
type Allapot = { nyitva: boolean; drop: number | null }
let allapot: Allapot = { nyitva: false, drop: null }
const figyelok = new Set<() => void>()
const beallit = (uj: Allapot) => {
  allapot = uj
  figyelok.forEach((f) => f())
}

export function regPopupNyitasa(drop: number | null = null) {
  if (drop !== null) dropCelMentese(drop)
  beallit({ nyitva: true, drop })
}

export function regPopupBezarasa() {
  beallit({ nyitva: false, drop: null })
}

export function useRegPopup(): Allapot {
  return useSyncExternalStore(
    (f) => {
      figyelok.add(f)
      return () => figyelok.delete(f)
    },
    () => allapot,
    () => allapot,
  )
}

const CEL = 'sq-drop-cel'

export function dropCelMentese(id: number) {
  try {
    sessionStorage.setItem(CEL, String(id))
  } catch {
    // Tarolo nelkul a regisztracio utan nem nyilik magatol a megerosites
  }
}

export function dropCelOlvasasa(): number | null {
  try {
    const v = Number(sessionStorage.getItem(CEL))
    return Number.isFinite(v) && v !== 0 ? v : null
  } catch {
    return null
  }
}

export function dropCelTorlese() {
  try {
    sessionStorage.removeItem(CEL)
  } catch {
    // nincs mit torolni
  }
}
