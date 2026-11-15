import { useEffect, useState } from 'react'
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

/** "05:11:49": a 24 oranal kozelebbi drop visszaszamlalasa. */
function hatraIdo(mp: number): string {
  return `${ket(Math.floor(mp / 3600))}:${ket(Math.floor((mp % 3600) / 60))}:${ket(mp % 60)}`
}

const NAP_ES_ORA = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
})
const DATUM = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' })

/** A hosszu napnevek szokasos roviditese, hogy a gomb elferjen 393 px-en. */
const ROVID_NAP: Record<string, string> = { csütörtök: 'csüt.', szombat: 'szomb.', vasárnap: 'vas.' }

/** Egy heten belul "péntek 18:00" (vagy "csüt. 18:00"), kesobb "nov. 28.". */
function indulasRovid(ido: number, most: number): string {
  if (ido - most < 6 * 86400e3) {
    const r = Object.fromEntries(NAP_ES_ORA.formatToParts(new Date(ido)).map((p) => [p.type, p.value]))
    return `${ROVID_NAP[r.weekday] ?? r.weekday} ${r.hour}:${r.minute}`
  }
  return DATUM.format(new Date(ido))
}

/**
 * Teendo a fiokban: be nem valtott helyszini igenyles (welcome vagy drop,
 * a lejaratig a pultnal beváltható). Az online kodok nem szamitanak: azok
 * a kiadassal mar beváltottak.
 */
const nyitott = (c: Igenyles) => !c.kod && c.bevaltva === null && csoport(c) === 'aktiv' && !kepernyoEl(c)

/** Lathato-e az elem a sav alatt (IntersectionObserver). */
function useLathato(szelektor: string): boolean {
  const [lathato, setLathato] = useState(true)
  useEffect(() => {
    const elem = document.querySelector(szelektor)
    if (!elem) return
    const figyelo = new IntersectionObserver(([e]) => setLathato(e.isIntersecting), {
      // A sav magassaga: ami alatta van, az mar nem latszik
      rootMargin: '-56px 0px 0px 0px',
    })
    figyelo.observe(elem)
    return () => figyelo.disconnect()
  }, [szelektor])
  return lathato
}

/**
 * Vekony, rogzitett sav (csak az uj rendszerben): balra a drop, kozepen a
 * logo, jobbra a fiok. A hero tetejen atlatszo, a gombok a kollazs folott
 * lebegnek (a hero lejjebb kezdodik, hogy ne takarjak). Ha a hero elfogy,
 * attetszo sotet hatter jon elmosassal; ha a nagy logo kiment a kepbol, a
 * kis logo jelenik meg kozepen.
 */
export default function FejlecSav() {
  useEffect(() => {
    document.documentElement.classList.add('fs-van')
    return () => document.documentElement.classList.remove('fs-van')
  }, [])
  const heroLathato = useLathato('.hero')
  const logoLathato = useLathato('.hero-logo')

  return (
    <nav className={`fs-sav${heroLathato ? '' : ' fs-sav-teli'}`} aria-label="Drop és fiók">
      <div className="fs-belso">
        <DropGomb />
        {/* A logo a ket gomb kozti helyen all; ha nincs eleg hely, nem latszik */}
        <div className="fs-kozep">
          <a
            href="/"
            className={`fs-logo${logoLathato ? '' : ' fs-logo-lathato'}`}
            aria-label="SideQuest főoldal"
            tabIndex={logoLathato ? -1 : 0}
            aria-hidden={logoLathato}
          >
            <img src="/sidequest-logo-kicsi.png" alt="" width={33} height={28} />
          </a>
        </div>
        <FiokGomb />
      </div>
    </nav>
  )
}

/**
 * Csak a fejlesztoi szerveren (npm run dev): ?drop=elo | ma | kozelgo | nincs
 * kitalalt dropot tesz a kinalatba, hogy a sav minden allapota
 * kiprobalhato legyen adatbazis nelkul. Az eles buildbol kimarad.
 */
