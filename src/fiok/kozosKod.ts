import { hataridoNap, type Ajanlat } from './kinalat'

/**
 * Kozos kodos ajanlat (pl. Pixity SIDEQUEST40): a hely 7 napig (ervenyes_nap)
 * a tied, ennyi idod van megnezni a kodot. Ha megnezted, a kod a partner
 * valodi hataridejeig (bevalthato_ig) jo, es a szerver a lejaratot is erre
 * allitja (supabase/pixity_lejarat.sql). Felfedes utan csak a masodik resz.
 * Null, ha nem kozos kodos, vagy nincs partnerhatarido: ott marad a regi szoveg.
 */
export function kozosKodSzoveg(a: Pick<Ajanlat, 'kozos' | 'ervenyes_nap' | 'bevalthato_ig'> | null | undefined, felfedve: boolean): string | null {
  if (!a?.kozos || !a.bevalthato_ig) return null
  const masodik = `Ha megnézted, ${hataridoNap(a.bevalthato_ig)}-ig foglalhatsz vele.`
  return felfedve ? masodik : `${a.ervenyes_nap} napod van megnézni a kódot, utána a helyed felszabadul. ${masodik}`
}
