import type { Partner } from '../../types'
import { hataridoNap, type Ajanlat } from '../../fiok/kinalat'
import { partnerek } from './BevaltasFolyamat'
import BevaltasBlokk from './BevaltasBlokk'
import { bpNapVege, useFomo } from '../../fiok/fomo'
import { useSzerverIdo, useKinalat } from '../../fiok/kinalat'
import { szazalek } from './AjandekKartya'
import { IdoSzalagElem, MaIgenyelt } from './Fomo'
import AjandekKartya from './AjandekKartya'

/** "25%" -> "−25%"; mas szabad szoveg marad. */
function matrica(jelveny: string): string {
  const szam = jelveny.trim().match(/^(\d+)\s?%$/)
  return szam ? `−${szam[1]}%` : jelveny
}

/**
 * Idoszakos akcio a /drop/ oldalon (pl. Baltadobálás 25% dec. 6-ig). Nem
 * kulon ajanlat: a partner alap kedvezmenye az akcios idoszakban, es a gomb
 * ugyanaz a Beváltom blokk, mint a partner oldalan (ugyanaz a megerosites,
 * kodkepernyo es naplozas, belepes nelkul is). Nincs igenyles es nincs
 * keret. Az akcio vegen a szerver mar nem kuldi az akcio_ig mezot, igy a
 * kartya magatol eltunik.
 */
export default function AkcioTetel({ ajanlat }: { ajanlat: Ajanlat }) {
  const partner: Partner | undefined = partnerek.get(ajanlat.partner_slug)
  const fomo = useFomo()
  const kinalat = useKinalat()
  const most = useSzerverIdo(kinalat?.eltolas ?? 0, fomo)
  if (!partner || !ajanlat.akcio_ig || !ajanlat.jelveny) return null
  const minden = !ajanlat.napok || ajanlat.napok.length === 0 || ajanlat.napok.length >= 7
  const nap = hataridoNap(`${ajanlat.akcio_ig}T12:00:00Z`)
  const mikor = minden ? `Bármelyik nap, ${nap}-ig.` : `${nap[0].toUpperCase()}${nap.slice(1)}-ig.`
  return (
    // Ugyanaz az azonosito, mint a partner kartyajae: kijelentkezve a Beváltom
    // ("Regisztráció nélkül folytatom") igy itt, a drop oldalon nyitja a
    // megerositest, nem visz at a partner oldalara
    <section id={`partner-${partner.slug}`} className="tn-panel-blokk drop-tetel drop-akcio">
      {/* Banner, ugyanaz a kartya, mint az /ajandek/ oldalon: foto, nev, LIMITÁLT,
          ido szalag, a dontott matricaban athuzva a sima kedvezmeny (−10%) */}
      <h2 className="sr-only">{partner.name}</h2>
      <AjandekKartya
        statikus
        limitalt
        ajanlat={ajanlat}
        max={szazalek(ajanlat)}
        athuzott={
          szazalek({ jelveny: null, szoveg: partner.discount }) !== szazalek(ajanlat) ? matrica(partner.discount) : null
        }
        alsoElem={<IdoSzalagElem ig={bpNapVege(ajanlat.akcio_ig)} most={most} />}
      />
      <p className="drop-ajanlat drop-ajanlat-banner-alatt">{mikor}</p>
      {fomo ? <MaIgenyelt ajanlat={ajanlat} /> : null}
      <ol className="pb-lepesek drop-akcio-lepes">
        <BevaltasBlokk
          partner={partner}
          lepes={
            partner.bookingUrl ? (
              <>
                Foglalj időpontot online, aztán a helyszínen, fizetés előtt nyomd meg a gombot és mutasd meg a pultnál.{' '}
                <a href={partner.bookingUrl} target="_blank" rel="noopener noreferrer" className="drop-foglalas-link">
                  Időpontfoglalás
                </a>
              </>
            ) : undefined
          }
        />
      </ol>
    </section>
  )
}
