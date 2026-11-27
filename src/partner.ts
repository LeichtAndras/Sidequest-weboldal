import partnersData from './data/partners.json'
import type { Partner } from './types'

/** Ennyi napig szamit ujnak egy partner a felvetel datumatol. */
export const UJ_NAPOK = 30

/**
 * Uj-e a partner. Ures vagy ertelmezhetetlen datum eseten nem.
 * A jovobe datalt felvetel is ujnak szamit, igy elore fel lehet venni.
 */
export function ujPartner(partner: Partner, most: number = Date.now()) {
  const nyers = partner.addedDate?.trim()
  if (!nyers) return false

  const datum = Date.parse(nyers)
  if (Number.isNaN(datum)) return false

  const eltelt = (most - datum) / 86_400_000
  return eltelt <= UJ_NAPOK
}

/**
 * Foglalos hely-e a bemutato "Hogyan" lepeseihez: elobb foglalni kell
 * (booking "kotelezo"), vagy ajanlott, de konkret foglalasi tudnivaloval
 * (bookingNote, pl. Baltadobálás: "Online legalább 24 órával előtte…"), vagy
 * sajat foglalasi lepessel (foglalasLepes, pl. Sugár Bowling).
 * Ilyenkor ket lepes van (foglalas, aztan Beváltom), kulonben egy.
 */
export function foglalos(partner: Partner) {
  return (
    partner.booking === 'kotelezo' ||
    (partner.booking === 'ajanlott' && Boolean(partner.bookingNote?.trim() || partner.foglalasLepes?.trim()))
  )
}

const SORREND = new Map((partnersData as Partner[]).map((p) => [p.slug, p.sorrend ?? Number.MAX_SAFE_INTEGER]))

/** A partner helye a listakban (partners.json "sorrend"); ismeretlen hely a vegere. */
export const partnerSorrend = (slug: string) => SORREND.get(slug) ?? Number.MAX_SAFE_INTEGER

/** Rendezes a "sorrend" szam szerint (stabil: azonos vagy hianyzo szamnal marad az eredeti sorrend). */
export const sorrendSzerint = (a: Pick<Partner, 'slug'>, b: Pick<Partner, 'slug'>) =>
  partnerSorrend(a.slug) - partnerSorrend(b.slug)
