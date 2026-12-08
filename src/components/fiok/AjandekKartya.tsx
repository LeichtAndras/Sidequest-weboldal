import type { CSSProperties, ReactNode } from 'react'
import partnersData from '../../data/partners.json'
import type { Partner } from '../../types'
import { ajandekAllapot, type Ajanlat } from '../../fiok/kinalat'
import { useFomo } from '../../fiok/fomo'
import { FomoPecset, KeszletSzalag, LimitaltJelveny } from './Fomo'

const partnerek = new Map((partnersData as Partner[]).map((p) => [p.slug, p]))

type KartyaAdat = Pick<Ajanlat, 'partner_slug' | 'partner' | 'szoveg' | 'jelveny' | 'keret' | 'szabad'>

/** A szazalek egy ajanlatbol (elobb a jelvenybol, aztan a szovegbol), pl. 40. */
export function szazalek(a: Pick<Ajanlat, 'jelveny' | 'szoveg'> | null): number | null {
  for (const forras of [a?.jelveny, a?.szoveg]) {
    const talalat = forras?.match(/(\d+)\s?%/)
    if (talalat) return Number(talalat[1])
  }
  return null
}

/** Ennel a helynel a drop szazalekos matricaja rejtve (partners.json hideDropBadge, pl. Padel King). */
export function dropMatricaRejtve(slug: string): boolean {
  return partnerek.get(slug)?.hideDropBadge === true
}

/** A drop szazaleka a matricahoz; null, ha a helynel rejtve van. */
export function dropSzazalek(a: Pick<Ajanlat, 'jelveny' | 'szoveg' | 'partner_slug'> | null): number | null {
  return a && dropMatricaRejtve(a.partner_slug) ? null : szazalek(a)
}

/** A fejenkenti ar rovid szovege (partners.json perPersonNote), pl. "2 500 Ft/főtől". */
export function fejenkentiAr(slug: string): string | null {
  return partnerek.get(slug)?.perPersonNote?.trim() || null
}

/** A rendes fejenkenti ar athuzva (partners.json perPersonRegular), pl. "3 250 Ft/fő". */
export function fejenkentiRendesAr(slug: string): string | null {
  return partnerek.get(slug)?.perPersonRegular?.trim() || null
}

/** A fejenkenti ar alapja (partners.json perPersonAlap). */
export function fejenkentiAlap(slug: string): string | null {
  return partnerek.get(slug)?.perPersonAlap?.trim() || null
}

/**
 * A matrica szinszabalya, egy helyen: a legnagyobb szazalek (a meg
 * valaszthatok kozul) pink, a tobbi vilagoskek.
 */
export function legnagyobbSzazalek(ajanlatok: Ajanlat[]): number | null {
  const most = Date.now()
  const szamok = ajanlatok
    .filter((a) => ajandekAllapot(a, most) === 'szabad')
    .map(szazalek)
    .filter((x): x is number => x !== null)
  return szamok.length > 0 ? Math.max(...szamok) : null
}

type Props = {
  ajanlat: KartyaAdat
  /** A legnagyobb szazalek a listaban: ennel a matrica pink. */
  max: number | null
  onClick?: () => void
  kijelolt?: boolean
  elfogyott?: boolean
  /**
   * A keszlet helyett ez a pirula all, pl. "Elfogyott", "Lejárt", "Visszaadtad"
   * vagy a valasztott ajandeknal "november 26-ig váltsd be".
   */
  alsoSor?: string
  /** Nem gomb, csak kep (pl. a megerosito lap tetejen). */
  statikus?: boolean
  disabled?: boolean
  /** A keszlet helyere sajat elem (pl. a /drop/ oldalon a keszlet es ido szalag). */
  alsoElem?: ReactNode
  /** LIMITÁLT jelveny statikus kartyan is (a /drop/ oldalon). */
  limitalt?: boolean
  /** A matricaban athuzott regi kedvezmeny (pl. Baltadobálás: "−10%"). */
  athuzott?: string | null
}

/**
 * Az udvozlo ajandek kartyaja: sotetkek lap a hely fotojaval es sotetitessel,
 * a hely neve, a maradek darabszam, jobbra a dontott
 * kedvezmeny matrica. Ugyanez a kartya a regisztracios popupban, az
 * /ajandek/ oldalon es a megerosito lapon, hogy regisztracio elott es utan
 * ugyanazt lassa a user.
 */
export default function AjandekKartya({
  ajanlat,
  max,
  onClick,
  kijelolt,
  elfogyott,
  alsoSor,
  statikus,
  disabled,
  alsoElem,
  limitalt,
  athuzott,
}: Props) {
  const partner = partnerek.get(ajanlat.partner_slug)
  const fomo = useFomo()
  const kep = partner?.venue ? `/venues/${partner.venue.replace(/(\.\w+)$/, '-640$1')}` : null
  const keves = ajanlat.szabad <= 3
  const sz = szazalek(ajanlat)
  const kiemelt = !elfogyott && sz !== null && sz === max

  const osztaly = [
    'ap-ajandek',
    kijelolt ? 'ap-ajandek-kijelolt' : '',
    elfogyott ? 'ap-ajandek-elfogyott' : '',
    fomo && elfogyott ? 'fomo-szurke' : '',
    statikus ? 'ap-ajandek-statikus' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const stilus: CSSProperties | undefined = kep ? { backgroundImage: `url(${kep})` } : undefined

  const tartalom = (
    <>
      <span className="ap-ajandek-nev">{ajanlat.partner}</span>
      {/* A matricaban csak a szam all; a teljes ajanlat a kepolvasonak */}
      <span className="sr-only">{ajanlat.szoveg}</span>
      {(fomo && !statikus) || limitalt ? <LimitaltJelveny className="ap-limitalt" /> : null}
      {fomo && elfogyott ? <FomoPecset fajta={alsoSor === 'Lejárt' ? 'lejart' : 'elfogyott'} /> : null}
      {alsoElem ? (
        alsoElem
      ) : alsoSor || elfogyott ? (
        <span className="ap-also-sor">{alsoSor ?? 'Elfogyott'}</span>
      ) : fomo ? (
        // FOMO: "MÁR CSAK N MARADT" a kozos szalaggal
        <KeszletSzalag n={ajanlat.szabad} egyseg="maradt" className="ap-fomo-keszlet" />
      ) : (
        // Csak a maradek, az osszes darabszam nem latszik (csik sem)
        <span className={`ap-keszlet${keves ? ' ap-keszlet-keves' : ''}`}>Még {ajanlat.szabad} maradt</span>
      )}
      {partner?.hideDropBadge ? null : (
        <span className={`ap-matrica${kiemelt ? ' ap-matrica-kiemelt' : ''}`} aria-hidden="true">
          {athuzott ? <s className="ap-matrica-regi">{athuzott}</s> : null}
          {sz !== null ? (
            <span className="ap-matrica-szam">−{sz}%</span>
          ) : (
            <span className="ap-matrica-szam ap-matrica-szo">{ajanlat.jelveny ?? 'Ajándék'}</span>
          )}
        </span>
      )}
      {kijelolt ? (
        <span className="ap-pipa" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="1em" height="1em">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : null}
    </>
  )

  if (statikus) {
    return (
      <div className={osztaly} style={stilus}>
        {tartalom}
      </div>
    )
  }
  return (
    <button type="button" className={osztaly} style={stilus} onClick={onClick} disabled={disabled || elfogyott} aria-pressed={kijelolt}>
      {tartalom}
    </button>
  )
}
