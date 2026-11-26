import type { Partner } from '../types'
import Felirat from './Felirat'
import CouponCode from './CouponCode'
import ShareButton from './ShareButton'
import { CalendarIcon, InfoIcon, MapPinIcon } from './Icons'
import BevaltasBlokk from './fiok/BevaltasBlokk'
import OnlineKodBlokk from './fiok/OnlineKodBlokk'
import KedvezmenyMatrica from './fiok/KedvezmenyMatrica'
import { useUjRendszer } from '../fiok/kapcsolo'
import { alapAjanlat, useKinalat } from '../fiok/kinalat'

const terkepLink = (cim: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cim)}`

/** Utvonaltervezes a Google Mapsben (telefonon az alkalmazasban nyilik). */
const utvonalLink = (cim: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cim)}`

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
    <svg className="pb-info-ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ut}
    </svg>
  )
}

/**
 * A lenyitott resz (es a partner oldal): eloszor a hely, aztan a kedvezmeny.
 * Uj ember 5 mp alatt ertse meg, mi ez:
 *   1. foto a nevvel (a kartya maga)
 *   2. egy mondat: mi ez (tagline; ha nincs, a leiras)
 *   3. gyors infok ikonnal (idotartam, letszam, ar/fo), csak valos adat
 *   4. a kedvezmeny matricaval, a beváltás / foglalas gombbal, egy soros lepessel
 *   5. cim + Útvonal (Google Maps), nyitvatartas
 * Ami ures, az nem jelenik meg.
 */
export default function ThumbDetails({ partner }: { partner: Partner }) {
  const uj = useUjRendszer(partner)
  const kinalat = useKinalat()
  // Kozos online kodnal a kod alatt mar ott a nagy Foglalás gomb
  const kozosKodBlokk = uj && partner.redemptionMode === 'online_kod' && Boolean(partner.code)
  // Az uj rendszerben a lepes egyetlen sor a Beváltom / kod alatt (a blokkokban);
  // a regi rendszerben a partner sajat lepesei maradnak
  const lepesek: string[] = uj && partner.redemptionMode ? [] : (partner.steps?.filter((lepes) => lepes.trim() !== '') ?? [])
  // A matrica az uj rendszerben az adatbazis ajanlatabol (pl. akcios 25%), kulonben a partners.json-bol
  const jelveny = uj ? (alapAjanlat(kinalat, partner.slug)?.jelveny ?? (kinalat ? null : partner.discount)) : partner.discount
  const infok = partner.infok?.filter((i) => i.szoveg.trim() !== '') ?? []
  const mondat = partner.tagline?.trim() || null

  return (
    <div className="tn-panel-belso">
      {/* 2. Mi ez a hely */}
      {mondat ? <p className="pb-tagline">{mondat}</p> : null}
      {!mondat && partner.description ? <p className="tn-panel-szoveg">{partner.description}</p> : null}

      {/* 3. Gyors infok */}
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
          loading="lazy"
          decoding="async"
        />
      ) : null}

      {/* 4. A kedvezmeny: matrica, beváltás / kod, foglalas, feltetel */}
      <section className="pb-kedvezmeny" aria-label="SideQuest kedvezmény">
        {jelveny ? (
          <div className="pb-kedv-fej">
            <KedvezmenyMatrica>{matricaSzoveg(jelveny)}</KedvezmenyMatrica>
            <span className="pb-kedv-szoveg">SideQuest kedvezmény</span>
          </div>
        ) : null}

        {/* Helyszini partnernel gombnyomasos beváltás, online partnernel kod */}
        {uj && partner.redemptionMode === 'helyszini' ? <BevaltasBlokk partner={partner} /> : null}
        {uj && partner.redemptionMode === 'online_kod' ? <OnlineKodBlokk partner={partner} /> : null}

        {/* A regi rendszerben a kozos kod itt latszik */}
        {partner.code && !(uj && partner.redemptionMode === 'online_kod') ? (
          <div className="tn-panel-blokk">
            <CouponCode code={partner.code} />
          </div>
        ) : null}

        {/* A hely sajat foglalasi oldala, uj lapon */}
        {partner.bookingUrl && !kozosKodBlokk ? (
          <div className="tn-panel-blokk">
            <a href={partner.bookingUrl} target="_blank" rel="noopener noreferrer" className="tn-kapszula tn-kapszula-panel">
              <CalendarIcon className="tn-kapszula-ikon" />
              <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '4.4cqw' }}>
                {partner.bookingLabel ?? 'Időpontfoglalás'}
              </span>
            </a>
          </div>
        ) : null}

        {lepesek.length > 0 ? (
          <div className="tn-panel-blokk">
            <Felirat szoveg="A beváltás lépései" kicsi valtozat="sotet" style={{ fontSize: '4.8cqw' }} />
            <ol className="tn-lepesek">
              {lepesek.map((lepes, index) => (
                <li key={index} className="tn-lepes">
                  <span className="tn-lepes-szam">{index + 1}</span>
                  <span>{lepes}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        {partner.conditions ? (
          <p className="tn-feltetel">
            <InfoIcon className="tn-panel-ikon" />
            <span>{partner.conditions}</span>
          </p>
        ) : null}
      </section>

      {/* 5. Hol van: cim (terkep), Útvonal, nyitvatartas */}
      {partner.address || partner.nyitvatartas ? (
        <div className="pb-hely">
          {partner.address ? (
            <div className="pb-cim-sor">
              <a className="tn-panel-sor tn-cim-link" href={terkepLink(partner.address)} target="_blank" rel="noopener noreferrer">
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

      <ShareButton
        partner={partner}
        className="tn-kapszula tn-kapszula-panel tn-kapszula-megosztas"
        ikonOsztaly="tn-kapszula-ikon"
        felirat={(szoveg) => (
          <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '4.4cqw' }}>
            {szoveg}
          </span>
        )}
      />
    </div>
  )
}
