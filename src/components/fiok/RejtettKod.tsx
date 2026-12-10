import { useState } from 'react'
import CouponCode from '../CouponCode'
import { FiokHiba, kodFelfedese, type Igenyles } from '../../fiok/fiok'
import { kattintasNaplo } from '../../fiok/kattintas'
import { KodMasolo } from './Kodjaim'
import { useTeljesKinalat } from '../../fiok/kinalat'
import { kozosKodSzoveg } from '../../fiok/kozosKod'
import { lejaratSzoveg } from './lejarat'
import FoglalasBlokk from './FoglalasBlokk'
import { felfedesKerdes, foglalasHatraSzoveg } from '../../fiok/kodIdo'
import ajandekLepesek from '../../data/ajandek-lepesek.json'

/** A regisztracios ajandek beváltasi lepesei partnerenkent (Magic Rooms), ha vannak. */
function partnerLepesek(slug: string): string[] {
  const adat = (ajandekLepesek as Record<string, { lepesek?: string[] } | string>)[slug]
  return typeof adat === 'object' ? (adat.lepesek ?? []) : []
}

export { lejaratSzoveg }

/**
 * Online kod (pl. Pixity ajandek) alapbol elrejtve. A "Mutasd a kódom"
 * elobb megerosit (a gomb helyen, az oldal stilusaban): "Ha megnézed a
 * kódot, már nem tudod visszaadni." Csak a "Megnézem" fedi fel es rogziti
 * (claims.felfedve); a "Mégse" utan semmi nem rogzul. A felfedett kod nem
 * adhato vissza, es emlekezteto sem megy ra, mert masolas nelkul is
 * leolvashato.
 *
 * Felfedes utan: a kod masolas gombbal, alatta a foglalasi blokk
 * (FoglalasBlokk: "Foglalj most", lejarat, partner feltetelei, megosztas).
 * A masolas es a foglalas kattintaskent naplozodik.
 *
 * Drop foglalas (2026-12-08, kod_foglalva): a kod felfedesig nincs az
 * igenylesben. Elotte: "Még 4 napig a tiéd a hely..."; a megerosites: "Felfedés
 * után 8 napod lesz felhasználni (dec. 16-ig)..."; felfedeskor a szerver adja
 * a kodot es az uj lejaratot.
 *
 * nagy: az /ajandek/ oldalon es a partner kartyan (CouponCode);
 * kulonben a Fiókom jegyein (KodMasolo).
 */
export default function RejtettKod({ igenyles, nagy = false }: { igenyles: Igenyles; nagy?: boolean }) {
  const [kerdes, setKerdes] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const kinalat = useTeljesKinalat()
  // Kozos kodos ajanlat (Pixity): a 7 napos ablak es a partner hatarideje (kulonben a regi szoveg)
  const ajanlat = kinalat?.ajanlatok.find((a) => a.id === igenyles.offer_id) ?? null
  const kod = igenyles.kod
  // Drop foglalas (2026-12-08): a kod felfedesig nincs az igenylesben, csak le van foglalva
  const foglalas = igenyles.kod_foglalva === true
  // 2026-12-11: foglalasos regisztracios ajandek (Magic Rooms): a lejarat az igenylestol szamit
  const ajandekFoglalas = foglalas && igenyles.tipus === 'welcome'
  if (!kod && !foglalas) return null
  const slug = igenyles.partner_slug
  const lejarat = lejaratSzoveg(igenyles.lejarat)

  if (igenyles.felfedve && kod) {
    const masolas = () => kattintasNaplo(slug, 'masolas')
    return (
      <div className="rk rk-felfedve">
        {nagy ? <CouponCode code={kod} nagy onMasolas={masolas} /> : <KodMasolo kod={kod} onMasolas={masolas} />}
        {partnerLepesek(slug).length > 0 ? (
          // Magic Rooms: foglalas, a kod az utalas kozlemenyebe, a recepcion ez a kepernyo
          <ol className="rk-lepesek">
            {partnerLepesek(slug).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ol>
        ) : (
          <p className="rk-sor">Foglaláskor írd be a kódot.</p>
        )}
        <FoglalasBlokk ajanlat={ajanlat} igenyles={igenyles} kompakt={!nagy} />
      </div>
    )
  }

  const megnezem = async () => {
    setDolgozik(true)
    setHiba(null)
    try {
      await kodFelfedese(igenyles.id)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült megnyitni a kódot. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  if (kerdes) {
    return (
      <div className="rk rk-kerdes" role="group" aria-label="A kód megnyitása">
        <p className="rk-kerdes-szoveg">
          {ajandekFoglalas
            ? `Ha felfeded a kódot, már nem tudod visszaadni. Érvényes: ${lejarat}-ig.`
            : foglalas
            ? felfedesKerdes(ajanlat, Date.now())
            : `Ha megnézed a kódot, már nem tudod visszaadni. ${kozosKodSzoveg(ajanlat, false) ?? `Érvényes: ${lejarat}-ig.`}`}
        </p>
        <div className="rk-kerdes-gombok">
          <button type="button" className="tn-kapszula bev-gomb rk-gomb" onClick={() => void megnezem()} disabled={dolgozik}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">{dolgozik ? 'Pillanat...' : 'Megnézem'}</span>
          </button>
          <button
            type="button"
            className="fk-gomb-masod rk-megse"
            onClick={() => {
              setKerdes(false)
              setHiba(null)
            }}
            disabled={dolgozik}
          >
            Mégse
          </button>
        </div>
        {hiba ? (
          <p className="mozi-hiba" role="alert">
            {hiba}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div className="rk">
      <button type="button" className="tn-kapszula bev-gomb rk-gomb" onClick={() => setKerdes(true)}>
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">{ajandekFoglalas ? 'Kód felfedése' : 'Mutasd a kódom'}</span>
      </button>
      {foglalas ? (
        <p className="rk-sor rk-foglalas-hatra">{foglalasHatraSzoveg(igenyles.lejarat, Date.now())}</p>
      ) : kozosKodSzoveg(ajanlat, false) ? (
        <p className="rk-sor">{kozosKodSzoveg(ajanlat, false)}</p>
      ) : null}
    </div>
  )
}
