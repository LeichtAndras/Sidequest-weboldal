import { CIM, KULCS } from './kliens'

/**
 * Kattintasnaplo az online kodos es kozlemenyes helyeknel (Pixity, Rage
 * Room, Magic Rooms): a Masolas es a Foglalás gomb. A szerver a
 * kattintas_naplo RPC-vel menti: csak partner, gomb es ido, szemelyes adat
 * (user ID) nelkul (lasd supabase/bevaltas_extra.sql). A user semmit nem lat
 * belole, hiba eseten csendben elmarad.
 *
 * Sima fetch az anon kulccsal, a Supabase konyvtar nelkul, hogy
 * kijelentkezett latogatonal se kelljen betolteni.
 */
export type KattintasGomb = 'masolas' | 'foglalas'

export function kattintasNaplo(partner: string, gomb: KattintasGomb) {
  if (!CIM || !KULCS) return
  void fetch(`${CIM}/rest/v1/rpc/kattintas_naplo`, {
    method: 'POST',
    headers: { apikey: KULCS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_partner: partner, p_gomb: gomb }),
    // A Foglalás uj lapot nyit: a keres akkor is menjen el
    keepalive: true,
  }).catch(() => {})
}
