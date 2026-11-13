import { CIM, KULCS } from './kliens'

/**
 * Funnel esemenyek a Supabase-be (funnel_esemenyek tabla), szemelyes adat
 * nelkul: csak az esemeny neve, az idot a szerver irja. A kliens csak a ket
 * kijelentkezett lepest kuldi; a regisztracio befejezeset, az ajandek
 * valasztasat es az elso beváltást a szerver triggerei irjak.
 *
 * Sima fetch, a Supabase konyvtar nelkul, hogy kijelentkezett latogatonal
 * se kelljen betolteni. Hiba eseten csendben elmarad.
 */
export type KliensEsemeny = 'popup_shown' | 'registration_started'

let popupMarVolt = false

export function funnelEsemeny(esemeny: KliensEsemeny) {
  // A popup egy oldalbetoltesen belul egyszer szamit (a popup es a
  // belepo lap egymas utan ne duplazzon)
  if (esemeny === 'popup_shown') {
    if (popupMarVolt) return
    popupMarVolt = true
  }
  if (!CIM || !KULCS) return
  void fetch(`${CIM}/rest/v1/rpc/esemeny_rogzitese`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_esemeny: esemeny }),
    keepalive: true,
  }).catch(() => {})
}
