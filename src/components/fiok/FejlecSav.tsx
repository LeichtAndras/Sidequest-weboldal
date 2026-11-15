import { useEffect } from 'react'
import { legnagyobbSzazalek } from './AjandekKartya'
import { csoport, kepernyoEl } from './BevaltasFolyamat'
import { regisztracioNyitasa, useFiok, valaszthat, welcomeAllapot, type Igenyles } from '../../fiok/fiok'
import { funnelEsemeny } from '../../fiok/funnel'
import { visszaTorlese } from '../../fiok/vissza'
import {
  dropAllapot,
  kiemeltDrop,
  kinalatFrissitese,
  useKinalat,
  useSzerverIdo,
  type Ajanlat,
  type Kinalat,
} from '../../fiok/kinalat'

const ket = (n: number) => String(n).padStart(2, '0')

/** "1n 04:12" egy napnal tobbnel, alatta "04:12:09". */
function hatraIdo(mp: number): string {
  const nap = Math.floor(mp / 86400)
  const ora = Math.floor((mp % 86400) / 3600)
  const perc = Math.floor((mp % 3600) / 60)
  return nap > 0 ? `${nap}n ${ket(ora)}:${ket(perc)}` : `${ket(ora)}:${ket(perc)}:${ket(mp % 60)}`
}

/**
 * Teendo a fiokban: be nem valtott helyszini igenyles (welcome vagy drop,
 * a lejaratig a pultnal beváltható). Az online kodok nem szamitanak: azok
 * a kiadassal mar beváltottak.
 */
const nyitott = (c: Igenyles) => !c.kod && c.bevaltva === null && csoport(c) === 'aktiv' && !kepernyoEl(c)

/**
 * Vekony, rogzitett sav a hero folott (csak az uj rendszerben): balra a
 * drop allapota, jobbra a fiok. Gorgeteskor is a kepernyo tetejen marad, es
 * nem takarja a logot meg a kollazst, mert nem rajta, hanem felette all.
 */
export default function FejlecSav() {
  // Amig a sav latszik, a horgonyos gorgetes (pl. kartya) ne csusszon ala
  useEffect(() => {
    document.documentElement.classList.add('fs-van')
    return () => document.documentElement.classList.remove('fs-van')
  }, [])

  return (
    <>
      <nav className="fs-sav" aria-label="Drop és fiók">
        <div className="fs-belso">
          <DropGomb />
          <FiokGomb />
        </div>
      </nav>
      <div className="fs-hely" aria-hidden="true" />
    </>
  )
}

/**
 * Csak a fejlesztoi szerveren (npm run dev): ?drop=elo | kozelgo | nincs
 * kitalalt dropot tesz a kinalatba, hogy a sav minden allapota
 * kiprobalhato legyen adatbazis nelkul. Az eles buildbol kimarad.
 */
function tesztDrop(k: Kinalat | null): Kinalat | null {
  if (!import.meta.env.DEV || !k) return k
  const mod = new URLSearchParams(window.location.search).get('drop')
  if (mod !== 'elo' && mod !== 'kozelgo' && mod !== 'nincs') return k
  const most = Date.now()
  const kezd = mod === 'elo' ? most - 10 * 60e3 : most + 26 * 3600e3 + 12 * 60e3
  const drop: Ajanlat = {
    id: -1,
    tipus: 'drop',
    partner_slug: 'proba-hely',
    partner: 'PROBA Helyszíni',
    szoveg: '2 fő 1 áráért',
    jelveny: null,
    mod: 'helyszini',
    keret: 15,
    szabad: mod === 'elo' ? 8 : 15,
    napi_limit: null,
    napok: null,
    ervenyes_nap: 7,
    drop_kezdes: new Date(kezd).toISOString(),
    drop_vege: new Date(kezd + 2 * 3600e3).toISOString(),
    utolso_igenyles: null,
  }
  const tobbi = k.ajanlatok.filter((a) => a.tipus !== 'drop')
  return { ...k, ajanlatok: mod === 'nincs' ? tobbi : [...tobbi, drop] }
}

