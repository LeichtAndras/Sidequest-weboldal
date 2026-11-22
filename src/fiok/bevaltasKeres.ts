import { useEffect } from 'react'
import { legnagyobbSzazalek } from '../components/fiok/AjandekKartya'
import { anonimKerese, bevaltasKerese, regisztracioNyitasa, type AktivBevaltas } from './fiok'
import { funnelEsemeny } from './funnel'
import { alapAjanlat, type Kinalat } from './kinalat'
import { visszaMentese, visszaTorlese } from './vissza'

/** A legnagyobb meg valaszthato ajandek %, a regisztracios szoveghez. */
export const ajandekMax = (k: Kinalat | null) =>
  legnagyobbSzazalek((k?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome'))

/**
 * Az alap kedvezmeny belepes nelkul is beváltható (16 even aluliak is):
 * helyszini partnernel mindig, online partnernel csak kozos koddal (Pixity).
 * Kodbankos online partnernel (egyedi kodok) belepes kell.
 */
export function belepesNelkulMehet(slug: string, k: Kinalat | null): boolean {
  const a = alapAjanlat(k, slug)
  return a !== null && (a.mod === 'helyszini' || a.kozos === true)
}

const ELUTASITVA = 'sq-reg-most-nem'

/** Ezen a latogataskor mar elutasitotta a regisztraciot ("Most nem" vagy bezarta a lapot). */
export function elutasitotta(): boolean {
  try {
    return sessionStorage.getItem(ELUTASITVA) === '1'
  } catch {
    return false
  }
}

export function elutasitottaMost() {
  try {
    sessionStorage.setItem(ELUTASITVA, '1')
  } catch {
    // Tarolo nelkul legfeljebb ujra feljon a lap
  }
}

/**
 * Belepes nelkuli beváltás inditasa: ha a hely kartyaja az oldalon van,
 * ott nyilik a megerosites; kulonben a hely sajat oldalara megyunk.
 */
export function anonimFolytatas(slug: string) {
  visszaTorlese()
  if (document.getElementById(`partner-${slug}`)) {
    kartyaMutatasa(slug)
    anonimKerese(slug)
  } else {
    window.location.assign(`/${slug}/?bevaltas=1`)
  }
}

/**
 * Kijelentkezve a "Beváltom" gomb: regisztracios lap az ajandekkal, es
 * megjegyezzuk a helyet, hogy a regisztracio (es az ajandek valasztasa)
 * utan ide jojjon vissza, nyitott beváltás ablakkal. Az alap kedvezmeny
 * regisztracio nelkul is megy: a lapon "Regisztráció nélkül folytatom", es
 * ha ezen a latogataskor mar elutasitotta, a lap el is marad.
 */
export function regisztracioBevaltashoz(slug: string, k: Kinalat | null) {
  const mehet = belepesNelkulMehet(slug, k)
  if (mehet && elutasitotta()) {
    anonimFolytatas(slug)
    return
  }
  visszaMentese(slug)
  funnelEsemeny('popup_shown')
  regisztracioNyitasa(ajandekMax(k), mehet ? slug : null)
}

const ANONIM_KEPERNYO = 'sq-anon-kepernyo'

/** A belepes nelkuli aktiv kepernyo, hogy 5 percen belul ujranyithato legyen. */
export function anonimKepernyoMentese(slug: string, k: AktivBevaltas) {
  try {
    const t = JSON.parse(localStorage.getItem(ANONIM_KEPERNYO) ?? '{}') as Record<string, AktivBevaltas>
    t[slug] = k
    localStorage.setItem(ANONIM_KEPERNYO, JSON.stringify(t))
  } catch {
    // Tarolo nelkul nem nyithato ujra, de a kepernyo most latszik
  }
}

export function anonimKepernyo(slug: string): AktivBevaltas | null {
  try {
    const k = (JSON.parse(localStorage.getItem(ANONIM_KEPERNYO) ?? '{}') as Record<string, AktivBevaltas>)[slug]
    return k && k.lejarat > Date.now() ? k : null
  } catch {
    return null
  }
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
