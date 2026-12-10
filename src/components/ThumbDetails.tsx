import { useEffect, useRef, useState } from 'react'
import type { Partner } from '../types'
import CouponCode from './CouponCode'
import ShareButton from './ShareButton'
import { CheckIcon, CopyIcon, MapPinIcon } from './Icons'
import BevaltasBlokk from './fiok/BevaltasBlokk'
import OnlineKodBlokk from './fiok/OnlineKodBlokk'
import KedvezmenyMatrica from './fiok/KedvezmenyMatrica'
import { useUjRendszer } from '../fiok/kapcsolo'
import { useFiok } from '../fiok/fiok'
import { kattintasNaplo } from '../fiok/kattintas'
import { alapAjanlat, hataridoNap, partnerAjandek, useKinalat, useSzerverIdo, type Ajanlat } from '../fiok/kinalat'
import { korlatMondat, vanKorlat } from '../fiok/napkorlat'
import ajandekLepesek from '../data/ajandek-lepesek.json'
import DropTetel from './fiok/DropTetel'
import DropOldal, { dropOldalElem } from './fiok/DropOldal'
import { fomoElemek, useFomo } from '../fiok/fomo'
import { foglalos } from '../partner'
import KulsoGomb from './KulsoGomb'

const terkepLink = (cim: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cim)}`

/** Utvonaltervezes a Google Mapsben (telefonon az alkalmazasban nyilik). */
const utvonalLink = (cim: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cim)}`

/** "10%" -> "−10%"; mas szabad szoveg (pl. "2=1") marad. */
function matricaSzoveg(jelveny: string): string {
  const szam = jelveny.trim().match(/^(\d+)\s?%$/)
  return szam ? `−${szam[1]}%` : jelveny
}

/** A gyors infok ikonjai (idotartam, letszam, ar/fo). */
function InfoIkon({ ikon }: { ikon: 'ido' | 'letszam' | 'ar' }) {
  const ut =
    ikon === 'ido' ? (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    ) : ikon === 'letszam' ? (
      <>
        <circle cx="9" cy="9" r="3" />
        <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6.5a3 3 0 0 1 0 5.6M17.5 19a5.5 5.5 0 0 0-2.4-4.5" />
      </>
    ) : (
      <>
        <path d="M3.5 12.5 12 4h7.5v7.5L11 20z" />
        <circle cx="15.5" cy="8.5" r="1.4" />
      </>
    )
  return (
    <svg
      className="pb-info-ikon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ut}
    </svg>
  )
}

/** "a jegy árából" -> "A jegy árából." */
function mireMondat(mire: string | null | undefined): string | null {
  const t = mire?.trim()
  return t ? `${t[0].toUpperCase()}${t.slice(1)}.` : null
}

/**
 * Meddig: ha most akcio van, a vege es utana a sima kedvezmeny
 * ("December 6-ig −25%, utána −10%."). Vege nelkul nem irunk semmit.
 */
function meddigMondat(alap: Ajanlat | null, sima: string): string | null {
  if (!alap?.akcio_ig || !alap.jelveny) return null
  const nap = hataridoNap(`${alap.akcio_ig}T12:00:00Z`)
  const most = matricaSzoveg(alap.jelveny)
  const utana = matricaSzoveg(sima)
  const eleje = `${nap[0].toUpperCase()}${nap.slice(1)}-ig ${most}`
  return utana !== most ? `${eleje}, utána ${utana}.` : `${eleje}.`
}

/**
 * A "Hogyan" lepesek tipusa:
 *   kozlemeny: utalasi kozlemeny koddal (Magic Rooms): nincs Beváltom, nincs kodkepernyo
 *   uj:        bekapcsolt uj beváltás (pultnal: Beváltom; online: kod + Foglalás)
 *   elonezet:  ?uj=1 elonezet ki nem kapcsolt helynel: tesztelonek az uj, masnak a regi lepesek
 *   regi:      a partners.json "steps" lepesei
 */
export function lepesTipus(partner: Partner, uj: boolean): 'kozlemeny' | 'uj' | 'elonezet' | 'regi' {
  if (partner.kozlemenyKod) return 'kozlemeny'
  if (!uj) return 'regi'
  return partner.ujBevaltas === true ? 'uj' : 'elonezet'
}

const foglalasFelirata = (partner: Partner) => partner.bookingLabel ?? 'Időpontfoglalás'