function tesztDrop(k: Kinalat | null): Kinalat | null {
  if (!import.meta.env.DEV || !k) return k
  const mod = new URLSearchParams(window.location.search).get('drop')
  if (mod !== 'elo' && mod !== 'kozelgo' && mod !== 'ma' && mod !== 'nincs') return k
  const most = Date.now()
  const kezd =
    mod === 'elo' ? most - 10 * 60e3 : mod === 'ma' ? most + 5 * 3600e3 + 12 * 60e3 : most + 3 * 86400e3 + 2 * 3600e3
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
        <span className="fs-pont" aria-hidden="true" />
        <span>Drop élő · {drop.szabad} db</span>
      </a>
    )
  }

  if (allapot === 'kozelgo' && drop && indulas !== null) {
    const hatra = indulas - most
    const mikor = hatra < 86400e3 ? hatraIdo(Math.max(0, Math.floor(hatra / 1000))) : indulasRovid(indulas, most)
    return (
      <a href="/drop/" className="fs-gomb" aria-label={`Következő drop: ${mikor}`}>
        <span>
          Drop · <span className="fs-szamok">{mikor}</span>
        </span>
      </a>
    )
  }

  // Nincs utemezett drop: harangos gomb, a /drop/ oldal elmondja, hogy megy
  return (
    <a href="/drop/" className={`fs-gomb fs-drop-nincs${allapot === 'betolt' ? ' fs-betolt' : ''}`} aria-label="Drop: hogyan működik">
      <svg className="fs-ikon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      Drop
    </a>
  )
}

function FiokGomb() {
  const fiok = useFiok()
  const kinalat = useKinalat()

  if (fiok.allapot === 'ismeretlen') {
    return <span className="fs-gomb fs-fiok-hely fs-betolt" aria-hidden="true" />
  }

  if (fiok.allapot === 'kint') {
    const max = legnagyobbSzazalek((kinalat?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome'))
    return (
      <button
        type="button"
        className="fs-gomb"
        onClick={() => {
          // A savbol nem egy helyrol jon: regisztracio utan nincs visszaut
          visszaTorlese()
          funnelEsemeny('popup_shown')
          regisztracioNyitasa(max)
        }}
      >
        <span>
          Regisztrálj
          {max !== null ? (
            <>
              {' · akár '}
              <em className="fs-szazalek">−{max}%</em>
            </>
          ) : null}
        </span>
      </button>
    )
  }

  // Belepve: monogram es "Fiókom"; ajandek jelveny, ha valami var ra
  const w = welcomeAllapot(fiok.igenylesek)
  const vanAjandek = (kinalat?.ajanlatok ?? []).some((a) => a.tipus === 'welcome' && a.szabad > 0)
  const teendo = (valaszthat(w) && vanAjandek ? 1 : 0) + (fiok.igenylesek ?? []).filter(nyitott).length
  const kezdo = (fiok.keresztnev ?? fiok.email ?? '?').trim().charAt(0).toLocaleUpperCase('hu-HU')

  return (
    <a
      href="/fiokom/"
      className="fs-gomb fs-belepve"
      aria-label={teendo > 0 ? `Fiókom, ${teendo} ajándék vár rád` : 'Fiókom'}
    >
      <span className="fs-avatar" aria-hidden="true">
        {kezdo}
      </span>
      Fiókom
      {teendo > 0 ? <AjandekJelveny db={teendo} /> : null}
    </a>
  )
}

const TIPP_KULCS = 'sq-ajandek-tipp'

/**
 * Ajandek ikon a Fiókom gomb sarkaban; szam csak 1 felett. Elso
 * alkalommal egy kis buborek is megjelenik alatta ("1 ajándék vár rád"),
 * ami 4 mp utan eltunik, es tobbet nem jon elo.
 */
function AjandekJelveny({ db }: { db: number }) {
  const [tipp, setTipp] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(TIPP_KULCS)) return
      localStorage.setItem(TIPP_KULCS, '1')
    } catch {
      return
    }
    setTipp(true)
    const ido = window.setTimeout(() => setTipp(false), 4000)
    return () => window.clearTimeout(ido)
  }, [])

  return (
    <>
      <span className="fs-jelveny" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path
            d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3.5-6-3.5-5 0M12 7c1.5-3.5 6-3.5 5 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {db > 1 ? <span className="fs-jelveny-szam">{db}</span> : null}
      </span>
      {tipp ? (
        <span className="fs-tipp" role="status">
          {db} ajándék vár rád
        </span>
      ) : null}
    </>
  )
}
