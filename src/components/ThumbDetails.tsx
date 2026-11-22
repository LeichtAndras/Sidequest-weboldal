import type { ReactNode } from 'react'
import type { Partner } from '../types'
import Felirat from './Felirat'
import CouponCode from './CouponCode'
import ShareButton from './ShareButton'
import { CalendarIcon, InfoIcon, MapPinIcon } from './Icons'
import BevaltasBlokk from './fiok/BevaltasBlokk'
import OnlineKodBlokk from './fiok/OnlineKodBlokk'
import { useUjRendszer } from '../fiok/kapcsolo'

/** "a" vagy "az" a nev elott (maganhangzoval kezdodo nevnel "az"). */
const nevelo = (nev: string) => (/^[aáeéiíoóöőuúüű]/i.test(nev) ? 'az' : 'a')

/**
 * Az uj rendszerben a beváltás a weboldalon tortenik: a lepesek a foglalasi
 * beallitasbol (partners.json "booking") keszulnek, belepve es nelkule is
 * ugyanazok. A Beváltom gombot csak a helyszinen kell megnyomni. A regi
 * oldalon a partner sajat lepesei maradnak.
 */
function ujLepesek(partner: Partner): ReactNode[] {
  const link = (szoveg: string) =>
    partner.bookingUrl ? (
      <a className="tn-lepes-link" href={partner.bookingUrl} target="_blank" rel="noopener noreferrer">
        {szoveg}
      </a>
    ) : (
      szoveg
    )
  const oldalan = `${nevelo(partner.name)} ${partner.name} oldalán`

  if (partner.redemptionMode === 'online_kod') {
    return [
      'Nyomd meg a Kódot kérek gombot',
      'Másold ki a kódot',
      <>Foglalj online {link(oldalan)}, és fizetéskor írd be a kódot</>,
    ]
  }
  const elso =
    partner.booking === 'kotelezo' ? (
      <>Foglalj időpontot {link(oldalan)}</>
    ) : partner.booking === 'ajanlott' ? (
      <>Érdemes előre foglalni {link(oldalan)}</>
    ) : (
      'Menj el a helyszínre'
    )
  return [
    elso,
    'A helyszínen, fizetés előtt nyomd meg a Beváltom gombot',
    'A megjelenő képernyőt mutasd meg a pultnál (5 percig érvényes)',
  ]
}

const terkepLink = (cim: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cim)}`

/** A lenyitott resz tartalma, a kartya folytatasakent, torfeher alapon. */
export default function ThumbDetails({ partner }: { partner: Partner }) {
  const uj = useUjRendszer(partner)
  const lepesek: ReactNode[] =
    uj && partner.redemptionMode ? ujLepesek(partner) : (partner.steps?.filter((lepes) => lepes.trim() !== '') ?? [])

  return (
    <div className="tn-panel-belso">
      {partner.panelImage ? (
        <img
          className="tn-panel-kep"
          src={`/partnerkepek/${partner.panelImage}.webp`}
          srcSet={`/partnerkepek/${partner.panelImage}-640.webp 640w, /partnerkepek/${partner.panelImage}.webp 960w`}
          sizes="(min-width: 768px) 440px, 92vw"
          alt={partner.panelImageAlt ?? ''}
          loading="lazy"
          decoding="async"
        />
      ) : null}

      {/* Helyszini partnernel gombnyomasos beváltás, online partnernel szemelyes kod */}
      {uj && partner.redemptionMode === 'helyszini' ? <BevaltasBlokk partner={partner} /> : null}
      {uj && partner.redemptionMode === 'online_kod' ? <OnlineKodBlokk partner={partner} /> : null}

      {partner.description ? <p className="tn-panel-szoveg">{partner.description}</p> : null}

      {/* A kozos kod az uj rendszerben a Kódot kérek gombbal jon, belepes utan */}
      {partner.code && !(uj && partner.redemptionMode === 'online_kod') ? (
        <div className="tn-panel-blokk">
          <CouponCode code={partner.code} />
        </div>
      ) : null}

      {partner.address ? (
        <div className="tn-panel-blokk">
          <p className="tn-panel-sor">
            <MapPinIcon className="tn-panel-ikon" />
            <span>{partner.address}</span>
          </p>
          <a
            href={terkepLink(partner.address)}
            target="_blank"
            rel="noopener noreferrer"
            className="tn-kapszula tn-kapszula-panel"
          >
            <MapPinIcon className="tn-kapszula-ikon" />
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '4.4cqw' }}>
              Megnyitás térképen
            </span>
          </a>
        </div>
      ) : null}

      {/* A hely sajat foglalasi oldala, uj lapon; belepve es nelkule is */}
      {partner.bookingUrl ? (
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
          <Felirat
            szoveg="A beváltás lépései"
            kicsi
            valtozat="sotet"
            style={{ fontSize: '4.8cqw' }}
          />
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
