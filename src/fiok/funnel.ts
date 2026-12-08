import { CIM, KULCS } from './kliens'

/**
 * Funnel esemenyek a Supabase-be (funnel_esemenyek tabla), szemelyes adat
 * nelkul: csak az esemeny neve, az idot a szerver irja. A kliens csak a ket
 * kijelentkezett lepest kuldi; a regisztracio befejezeset, az ajandek
 * valasztasat es az elso beváltást a szerver triggerei irjak.
 *
 * Csak az eles oldalrol (sidequestbp.hu), automatizalt bongeszo es tesztelo
 * eszkoz nelkul; a popup oldalbetoltesenkent egyszer (csak memoriaban, bongeszo
 * tarolo nelkul).
 *
 * Sima fetch, a Supabase konyvtar nelkul, hogy kijelentkezett latogatonal
 * se kelljen betolteni. Hiba eseten csendben elmarad.
 */
export type KliensEsemeny = 'popup_shown' | 'registration_started'

let popupMarVolt = false

/** Csak az eles oldalrol (nem localhost, elonezet vagy mas cim). */
const ELES_HOST = 'sidequestbp.hu'

/** Automatizalt bongeszo (Lighthouse, Playwright, headless Chrome): nem latogato. */
function automata(): boolean {
  if (navigator.webdriver) return true
  return /HeadlessChrome|Chrome-Lighthouse|Lighthouse/i.test(navigator.userAgent)
}

/**
 * Tesztelo eszkoz: itt mar belepett egy tesztelo fiok (sq-tesztelo), vagy az
 * elesites elotti elonezet (?uj=1, sq-uj) volt bekapcsolva. Innen nem megy
 * funnel esemeny, hogy a statisztika ne szamolja a tesztelest.
 */
function teszteloEszkoz(): boolean {
  try {
    return localStorage.getItem('sq-tesztelo') === '1' || localStorage.getItem('sq-uj') === '1'
  } catch {
    return false
  }
}

/** Belepett tesztelo fiok: az eszkoz megjelolese (fiok.ts hivja). */
export function teszteloEszkozJelolese() {
  try {
    localStorage.setItem('sq-tesztelo', '1')
  } catch {
    // Tarolo nelkul nem jelolheto
  }
}

/**
 * ajanlat: a popupban mutatott ajanlat azonositoja (offers.id), csak a
 * popup_shown-nal. Szemelyes adat ez sem.
 */
/** Meres mehet-e innen: csak az eles oldalrol, automata bongeszo es tesztelo eszkoz nelkul. */
export function meresMehet(): boolean {
  return window.location.hostname === ELES_HOST && !automata() && !teszteloEszkoz()
}

export function funnelEsemeny(esemeny: KliensEsemeny, ajanlat: number | null = null) {
  if (!CIM || !KULCS) return
  if (!meresMehet()) return
  // A popup oldalbetoltesenkent egyszer szamit (a popup es a belepo lap
  // egymas utan ne duplazzon). Bongeszo tarolo meresre nincs (2026-12-07).
  if (esemeny === 'popup_shown') {
    if (popupMarVolt) return
    popupMarVolt = true
  }
  void fetch(`${CIM}/rest/v1/rpc/esemeny_rogzitese`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: JSON.stringify(ajanlat !== null ? { p_esemeny: esemeny, p_ajanlat: ajanlat } : { p_esemeny: esemeny }),
    keepalive: true,
  }).catch(() => {})
}
