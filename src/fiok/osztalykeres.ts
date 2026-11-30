import { CIM, KULCS } from './kliens'

/**
 * Osztalyprogram-keres bekuldese (/osztalyprogram/), belepes nelkul. Sima
 * fetch a Supabase konyvtar nelkul. A szerver ellenoriz (kotelezo mezok,
 * csalimezo, korlat), es o kuldi tovabb (Apps Script: e-mail Andrisnak es a
 * tanarnak, Sheet: Osztálykérések). Lasd supabase/osztalyprogram.sql.
 */
export type OsztalyKeres = {
  iskola_osztaly: string
  tanar_nev: string
  email: string
  telefon: string
  helyek: string[]
  letszam: string
  idopontok: { datum: string; ido: string }[]
  megjegyzes: string
  suli: string | null
  /** Csalimezo: ember nem latja, robot kitolti */
  weboldal: string
}

export type BekuldesEredmeny = 'ok' | 'tul_sok' | 'hibas_adat' | 'hiba'

export async function osztalyKeresBekuldese(adat: OsztalyKeres): Promise<BekuldesEredmeny> {
  if (!CIM || !KULCS) return 'hiba'
  try {
    const valasz = await fetch(`${CIM}/rest/v1/rpc/osztalykeres_bekuldes`, {
      method: 'POST',
      headers: { apikey: KULCS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_adat: adat }),
    })
    if (!valasz.ok) return 'hiba'
    const statusz = ((await valasz.json()) as { statusz?: string } | null)?.statusz
    return statusz === 'ok' || statusz === 'tul_sok' || statusz === 'hibas_adat' ? statusz : 'hiba'
  } catch {
    return 'hiba'
  }
}