/** Szamozatlan sor a lepesek kozott (pl. masodlagos foglalas gomb). */
function FoglalasSor({ partner }: { partner: Partner }) {
  return partner.bookingUrl ? (
    <li className="pb-lepes-extra">
      <KulsoGomb href={partner.bookingUrl} felirat={foglalasFelirata(partner)} partner={partner.slug} />
    </li>
  ) : null
}

/** Uj beváltás: pultnal (foglalos helyen elobb a foglalas), vagy online kod. */
function UjLepesek({ partner }: { partner: Partner }) {
  if (partner.redemptionMode === 'online_kod') return <OnlineKodBlokk partner={partner} />
  const kettoLepes = foglalos(partner)
  return (
    <>
      {kettoLepes && partner.bookingUrl ? (
        <li className="pb-lepes">
          <p className="pb-lepes-szoveg">{partner.foglalasLepes?.trim() || 'Foglalj időpontot'}</p>
          {partner.bookingNote ? <p className="pb-lepes-megj">{partner.bookingNote}</p> : null}
          <KulsoGomb href={partner.bookingUrl} felirat={foglalasFelirata(partner)} partner={partner.slug} />
        </li>
      ) : null}
      <BevaltasBlokk partner={partner} />
      {/* Foglalas nelkuli helyen a foglalas csak masodlagos lehetoseg */}
      {!kettoLepes ? <FoglalasSor partner={partner} /> : null}
    </>
  )
}

/** A partners.json sajat lepesei (regi rendszer), a foglalas masodlagos gombkent. */
function RegiLepesek({ partner }: { partner: Partner }) {
  const lepesek = partner.steps?.filter((lepes) => lepes.trim() !== '') ?? []
  // Sajat foglalasi lepes (pl. SugárMozi): elso lepeskent, a gombbal benne
  const foglalasLepes = partner.foglalasLepes?.trim() && partner.bookingUrl ? partner.foglalasLepes.trim() : null
  return (
    <>
      {foglalasLepes ? (
        <li className="pb-lepes">
          <p className="pb-lepes-szoveg">{foglalasLepes}</p>
          <KulsoGomb href={partner.bookingUrl!} felirat={foglalasFelirata(partner)} />
        </li>
      ) : null}
      {lepesek.map((lepes, index) => (
        <li key={index} className="pb-lepes">
          <p className="pb-lepes-szoveg">{lepes}</p>
          {/* A regi rendszerben a kozos kod az utolso lepesnel */}
          {partner.code && index === lepesek.length - 1 ? <CouponCode code={partner.code} /> : null}
        </li>
      ))}
      {!foglalasLepes ? <FoglalasSor partner={partner} /> : null}
    </>
  )
}

/**
 * Elonezetben (?uj=1) egy meg ki nem kapcsolt helynel: a belepett tesztelo
 * az uj lepeseket latja (a szerver neki engedi), mindenki mas a regieket.
 * Csak itt kerdezzuk a fiokot, igy a regi kartya nem indit Supabase hivast.
 */
function ElonezetLepesek({ partner }: { partner: Partner }) {
  const fiok = useFiok()
  return fiok.allapot === 'bent' && fiok.tesztelo ? <UjLepesek partner={partner} /> : <RegiLepesek partner={partner} />
}

/**
 * Kozlemenyes hely (Magic Rooms): foglalas, utalas a koddal a kozlemenyben,
 * a helyszinen pedig (az uj rendszerben) Beváltom, ugyanazzal a megerositessel
 * es kodkepernyovel, mint a tobbi pultnal beváltós helyen. A kod kiemelve, Masolas gombbal, de nem
 * kuponmezo; nincs Beváltom es nincs kodkepernyo. A Masolas es a foglalas
 * kattintasa a kattintasnaploba megy (a user nem lat belole semmit).
 */
