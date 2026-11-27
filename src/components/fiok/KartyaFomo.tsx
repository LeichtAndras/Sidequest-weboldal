import type { Partner } from '../../types'
import { fomoElemek } from '../../fiok/fomo'
import { useKinalat, useSzerverIdo } from '../../fiok/kinalat'
import { FomoPecset, IdoSzalagElem, KeszletSzalag, LimitaltJelveny } from './Fomo'

/**
 * A lista kartya (es a partner oldal fejlecképe) FOMO elemei, ha a helynek
 * most fut dropja vagy akcioja (Padel King, Baltadobálás 25%): LIMITÁLT
 * jelveny a kategoria alatt, a kozos szalag a kep aljan (a nev felett),
 * elfogyott dropnal ELFOGYOTT pecset. Csak elonezetben (useFomo) kerul ki,
 * igy a regi oldal nem tolti a kinalatot.
 */
export function KartyaFomo({ partner }: { partner: Partner }) {
  const kinalat = useKinalat()
  const van = Boolean(
    kinalat?.ajanlatok.some(
      (a) => a.partner_slug === partner.slug && (a.tipus === 'drop' || (a.tipus === 'alap' && a.akcio_ig)),
    ),
  )
  const most = useSzerverIdo(kinalat?.eltolas ?? 0, van)
  const elem = van && kinalat ? fomoElemek(kinalat.ajanlatok, most).find((e) => e.ajanlat.partner_slug === partner.slug) : null
  if (!elem) return null
  return (
    <>
      <span className="hk-fomo-jelveny">
        <LimitaltJelveny />
      </span>
      {elem.elfogyott ? (
        <FomoPecset fajta="elfogyott" />
      ) : (
        <span className="hk-fomo-szalag">
          {elem.fajta === 'drop' ? <KeszletSzalag n={elem.ajanlat.szabad} /> : null}
          <IdoSzalagElem ig={elem.ig} most={most} />
        </span>
      )}
    </>
  )
}
