import type { Partner } from '../../types'
import Felirat from '../Felirat'
import { hataridoNap, type Ajanlat } from '../../fiok/kinalat'
import { partnerek } from './BevaltasFolyamat'
import BevaltasBlokk from './BevaltasBlokk'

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
  if (!partner || !ajanlat.akcio_ig || !ajanlat.jelveny) return null
  const minden = !ajanlat.napok || ajanlat.napok.length === 0 || ajanlat.napok.length >= 7
  const nap = hataridoNap(`${ajanlat.akcio_ig}T12:00:00Z`)
  const mikor = minden ? `Bármelyik nap, ${nap}-ig.` : `${nap[0].toUpperCase()}${nap.slice(1)}-ig.`
  return (
    // Ugyanaz az azonosito, mint a partner kartyajae: kijelentkezve a Beváltom
    // ("Regisztráció nélkül folytatom") igy itt, a drop oldalon nyitja a
    // megerositest, nem visz at a partner oldalara
    <section id={`partner-${partner.slug}`} className="tn-panel-blokk drop-tetel drop-akcio">
      <h2 className="tn-panel-cim">
        <Felirat szoveg={partner.name} kicsi valtozat="sotet" className="mozi-fejlec" />
      </h2>
      <p className="drop-ajanlat">
        <span className="drop-jelveny">{matrica(ajanlat.jelveny)}</span>
        {mikor}
      </p>
      <ol className="pb-lepesek drop-akcio-lepes">
        <BevaltasBlokk partner={partner} />
      </ol>
    </section>
  )
}