function KozlemenyLepesek({ partner, uj }: { partner: Partner; uj: boolean }) {
  const [elso, , harmadik] = partner.steps ?? []
  const kod = partner.kozlemenyKod ?? ''
  return (
    <>
      <li className="pb-lepes">
        <p className="pb-lepes-szoveg">{elso?.trim() || 'Foglalj időpontot'}</p>
        {partner.bookingUrl ? (
          <KulsoGomb
            href={partner.bookingUrl}
            felirat={foglalasFelirata(partner)}
            onClick={() => kattintasNaplo(partner.slug, 'foglalas')}
          />
        ) : null}
      </li>
      <li className="pb-lepes">
        <p className="pb-lepes-szoveg">
          Az utalás közleményébe írd be: <strong className="pb-kozlemeny-kod">{kod}</strong>
        </p>
        <MasolasGomb szoveg={kod} onMasolas={() => kattintasNaplo(partner.slug, 'masolas')} />
      </li>
      {/* Az uj rendszerben a harmadik lepes a Beváltom (megerosites, kodkepernyo),
          kulonben a partners.json lepese */}
      {uj ? (
        <BevaltasBlokk partner={partner} />
      ) : (
        <li className="pb-lepes">
          <p className="pb-lepes-szoveg">{harmadik?.trim() || 'A kedvezményt a helyszínen kapod meg.'}</p>
        </li>
      )}
    </>
  )
}

/** Kis, korvonalas Masolas gomb (nem kuponmezo). */
function MasolasGomb({ szoveg, onMasolas }: { szoveg: string; onMasolas?: () => void }) {
  const [kesz, setKesz] = useState(false)
  const ido = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(ido.current), [])
  const masol = async () => {
    onMasolas?.()
    try {
      await navigator.clipboard.writeText(szoveg)
    } catch {
      return
    }
    setKesz(true)
    window.clearTimeout(ido.current)
    ido.current = window.setTimeout(() => setKesz(false), 2000)
  }
  return (
    <button type="button" className="pb-masodlagos pb-masolas" onClick={() => void masol()} aria-live="polite">
      {kesz ? <CheckIcon className="pb-masodlagos-ikon" /> : <CopyIcon className="pb-masodlagos-ikon" />}
      <span>{kesz ? 'Kimásolva' : 'Másolás'}</span>
    </button>
  )
}

/**
 * A lenyitott resz (es a partner oldal), minden partnernel ugyanaz a rovid
 * szerkezet:
 *   1. Mi ez: egy mondat, mit csinalsz ott (tagline)
 *   2. Kedvezmeny: a szam, mire es meddig ("December 6-ig −25%, utána −10%."),
 *      alatta kisebben a feltetel
 *   3. Hogyan: szamozott lepesek, a gomb a lepesben. Foglalos helynel
 *      (lasd foglalos()) elobb a foglalas, aztan a Beváltom; foglalas
 *      nelkul egy lepes; online kodnal a kod, aztan a Foglalás.
 *   4. Cim + Útvonal (Google Maps), nyitvatartas
 *   5. Megosztas, masodlagos gombkent
 * Ami ures, az nem jelenik meg.
 */
