import type { Partner } from '../types'
import Felirat from './Felirat'
import CouponCode from './CouponCode'
import ShareButton from './ShareButton'
import { InfoIcon, MapPinIcon } from './Icons'
import BevaltasBlokk from './fiok/BevaltasBlokk'
import OnlineKodBlokk from './fiok/OnlineKodBlokk'
import { useUjRendszer } from '../fiok/kapcsolo'

/**
 * Az uj rendszerben a beváltás a weboldalon tortenik, ezert a regi (QR,
 * kozos kod) lepesek helyett ezek allnak. A regi oldalon a partner sajat
 * lepesei maradnak. Az alap kedvezmenyhez nem kell fiok (16 even aluliak
 * is beválthatjak), ezert az elso lepes nem a belepes.
 */
const UJ_LEPESEK: Record<string, string[]> = {
  helyszini: ['Menj el a helyszínre', 'A pultnál nyomd meg a Beváltom gombot', 'Mutasd meg a képernyőt'],
  online_kod: ['Nyomd meg a Kódot kérek gombot', 'Másold ki a kódot', 'Foglalj online, és fizetéskor írd be a kódot'],
}

const terkepLink = (cim: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cim)}`

/** A lenyitott resz tartalma, a kartya folytatasakent, torfeher alapon. */
export default function ThumbDetails({ partner }: { partner: Partner }) {
  const uj = useUjRendszer(partner)
  const lepesek =
    uj && partner.redemptionMode && UJ_LEPESEK[partner.redemptionMode]
      ? UJ_LEPESEK[partner.redemptionMode]
      : (partner.steps?.filter((lepes) => lepes.trim() !== '') ?? [])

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
              <li key={lepes} className="tn-lepes">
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
