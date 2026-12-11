import { useEffect, useState } from 'react'
import { vanOnlineKod } from '../../fiok/kodIdo'
import { csoport, kepernyoEl } from './BevaltasFolyamat'
import { regisztracioNyitasa, useFiok, valaszthat, welcomeAllapot, type Igenyles } from '../../fiok/fiok'
import { ajandekMax } from '../../fiok/bevaltasKeres'
import { visszaTorlese } from '../../fiok/vissza'
import { dropAllapot, kiemeltDrop, kinalatFrissitese, useKinalat, useSzerverIdo, useKinalatFrissites } from '../../fiok/kinalat'
import { tesztKinalat } from '../../fiok/teszt'
import { fomoElemek, naptariNapok, rovidNev, useFomo, useKeszletFrissites, type FomoElem } from '../../fiok/fomo'
import { dropSzazalek, fejenkentiAr } from './AjandekKartya'
import { latottAjandekok } from '../../fiok/fomo'
import { regPopupNyitasa } from '../../fiok/regPopup'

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
const nyitott = (c: Igenyles) => !vanOnlineKod(c) && c.bevaltva === null && csoport(c) === 'aktiv' && !kepernyoEl(c)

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
  // Esemeny alatt (EsemenyFejlec) a fejlec kis logoja all a nagy helyen
  const logoLathato = useLathato('.hero-logo, .ev-kis-logo')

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
            <img src="/sidequest-logo-kicsi.png" alt="" width={33} height={28} loading="lazy" className="fs-logo-regi" />
            <span className="fs-logo-uj" aria-hidden="true" />
          </a>
        </div>
        <FiokGomb />
      </div>
    </nav>
  )
}

function DropGomb() {
  const kinalat = tesztKinalat(useKinalat())
  const most = useSzerverIdo(kinalat?.eltolas ?? 0)
  const fomo = useFomo()
  const drop = kiemeltDrop(kinalat, most)
  const allapot = !kinalat ? 'betolt' : !drop ? 'nincs' : dropAllapot(drop, most)

  // Elo dropnal a darabszam fogy: fel percenkent frissitjuk. Kozelgonel az
  // indulas pillanataban egyszer, hogy a valodi keszlettel valtson elore.
  const indulas = drop?.drop_kezdes ? Date.parse(drop.drop_kezdes) : null
  useKinalatFrissites(allapot === 'elo')
  useEffect(() => {
    if (allapot === 'kozelgo' && indulas !== null) {
      const ido = window.setTimeout(() => void kinalatFrissitese(), Math.max(0, indulas - most) + 1500)
      return () => window.clearTimeout(ido)
    }
  }, [allapot, indulas]) // eslint-disable-line react-hooks/exhaustive-deps

  // FOMO (elonezetben): a legkisebb keszletu elo drop (vagy az akcio), valtakozo szoveggel
  if (fomo && kinalat) {
    const elo = fomoElemek(kinalat.ajanlatok, most).filter((e) => !e.elfogyott)
    const dropok = elo.filter((e) => e.fajta === 'drop').sort((x, y) => x.ajanlat.szabad - y.ajanlat.szabad)
    const valasztott = dropok[0] ?? elo[0]
    if (valasztott) return <FomoDropGomb elem={valasztott} most={most} />
  }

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

/**
 * A drop gomb FOMO valtozata: pulzalo "elo" gyuru a potty korul, 2-3 mp-enkent
 * felvillano fenyglória, es 3 mp-enkent valto szoveg: "DROP ÉLŐ" -> "MÁR CSAK
 * 20" -> "−25% PADEL" (akcional: "−25% BALTA · MÉG 9 NAP"). Csokkentett
 * mozgasnal nem valt, egyben latszik. Legalabb 44 px magas. A fooldalon a
 * Mai Drophoz gorget, mashol a /drop/ oldalra visz.
 */
function FomoDropGomb({ elem, most }: { elem: FomoElem; most: number }) {
  const a = elem.ajanlat
  const fiok = useFiok()
  const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null
  useKeszletFrissites(elem.fajta === 'drop')
  const sz = dropSzazalek(a)
  const ar = elem.fajta === 'drop' ? fejenkentiAr(a.partner_slug) : null
  const nev = rovidNev(a.partner_slug, a.partner)
  const szovegek =
    elem.fajta === 'drop'
      ? ['Drop élő', `Már csak ${a.szabad}`, `${sz !== null ? `−${sz}% ` : ''}${nev}${ar ? ` ${ar}` : ''}`]
      : ['Drop élő', `${sz !== null ? `−${sz}% ` : ''}${nev} · még ${elem.ig ? naptariNapok(elem.ig, most) : ''} nap`]
  const [i, setI] = useState(0)
  const [keves, setKeves] = useState(false)
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (m?.matches) {
      setKeves(true)
      return
    }
    const ido = window.setInterval(() => setI((x) => x + 1), 3000)
    return () => window.clearInterval(ido)
  }, [])
  const szoveg = keves ? szovegek.slice(0, 2).join(' · ') : szovegek[i % szovegek.length]
  // Az ar (pl. "2 500 Ft/főtől") a szoveg betujevel: a display betuben az "ő" kis meretben "ö"-nek latszik
  const arResz = ar && szoveg.endsWith(` ${ar}`) ? ar : null
  return (
    <a
      href="/drop/"
      className="fs-gomb fs-drop-elo fs-fomo"
      aria-label={`Drop élő: ${szovegek.join(', ')}`}
      onClick={(e) => {
        // Valodi drop kijelentkezve: a regisztracios popup ezzel a droppal
        if (elem.fajta === 'drop' && !belepve && fiok.allapot === 'kint') {
          e.preventDefault()
          regPopupNyitasa(a.id)
          return
        }
        // A fooldalon a Mai Drop kartyahoz gorget
        const cel = document.getElementById('kiemelt-cim')
        if (!cel) return
        e.preventDefault()
        cel.scrollIntoView({ behavior: keves ? 'auto' : 'smooth', block: 'start' })
      }}
    >
      <span className="fs-pont fs-pont-gyuru" aria-hidden="true" />
      <span className="fs-fomo-szoveg" key={keves ? 'all' : i} aria-hidden="true">
        {arResz ? (
          <>
            {szoveg.slice(0, -arResz.length)}
            <span className="fs-fomo-ar">{arResz}</span>
          </>
        ) : (
          szoveg
        )}
      </span>
    </a>
  )
}

