import partnersData from '../data/partners.json'
import type { Partner } from '../types'
import { partnerSorrend } from '../partner'
import { ajandekAllapot, type Ajanlat } from './kinalat'
import { fomoElemek, hatarido } from './fomo'
import { dropSzazalek, szazalek } from '../components/fiok/AjandekKartya'

const partnerek = new Map((partnersData as Partner[]).map((p) => [p.slug, p]))

/**
 * A regisztracios popup egyetlen ajanlata (2026-12-07).
 *
 * Jeloltek: a most valaszthato udvozlo ajandekok es az elo dropok, ha van
 * szabad darab (a szerver szabad szama, > 0). Kimarad a PROBA, a rejtett
 * partner es a felvaltott drop (ezeket a useKinalat mar kiveszi).
 *
 * Sorrend: a legnagyobb szazalek (a jelvenybol, Padelnel is a 25%), aztan a
 * kevesebb szabad hely, a korabbi hatarido, vegul a partnerek sorrendje.
 */
export function popupJeloltek(ajanlatok: Ajanlat[], most: number): Ajanlat[] {
  const dropok = fomoElemek(ajanlatok, most)
    .filter((e) => e.fajta === 'drop' && !e.elfogyott)
    .map((e) => e.ajanlat)
  const ajandekok = ajanlatok.filter((a) => a.tipus === 'welcome' && ajandekAllapot(a, most) === 'szabad')
  return [...ajandekok, ...dropok]
    .filter((a) => a.szabad > 0 && !/^proba/i.test(a.partner_slug) && !/^PROBA/i.test(a.partner))
    .sort(
      (x, y) =>
        (szazalek(y) ?? -1) - (szazalek(x) ?? -1) ||
        x.szabad - y.szabad ||
        (hatarido(x) ?? Infinity) - (hatarido(y) ?? Infinity) ||
        partnerSorrend(x.partner_slug) - partnerSorrend(y.partner_slug),
    )
}

export type PopupSzovegek = {
  /** A rendes ar athuzva (csak a fejenkenti ar mellett), pl. "3 250 Ft/fő" */
  regiAr: string | null
  /** A kiemelt ar: "2 500 Ft/főtől"; fejenkenti ar nelkul a kedvezmeny, pl. "−50%" */
  ar: string | null
  /** "Padel King Savoya · még 17 hely" */
  sor: string
  /** "Fizetett partnerség" jeloles (partners.json fizetoPartner) */
  fizetett: boolean
}

/**
 * A popup szovegei (2026-12-07, masodik valtozat): csak ar, hely, keszlet.
 * A feltetelek (idosav, varakozas, ervenyesseg, az ar alapja) az igenylesi
 * lepesen vannak (DropTetel / DropOldal), az igenyles gomb elott.
 */
export function popupSzovegek(a: Ajanlat): PopupSzovegek {
  const p = partnerek.get(a.partner_slug)
  const sz = dropSzazalek(a)
  const fejenkenti = p?.perPersonNote?.trim() || null
  const ar = fejenkenti ?? (sz !== null ? `−${sz}%` : null)
  return {
    regiAr: fejenkenti ? p?.perPersonRegular?.trim() || null : null,
    ar,
    sor: `${a.partner} · még ${a.szabad} hely`,
    fizetett: p?.fizetoPartner === true,
  }
}
