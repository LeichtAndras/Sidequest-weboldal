import eles from './data/eles.json'

/**
 * Az automatikus elesites pillanata: 2026-11-28 00:00 Budapest (UTC-ben
 * 2026-11-27 23:00). Egy helyen allithato: src/data/eles.json.
 *
 *   - Az oldal verzioja (UJ_DESIGN_ELES): a HTML fejeben egy kis szkript
 *     donti el az elso rajzolas elott (scripts/ket-verzio.mjs): elotte a
 *     regi oldal, utana az uj; ?uj=1 elonezet.
 *   - Az uj oldalon belul: FOMO_ELES (src/fiok/fomo.ts) es a partnerek
 *     ujBevaltas kapcsoloi (src/fiok/kapcsolo.ts) csak ettol elnek; elotte
 *     csak elonezetben (tesztelo).
 *   - A szerver ugyanekkor nyit (public.eles_van()).
 *
 * Vesz-kapcsolo: az elesTol tavoli datumra, es push.
 */
export const ELES_TOL = Date.parse(eles.elesTol)

/**
 * Elt-e mar az elesites. Az eloreneneleskor (szerver, build) igaz, mert a
 * kesz HTML-t az uj verzio az elesites utan hasznalja; a bongeszoben az ora szerint.
 */
export function elesVan(): boolean {
  return typeof window === 'undefined' || Date.now() >= ELES_TOL
}