function FiokGomb() {
  const fiok = useFiok()
  const kinalat = useKinalat()
  const fomo = useFomo()
  // A tarolot csak a bongeszoben olvassuk (hidratalas utan)
  const [latott, setLatott] = useState<Set<number>>(() => new Set())
  useEffect(() => {
    if (fomo) setLatott(latottAjandekok())
  }, [fomo])

  if (fiok.allapot === 'ismeretlen') {
    return <span className="fs-gomb fs-fiok-hely fs-betolt" aria-hidden="true" />
  }

  // Kijelentkezve: "Regisztráció" kis ajandek ikonnal, ugyanabban a stilusban,
  // mint a Fiókom. Mindig latszik (a "Most nem" utan is). A regisztracios lap
  // nyilik; ott all, hogy a meglevo fiokkal ugyanigy lehet belepni.
  if (fiok.allapot === 'kint') {
    return (
      <button
        type="button"
        className="fs-gomb fs-regisztracio"
        onClick={() => {
          // Nem egy helyrol jon: regisztracio utan nincs visszaut
          visszaTorlese()
          // FOMO (az elesitestol): az uj popup a ket elonnyel
          if (fomo) regPopupNyitasa()
          else regisztracioNyitasa(ajandekMax(kinalat))
        }}
      >
        <AjandekIkon className="fs-ikon" />
        Regisztráció
      </button>
    )
  }

  // Belepve: monogram es "Fiókom"; ajandek jelveny, ha valami var ra
  const w = welcomeAllapot(fiok.igenylesek)
  const vanAjandek = (kinalat?.ajanlatok ?? []).some((a) => a.tipus === 'welcome' && a.szabad > 0)
  const teendo = (valaszthat(w) && vanAjandek ? 1 : 0) + (fiok.igenylesek ?? []).filter(nyitott).length
  const kezdo = (fiok.keresztnev ?? fiok.email ?? '?').trim().charAt(0).toLocaleUpperCase('hu-HU')
  // FOMO: piros potty, ha van uj (meg nem latott) ajandek, amig meg nem nyitja az /ajandek/ oldalt
  const ujAjandek =
    fomo &&
    valaszthat(w) &&
    (kinalat?.ajanlatok ?? []).some((a) => a.tipus === 'welcome' && a.szabad > 0 && !latott.has(a.id))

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
      {ujAjandek ? <span className="fs-uj-potty" aria-label="Új ajándék" /> : null}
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
        <AjandekIkon />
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

/** Ajandek doboz ikon (a Fiókom jelvenyen es a Regisztráció gombon). */
function AjandekIkon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3.5-6-3.5-5 0M12 7c1.5-3.5 6-3.5 5 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
