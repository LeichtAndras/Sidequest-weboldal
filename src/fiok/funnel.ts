import { CIM, KULCS } from './kliens'

/**
 * Funnel esemenyek a Supabase-be (funnel_esemenyek tabla), szemelyes adat
 * nelkul: csak az esemeny neve, az idot a szerver irja. A kliens csak a ket
 * kijelentkezett lepest kuldi; a regisztracio befejezeset, az ajandek
 * valasztasat es az elso beváltást a szerver triggerei irjak.
 *
 * Csak az eles oldalrol (sidequestbp.hu), automatizalt bongeszo es tesztelo
 * eszkoz nelkul; a popup munkamenetenkent egyszer.
 *
 * Sima fetch, a Supabase konyvtar nelkul, hogy kijelentkezett latogatonal
 * se kelljen betolteni. Hiba eseten csendben elmarad.
 */
export type KliensEsemeny = 'popup_shown' | 'registration_started'

let popupMarVolt = false

/** Csak az eles oldalrol (nem localhost, elonezet vagy mas cim). */
const ELES_HOST = 'sidequestbp.hu'

/** A popup bongeszo-munkamenetenkent egyszer szamit (ujratoltes, oldalvaltas sem duplaz). */
const POPUP_KULCS = 'sq-funnel-popup'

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

export function funnelEsemeny(esemeny: KliensEsemeny) {
  if (!CIM || !KULCS) return
  if (window.location.hostname !== ELES_HOST) return
  if (automata() || teszteloEszkoz()) return
  // A popup munkamenetenkent egyszer szamit (a popup es a belepo lap
  // egymas utan, ujratoltes vagy masik oldal se duplazzon)
  if (esemeny === 'popup_shown') {
    if (popupMarVolt) return
    popupMarVolt = true
    try {
      if (sessionStorage.getItem(POPUP_KULCS) === '1') return
      sessionStorage.setItem(POPUP_KULCS, '1')
    } catch {
      // Tarolo nelkul csak az oldalbetoltesen belul szamit egyszer
    }
  }
  void fetch(`${CIM}/rest/v1/rpc/esemeny_rogzitese`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_esemeny: esemeny }),
    keepalive: true,
  }).catch(() => {})
}