export default function ThumbDetails({ partner }: { partner: Partner }) {
  const uj = useUjRendszer(partner)
  const kinalat = useKinalat()
  const alap = uj ? alapAjanlat(kinalat, partner.slug) : null
  // Csak dropos hely (pl. Padel King): a kedvezmeny resz es a lepesek a dropbol
  const drop =
    uj && partner.csakDrop
      ? (kinalat?.ajanlatok.find((a) => a.tipus === 'drop' && a.partner_slug === partner.slug) ?? null)
      : null
  // FOMO (elonezetben): drop partner oldal (Padel King, es a Balta, amig fut a 25%)
  const fomo = useFomo()
  const vanFomo =
    fomo &&
    uj &&
    Boolean(
      kinalat?.ajanlatok.some(
        (a) => a.partner_slug === partner.slug && (a.tipus === 'drop' || (a.tipus === 'alap' && a.akcio_ig)),
      ),
    )
  const most = useSzerverIdo(kinalat?.eltolas ?? 0, drop !== null || vanFomo)
  const fomoElem = vanFomo && kinalat ? dropOldalElem(fomoElemek(kinalat.ajanlatok, most), partner) : null
  // A matrica az uj rendszerben az adatbazis ajanlatabol (pl. akcios 25%), kulonben a partners.json-bol
  const jelveny = uj
    ? ((partner.csakDrop ? drop?.jelveny : alap?.jelveny) ?? (kinalat ? null : partner.discount))
    : partner.discount
  const infok = partner.infok?.filter((i) => i.szoveg.trim() !== '') ?? []
  const mondat = partner.tagline?.trim() || null
  const kedvezmenySor = [
    drop ? `${drop.szoveg[0].toUpperCase()}${drop.szoveg.slice(1)}, amíg a készlet tart.` : null,
    mireMondat(partner.kedvezmenyMire),
    partner.kedvezmenyMikor?.trim(),
    meddigMondat(alap, partner.discount),
  ]
    .filter(Boolean)
    .join(' ')
  const feltetel = [partner.conditions?.trim(), alap?.feltetel?.trim()].filter(Boolean).join(' ')
  const dropFeltetelek = (drop?.feltetel ?? '')
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean)
  const tipus = lepesTipus(partner, uj)
  const szunetel = partner.ajanlatSzunetel === true || partner.csakAjandek === true

  return (
    <div className="tn-panel-belso">
      {fomoElem ? (
        // FOMO drop oldal: leiras, kiemelt igenylesi blokk, Így működik, Feltételek
        <DropOldal partner={partner} elem={fomoElem} most={most} />
      ) : (
        <>
      {/* 1. Mi ez: egy mondat, mit csinalsz ott */}
      {mondat ? <p className="pb-tagline">{mondat}</p> : null}
      {!mondat && partner.description ? <p className="tn-panel-szoveg">{partner.description}</p> : null}

      {infok.length > 0 ? (
        <ul className="pb-infok">
          {infok.map((i) => (
            <li key={i.ikon + i.szoveg} className="pb-info">
              <InfoIkon ikon={i.ikon} />
              <span>{i.szoveg}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {partner.panelImage ? (
        <img
          className="tn-panel-kep pb-panel-kep"
          src={`/partnerkepek/${partner.panelImage}.webp`}
          srcSet={`/partnerkepek/${partner.panelImage}-640.webp 640w, /partnerkepek/${partner.panelImage}.webp 960w`}
          sizes="(min-width: 768px) 440px, 92vw"
          alt={partner.panelImageAlt ?? ''}
          width={960}
          height={632}
          loading="lazy"
          decoding="async"
        />
      ) : null}

      {/* 2-3. Csak regisztracios ajandek (2026-12-11, Magic Rooms): az ajandek es a lepesei */}
      {partner.csakAjandek ? <AjandekResz partner={partner} ajanlat={partnerAjandek(kinalat, partner.slug)} betoltve={kinalat !== null} /> : null}

      {/* 2. Kedvezmeny: a szam, mire es meddig, feltetel kisebben */}
      {/* Szunetelo ajanlat (pl. Magic Rooms): csak "Új ajánlat hamarosan." es a foglalasi link */}
      {szunetel && !partner.csakAjandek ? (
        <section className="pb-kedvezmeny pb-szunetel" aria-label="SideQuest kedvezmény">
          <p className="pb-kedv-sor pb-hamarosan">Új ajánlat hamarosan.</p>
          {partner.bookingUrl ? (
            <KulsoGomb href={partner.bookingUrl} felirat={foglalasFelirata(partner)} partner={partner.slug} />
          ) : null}
        </section>
      ) : null}
      {/* Ami nincs kitoltve (mire, meddig, feltetel), az nem jelenik meg; ures szakasz sem */}
      {!szunetel && (jelveny || kedvezmenySor || feltetel || dropFeltetelek.length > 0) ? (
        <section className="pb-kedvezmeny" aria-label="SideQuest kedvezmény">
          {jelveny ? (
            <div className="pb-kedv-fej">
              <KedvezmenyMatrica>{matricaSzoveg(jelveny)}</KedvezmenyMatrica>
              <span className="pb-kedv-szoveg">{partner.csakDrop ? 'Limitált drop' : 'SideQuest kedvezmény'}</span>
            </div>
          ) : null}
          {kedvezmenySor ? <p className="pb-kedv-sor">{kedvezmenySor}</p> : null}
          {feltetel ? <p className="pb-feltetel">{feltetel}</p> : null}
          {dropFeltetelek.length > 0 ? (
            <ul className="pb-feltetel pb-feltetelek">
              {dropFeltetelek.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {/* 3. Hogyan: szamozott lepesek, a gomb a lepesben (szunetelo ajanlatnal nincs) */}
      {szunetel ? null : (
      <section className="pb-hogyan" aria-label="Így működik">
        <h3 className="pb-szekcio-cim">Így működik</h3>
        {partner.csakDrop && uj ? (
          // Csak dropos hely: a drop kartyaja (igenyles, aztan foglalas es Beváltom)
          drop ? (
            <DropTetel ajanlat={drop} most={most} beagyazott />
          ) : (
            <p className="pb-lepes-szoveg">{kinalat ? 'Most nincs elérhető drop ennél a helynél.' : 'Betöltés...'}</p>
          )
        ) : (
        <ol className="pb-lepesek">
          {tipus === 'kozlemeny' ? (
            <KozlemenyLepesek partner={partner} uj={uj} />
          ) : tipus === 'uj' ? (
            <UjLepesek partner={partner} />
          ) : tipus === 'elonezet' ? (
            <ElonezetLepesek partner={partner} />
          ) : (
            <RegiLepesek partner={partner} />
          )}
        </ol>
        )}
      </section>
      )}

        </>
      )}

      {/* 4. Hol van: cim (terkep), Útvonal, nyitvatartas */}
      {partner.address || partner.nyitvatartas ? (
        <div className="pb-hely">
          {partner.address ? (
            <div className="pb-cim-sor">
              <a
                className="tn-panel-sor tn-cim-link"
                href={terkepLink(partner.address)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPinIcon className="tn-panel-ikon" />
                <span>{partner.address}</span>
              </a>
              <a className="pb-utvonal" href={utvonalLink(partner.address)} target="_blank" rel="noopener noreferrer">
                Útvonal
                <span className="sr-only"> (Google Maps, új lapon)</span>
              </a>
            </div>
          ) : null}
          {partner.nyitvatartas ? (
            <p className="tn-panel-sor pb-nyitva">
              <InfoIkon ikon="ido" />
              <span>{partner.nyitvatartas}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      {/* 5. Megosztas: masodlagos, korvonalas, nem versenyez a Beváltommal */}
      <ShareButton
        partner={partner}
        className="pb-masodlagos pb-megosztas"
        ikonOsztaly="pb-masodlagos-ikon"
        felirat={(szoveg) => <span>{szoveg}</span>}
      />
    </div>
  )
}

type AjandekLepesek = Record<string, { lepesek?: string[] } | string>

/**
 * Csak regisztracios ajandek (Magic Rooms, 2026-12-11): jelveny, mit kapsz,
 * mikor ervenyes (kiemelve), a szabad helyek (az osszes soha), a harom lepes,
 * es a gomb az /ajandek/ oldalra. Elfogyva: "Elfogyott", a hely marad.
 */
function AjandekResz({ partner, ajanlat, betoltve }: { partner: Partner; ajanlat: Ajanlat | null; betoltve: boolean }) {
  const adat = (ajandekLepesek as AjandekLepesek)[partner.slug]
  const lepesek = typeof adat === 'object' ? (adat.lepesek ?? []) : []
  const elfogyott = ajanlat !== null && ajanlat.szabad < 1
  return (
    <section className="pb-kedvezmeny pb-ajandek" aria-label="Regisztrációs ajándék">
      <div className="pb-kedv-fej">
        {ajanlat?.jelveny ? <KedvezmenyMatrica>{matricaSzoveg(ajanlat.jelveny)}</KedvezmenyMatrica> : null}
        <span className="pb-kedv-szoveg">Regisztrációs ajándék</span>
      </div>
      {ajanlat ? (
        <>
          <p className="pb-kedv-sor">
            {partner.name}: {ajanlat.szoveg}.
          </p>
          {vanKorlat(ajanlat) ? <p className="pb-ajandek-mikor">{korlatMondat(ajanlat)}</p> : null}
          <p className="pb-ajandek-hely">{elfogyott ? 'Elfogyott' : `Még ${ajanlat.szabad} hely`}</p>
        </>
      ) : (
        <p className="pb-kedv-sor">{betoltve ? 'Most nincs elérhető ajándék ennél a helynél.' : 'Betöltés...'}</p>
      )}
      {lepesek.length > 0 ? (
        <>
          <h3 className="pb-szekcio-cim">Így működik</h3>
          <ol className="pb-ajandek-lepesek">
            {lepesek.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ol>
        </>
      ) : null}
      {ajanlat && !elfogyott ? (
        <a className="tn-kapszula mozi-gomb pb-ajandek-cta" href="/ajandek/">
          <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Megszerzem</span>
        </a>
      ) : null}
    </section>
  )
}
