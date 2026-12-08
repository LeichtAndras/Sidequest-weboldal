import { CIM, KULCS } from './kliens'
import { meresMehet } from './funnel'

/**
 * Drop tolcser (2026-12-08, supabase/padel_felfedes.sql, drop_tolcser tabla):
 * lepesenkenti szamlalo, szemelyes adat nelkul (lepes, ajanlat, ido). A
 * bongeszo lepesei csak az eles oldalrol (sidequestbp.hu), automata bongeszo
 * es tesztelo eszkoz nelkul, mint a funnel. Az "igenyles kesz" es a "kod
 * felfedve" lepest a szerver irja.
 *
 * A "kartya latta" oldalbetoltesenkent egyszer szamit, bongeszo tarolo nelkul.
 */
export type DropLepes = 'kartya_latta' | 'igenylem' | 'belepes_indult' | 'belepes_kesz' | 'foglalj_most' | 'megosztas'

const latott = new Set<number>()

export function dropLepes(lepes: DropLepes, ajanlat: number | null | undefined) {
  if (ajanlat === null || ajanlat === undefined) return
  if (!CIM || !KULCS || !meresMehet()) return
  if (lepes === 'kartya_latta') {
    if (latott.has(ajanlat)) return
    latott.add(ajanlat)
  }
  void fetch(`${CIM}/rest/v1/rpc/drop_lepes`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_lepes: lepes, p_ajanlat: ajanlat }),
    keepalive: true,
  }).catch(() => {})
}
