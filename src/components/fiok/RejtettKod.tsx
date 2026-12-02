import { useState } from 'react'
import CouponCode from '../CouponCode'
import { FiokHiba, kodFelfedese, type Igenyles } from '../../fiok/fiok'
import { kattintasNaplo } from '../../fiok/kattintas'
import { partnerek } from './BevaltasFolyamat'
import { KodMasolo } from './Kodjaim'
import { useKinalat } from '../../fiok/kinalat'
import { kozosKodSzoveg } from '../../fiok/kozosKod'

const NAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' })
const HETNAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', weekday: 'long' })
const ORA = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' })

/** "dec. 5., péntek 23:59" (budapesti ido) */
export function lejaratSzoveg(iso: string): string {
  const d = new Date(iso)
  return `${NAP.format(d)}, ${HETNAP.format(d)} ${ORA.format(d)}`
}

/**
 * Online kod (pl. Pixity ajandek) alapbol elrejtve. A "Mutasd a kódom"
 * elobb megerosit (a gomb helyen, az oldal stilusaban): "Ha megnézed a
 * kódot, már nem tudod visszaadni." Csak a "Megnézem" fedi fel es rogziti
 * (claims.felfedve); a "Mégse" utan semmi nem rogzul. A felfedett kod nem
 * adhato vissza, es emlekezteto sem megy ra, mert masolas nelkul is
 * leolvashato.
 *
 * Felfedes utan: a kod masolas gombbal, a foglalasi link ("Foglalj itt") es
 * egy sor a lejarattal. A masolas es a link kattintaskent naplozodik.
 *
 * nagy: az /ajandek/ oldalon es a partner kartyan (CouponCode);
 * kulonben a Fiókom jegyein (KodMasolo).
 */
export default function RejtettKod({ igenyles, nagy = false }: { igenyles: Igenyles; nagy?: boolean }) {
  const [kerdes, setKerdes] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const kinalat = useKinalat()
  // Kozos kodos ajanlat (Pixity): a 7 napos ablak es a partner hatarideje (kulonben a regi szoveg)
  const ajanlat = kinalat?.ajanlatok.find((a) => a.id === igenyles.offer_id) ?? null
  const kod = igenyles.kod
  if (!kod) return null
  const slug = igenyles.partner_slug
  const lejarat = lejaratSzoveg(igenyles.lejarat)

  if (igenyles.felfedve) {
    const url = partnerek.get(slug)?.bookingUrl
    const masolas = () => kattintasNaplo(slug, 'masolas')
    return (
      <div className="rk rk-felfedve">
        {nagy ? <CouponCode code={kod} nagy onMasolas={masolas} /> : <KodMasolo kod={kod} onMasolas={masolas} />}
        {url ? (
          <a className="rk-foglalas" href={url} target="_blank" rel="noopener noreferrer" onClick={() => kattintasNaplo(slug, 'foglalas')}>
            Foglalj itt
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        ) : null}
        <p className="rk-sor">
          Foglaláskor írd be a kódot. {kozosKodSzoveg(ajanlat, true) ?? `Érvényes: ${lejarat}-ig.`}
        </p>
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
          Ha megnézed a kódot, már nem tudod visszaadni. {kozosKodSzoveg(ajanlat, false) ?? `Érvényes: ${lejarat}-ig.`}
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
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">Mutasd a kódom</span>
      </button>
      {kozosKodSzoveg(ajanlat, false) ? <p className="rk-sor">{kozosKodSzoveg(ajanlat, false)}</p> : null}
    </div>
  )
}