function DropGomb() {
  const kinalat = tesztDrop(useKinalat())
  const most = useSzerverIdo(kinalat?.eltolas ?? 0)
  const drop = kiemeltDrop(kinalat, most)
  const allapot = !kinalat ? 'betolt' : !drop ? 'nincs' : dropAllapot(drop, most)

  // Elo dropnal a darabszam fogy: fel percenkent frissitjuk. Kozelgonel az
  // indulas pillanataban egyszer, hogy a valodi keszlettel valtson elore.
  const indulas = drop?.drop_kezdes ? Date.parse(drop.drop_kezdes) : null
  useEffect(() => {
    if (allapot === 'elo') {
      const ido = window.setInterval(() => void kinalatFrissitese(), 30000)
      return () => window.clearInterval(ido)
    }
    if (allapot === 'kozelgo' && indulas !== null) {
      const ido = window.setTimeout(() => void kinalatFrissitese(), Math.max(0, indulas - most) + 1500)
      return () => window.clearTimeout(ido)
    }
  }, [allapot, indulas]) // eslint-disable-line react-hooks/exhaustive-deps

  if (allapot === 'elo' && drop) {
    return (
      <a href="/drop/" className="fs-gomb fs-drop-elo" aria-label={`Drop élő, még ${drop.szabad} darab`}>
        <span className="fs-kicsi">
          <span className="fs-pont" aria-hidden="true" />
          Drop élő
        </span>
        <span className="fs-nagy">még {drop.szabad} db</span>
      </a>
    )
  }

  if (allapot === 'kozelgo' && drop && indulas !== null) {
    const ido = hatraIdo(Math.max(0, Math.floor((indulas - most) / 1000)))
    return (
      <a href="/drop/" className="fs-gomb fs-drop-kozelgo" aria-label={`Következő drop ${ido} múlva`}>
        <span className="fs-kicsi">Következő drop</span>
        <span className="fs-nagy fs-szamok" aria-hidden="true">
          {ido}
        </span>
      </a>
    )
  }

  return (
    <a href="/drop/" className={`fs-gomb fs-drop-nincs${allapot === 'betolt' ? ' fs-betolt' : ''}`}>
      <span className="fs-egysoros">Drop hamarosan</span>
    </a>
  )
}

function FiokGomb() {
  const fiok = useFiok()
  const kinalat = useKinalat()

  if (fiok.allapot === 'ismeretlen') {
    return <span className="fs-gomb fs-fiok fs-betolt" aria-hidden="true" />
  }

  if (fiok.allapot === 'kint') {
    const max = legnagyobbSzazalek((kinalat?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome'))
    return (
      <button
        type="button"
        className="fs-gomb fs-fiok fs-regisztracio"
        onClick={() => {
          // A savbol nem egy helyrol jon: regisztracio utan nincs visszaut
          visszaTorlese()
          funnelEsemeny('popup_shown')
          regisztracioNyitasa(max)
        }}
      >
        <span className="fs-kicsi">Regisztrálj</span>
        <span className="fs-nagy">{max !== null ? <>akár <em>−{max}%</em></> : 'ajándékért'}</span>
      </button>
    )
  }

  // Belepve: monogram es "Fiókom"; a jelveny a teendok szama
  const w = welcomeAllapot(fiok.igenylesek)
  const vanAjandek = (kinalat?.ajanlatok ?? []).some((a) => a.tipus === 'welcome' && a.szabad > 0)
  const teendo = (valaszthat(w) && vanAjandek ? 1 : 0) + (fiok.igenylesek ?? []).filter(nyitott).length
  const kezdo = (fiok.keresztnev ?? fiok.email ?? '?').trim().charAt(0).toLocaleUpperCase('hu-HU')

  return (
    <a
      href="/fiokom/"
      className="fs-gomb fs-fiok fs-belepve"
      aria-label={teendo > 0 ? `Fiókom, ${teendo} teendő` : 'Fiókom'}
    >
      <span className="fs-avatar" aria-hidden="true">
        {kezdo}
      </span>
      <span className="fs-egysoros">Fiókom</span>
      {teendo > 0 ? (
        <span className="fs-jelveny" aria-hidden="true">
          {teendo}
        </span>
      ) : null}
    </a>
  )
}
