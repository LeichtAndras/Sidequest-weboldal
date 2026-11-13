import { useEffect } from 'react'
import { legnagyobbSzazalek } from '../components/fiok/AjandekKartya'
import { bevaltasKerese, regisztracioNyitasa } from './fiok'
import { funnelEsemeny } from './funnel'
import type { Kinalat } from './kinalat'
import { visszaMentese, visszaTorlese } from './vissza'

/** A legnagyobb meg valaszthato ajandek %, a regisztracios szoveghez. */
export const ajandekMax = (k: Kinalat | null) =>
  legnagyobbSzazalek((k?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome'))

/**
 * Kijelentkezve a "Beváltom" gomb: regisztracios lap az ajandekkal, es
 * megjegyezzuk a helyet, hogy a regisztracio (es az ajandek valasztasa)
 * utan ide jojjon vissza, nyitott beváltás ablakkal.
 */
export function regisztracioBevaltashoz(slug: string, k: Kinalat | null) {
  visszaMentese(slug)
  funnelEsemeny('popup_shown')
  regisztracioNyitasa(ajandekMax(k))
}

/** A regisztracios popupbol (nem egy helyrol) nincs visszaut. */
export const visszautNelkul = visszaTorlese

/**
 * A hely oldalan (/sugar-bowling/?bevaltas=1) a cimbol jon a keres: a
 * parametert levesszuk, hogy frissiteskor ne nyiljon ki ujra.
 */
export function useBevaltasCimbol(slug: string) {
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('bevaltas') !== '1') return
    if (window.location.pathname.replace(/\//g, '') !== slug) return
    p.delete('bevaltas')
    const q = p.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`)
    bevaltasKerese(slug)
  }, [slug])
}

/** A kartya a kepernyo kozepere, amikor kinyilik rajta a beváltás. */
export function kartyaMutatasa(slug: string) {
  document.getElementById(`partner-${slug}`)?.scrollIntoView({ block: 'center' })
}
