import { useEffect, useId, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { belepesNyitasa, belepesNyitasaAjandekkal, useFiok } from '../../fiok/fiok'
import { alapAjanlat, useKinalat, ajandekAllapot, kinalatFrissitese, kinalatFrissIdeje } from '../../fiok/kinalat'
import { funnelEsemeny } from '../../fiok/funnel'
import { visszaTorlese } from '../../fiok/vissza'
import { elutasitottaMost } from '../../fiok/bevaltasKeres'
import AjandekKartya, { dropSzazalek, legnagyobbSzazalek, szazalek } from './AjandekKartya'

import MarkaLogo from './MarkaLogo'
import { partnerSorrend } from '../../partner'
import { useEsemenyAtvetel } from '../../fiok/esemeny'
import { regisztraltJelolese, regisztraltMar, rovidNev, useFomo } from '../../fiok/fomo'
import { popupJeloltek, popupSzovegek } from '../../fiok/popupAjanlat'
import FizetettCimke from '../FizetettCimke'
import { dropCelMentese, regPopupBezarasa, useRegPopup } from '../../fiok/regPopup'
import partnersJson from '../../data/partners.json'
import type { Partner } from '../../types'

const partnerAdatok = new Map((partnersJson as Partner[]).map((p) => [p.slug, p]))
const KULCS = 'sq-ajandek-popup'
/** Bezaras utan ennyi ideig nem jon fel ujra: egy nap. */
const SZUNET = 24 * 60 * 60 * 1000
/** Ezeken az oldalakon soha nem jelenik meg. */
// Az esemeny oldalan maga az oldal a felhivas (2026-12-10)
const TILTOTT = ['fiokom', 'adatkezeles', 'ajandek', 'outfitverseny', 'outfitverseny/szabalyzat']

function nemregBezarta(): boolean {
  // Fejlesztoi szerveren (teszteles) nincs egynapos szunet: minden
  // betolteskor ujra feljon. Az eles oldalon marad az egy nap.
  if (import.meta.env.DEV) return false
  try {
    const mikor = Number(localStorage.getItem(KULCS))
    return Number.isFinite(mikor) && Date.now() - mikor < SZUNET
  } catch {
    return false
  }
}

function bezartaMost() {
  try {
    localStorage.setItem(KULCS, String(Date.now()))
  } catch {
    // Tarolo nelkul legfeljebb kovetkezo betolteskor ujra feljon
  }
}

/**
 * Regisztracios popup kijelentkezett latogatonak, az uj rendszerben. Az
 * oldal betoltese utan kb. egy masodperccel jon fel, a hatterben latszik
 * az oldal. Ha bezarja, egy napig nem jon elo ujra. Ha nincs szabad
 * ajandek, nem jelenik meg.
 */
export default function AjandekPopup() {
  const fiok = useFiok()
  const fomo = useFomo()
  const [szabad, setSzabad] = useState(false)
  // Amig az esemeny atveszi a fooldal tetejet, ott nem jon fel magatol (a plakatot takarna)
  const atvetel = useEsemenyAtvetel()
  const [fooldalon, setFooldalon] = useState(false)

  // Aki mar volt belepve ebben a bongeszoben: megjeloljuk. 2026-12-07 ota neki
  // is feljon (a droppal, "Lépj be, és tiéd:", Belépek), lasd RegAblak.
  useEffect(() => {
    if (fiok.allapot === 'bent') regisztraltJelolese()
  }, [fiok.allapot])

  // A tarolot csak a bongeszoben olvassuk, a hidratalas utan
  useEffect(() => {
    const ut = window.location.pathname.replace(/^\/+|\/+$/g, '')
    setFooldalon(ut === '')
    if (!TILTOTT.includes(ut) && !nemregBezarta() && !(!fomo && regisztraltMar())) setSzabad(true)
  }, [])

  const kezi = useRegPopup()
  if (fiok.allapot !== 'kint' || fiok.ablak) return null
  // Kezi megnyitas (Regisztráció gomb, drop gombja): azonnal, a tiltott oldalakon is
  if (kezi.nyitva) {
    return fomo ? <RegAblak drop={kezi.drop} azonnal onBezar={regPopupBezarasa} /> : <Ablak onBezar={regPopupBezarasa} />
  }
  if (!szabad || (atvetel && fooldalon)) return null
  return fomo ? <RegAblak drop={null} onBezar={() => setSzabad(false)} /> : <Ablak onBezar={() => setSzabad(false)} />
}

/**
 * Az uj regisztracios popup (2026-12-07): egyetlen konkret, szukos ajanlat
 * (popupJeloltek: a legnagyobb %, aztan a kevesebb hely, a korabbi
 * hatarido, a partnerek sorrendje), a partner nevevel, a kedvezmennyel
 * (Padelnel a fejenkenti arral es az alapjaval) es az elo szabad hellyel.
 * Megnyitaskor friss keszletet ker; amig nincs friss adat, nem nyilik.
 * Elfogyott ajanlat vagy 0 soha nem latszik, az osszes darab sem.
 *
 * Egy gomb: Regisztrálok. Akinek mar volt fiokja ebben a bongeszoben, annak
 * is feljon, de csak droppal: "Lépj be, és tiéd:" es Belépek (ugyanaz az
 * e-mail kodos lap, uj cimmel regisztral is). Bezaras: X, a lapon kivulre koppintas vagy Esc, egy nap szunet.
 * Ha nincs szabad ajanlat, magatol nem jon fel; kezzel nyitva egy egyszeru
 * regisztracios lap.
 *
 * Fizeto partnernel "Fizetett partnerség" jeloles. A megjelenes a funnelbe megy
 * az ajanlat azonositojaval (szemelyes adat nelkul).
 */
function RegAblak({ drop, azonnal = false, onBezar }: { drop: number | null; azonnal?: boolean; onBezar: () => void }) {
  const kinalat = useKinalat()
  const azon = useId()
  const [lathato, setLathato] = useState(azonnal)
  // Friss keszlet: a megnyitas elott ujratoltjuk; ha nem sikerul, nincs ajanlat
  const [friss, setFriss] = useState<boolean | null>(null)
  const fiokVolt = regisztraltMar()

  useEffect(() => {
    const kezdes = Date.now()
    let el = true
    void kinalatFrissitese().then(() => {
      if (el) setFriss(kinalatFrissIdeje() >= kezdes)
    })
    return () => {
      el = false
    }
  }, [])

  useEffect(() => {
    if (azonnal) return
    const ido = window.setTimeout(() => setLathato(true), 1000)
    return () => window.clearTimeout(ido)
  }, [azonnal])

  const most = Date.now()
  // Akinek mar volt fiokja ebben a bongeszoben, az udvozlo ajandekot nem kaphatja
  // meg ujra: neki csak drop (az ismetelheto is). Ha nincs, magatol nem jon fel.
  const jeloltek = (friss && kinalat ? popupJeloltek(kinalat.ajanlatok, most) : []).filter(
    (a) => !fiokVolt || a.tipus === 'drop',
  )
  // Dropbol nyitva az a drop, ha van belole; kulonben a legjobb
  const valasztott = (drop !== null ? jeloltek.find((a) => a.id === drop) : undefined) ?? jeloltek[0] ?? null
  const szovegek = valasztott ? popupSzovegek(valasztott) : null
  // 2026-12-11: ha a fo ajanlat ajandek (Magic Rooms), a futo drop kis masodik sorban
  const masodik = valasztott?.tipus === 'welcome' ? (jeloltek.find((a) => a.tipus === 'drop') ?? null) : null
  const masodikSzovegek = masodik ? popupSzovegek(masodik) : null
  const fotoFajl = valasztott ? partnerAdatok.get(valasztott.partner_slug)?.venue : undefined
  const foto = fotoFajl ? `/venues/${fotoFajl.replace(/(\.\w+)$/, '-640$1')}` : null

  // Magatol csak szabad ajanlattal; kezzel mindig (ajanlat nelkul az egyszeru lap)
  const nyitva = lathato && friss !== null && (valasztott !== null || azonnal)

  const bezar = () => {
    if (!azonnal) {
      bezartaMost()
      elutasitottaMost()
    }
    onBezar()
  }

  const naplozott = valasztott?.id ?? null
  useEffect(() => {
    if (!nyitva) return
    funnelEsemeny('popup_shown', naplozott)
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === 'Escape') bezar()
    }
    window.addEventListener('keydown', billentyu)
    const feloldas = gorgetesZarolasa()
    return () => {
      window.removeEventListener('keydown', billentyu)
      feloldas()
    }
  }, [nyitva]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!nyitva) return null

  const tovabb = () => {
    onBezar()
    // A popupbol nem egy helyrol jon (a drop celt a regPopup mar elmentette)
    visszaTorlese()
    // Dropnal a feltetelek az igenylesi lepesen vannak: belepes / regisztracio
    // utan oda visz (/drop/, a drop kartyajahoz gorgetve)
    if (valasztott?.tipus === 'drop') dropCelMentese(valasztott.id)
    if (fiokVolt) {
      belepesNyitasa()
      return
    }
    const max = legnagyobbSzazalek((kinalat?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome'))
    const sz = valasztott ? dropSzazalek(valasztott) : null
    const cimke = !valasztott
      ? 'SideQuest'
      : sz !== null
        ? `−${sz}% vár rád`
        : `${rovidNev(valasztott.partner_slug, valasztott.partner)} ${valasztott.tipus === 'drop' ? 'drop' : 'ajándék'} vár rád`
    belepesNyitasaAjandekkal(cimke, max)
  }

  return (
    <div
      className="fiok-retes fiok-retes-attetszo ap-retes"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${azon}-cim`}
      onClick={(e) => {
        if (e.target === e.currentTarget) bezar()
      }}
    >
      <MarkaLogo />
      <div className="fiok-lap mozi-oldal-panel ap-lap">
        <div className="tn-panel-belso mozi-panel fiok-lap-belso ap-belso">
          <span className="ap-fogo" aria-hidden="true" />
          <button type="button" className="fiok-zaro" onClick={bezar} aria-label="Bezárás">
            <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </button>
          {valasztott && szovegek ? (
            <>
              {szovegek.fizetett ? <FizetettCimke className="pp-fizetett" /> : null}
              <h2 id={`${azon}-cim`} className="sr-only">
                {fiokVolt ? 'Lépj be, és kérd a kedvezményt' : 'Regisztrálj, és kérd a kedvezményt'}
              </h2>
              {foto ? <div className="pp-foto" style={{ backgroundImage: `url(${foto})` }} role="img" aria-label={valasztott.partner} /> : null}
              {szovegek.ar ? (
                <p className="pp-ar">
                  {szovegek.regiAr ? (
                    <>
                      <s className="pp-regi-ar">
                        <span className="sr-only">Rendes ár: </span>
                        {szovegek.regiAr}
                      </s>
                      <span className="pp-nyil" aria-hidden="true">
                        →
                      </span>
                    </>
                  ) : null}
                  <strong className="pp-uj-ar">{szovegek.ar}</strong>
                </p>
              ) : null}
              <p className="pp-sor">{szovegek.sor}</p>
              {/* Ajandeknal: mit kapsz (pl. "50% az egész csapatnak") */}
              {valasztott.tipus === 'welcome' ? <p className="pp-alsor">Regisztrációs ajándék: {valasztott.szoveg}</p> : null}
            </>
          ) : (
            <>
              <h2 id={`${azon}-cim`} className="tn-panel-cim ap-cim">
                <span className="tn-felirat tn-felirat-kicsi tn-felirat-sotet mozi-fejlec">
                  <span className="tn-felirat-elso">{fiokVolt ? 'Lépj be' : 'Regisztrálj ingyen'}</span>
                </span>
              </h2>
              <p className="ap-szoveg">Limitált ajánlatok budapesti helyekre, csak regisztráltaknak.</p>
            </>
          )}
          <p className="pp-kicsi">Ingyenes regisztráció, csak e-mail cím kell. 16 éves kortól.</p>
          {masodik && masodikSzovegek ? (
            <a className="pp-masodik" href="/drop/" onClick={() => onBezar()}>
              Most fut a {masodik.partner} drop is{masodikSzovegek.ar ? `: ${masodikSzovegek.ar}` : ''}{'\u00a0→'}
            </a>
          ) : null}
          <button type="button" className="tn-kapszula mozi-gomb ap-cta pp-cta" onClick={tovabb}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">
              {valasztott ? (fiokVolt ? 'Belépek és kérem' : 'Kérem a kedvezményt') : fiokVolt ? 'Belépek' : 'Regisztrálok'}
            </span>
            <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

function Ablak({ onBezar }: { onBezar: () => void }) {
  const kinalat = useKinalat()
  const azon = useId()
  const [lathato, setLathato] = useState(false)

  // Az udvozlo ajandekok a kinalat RPC-bol. Az elfogyott vagy lejart is
  // latszik (szurken, a lista vegen); a popup csak akkor jon fel, ha van
  // valaszthato.
  const most = Date.now()
  const ajanlatok = (kinalat?.ajanlatok ?? [])
    .filter((a) => a.tipus === 'welcome')
    .sort(
      (x, y) =>
        Number(ajandekAllapot(x, most) !== 'szabad') - Number(ajandekAllapot(y, most) !== 'szabad') ||
        partnerSorrend(x.partner_slug) - partnerSorrend(y.partner_slug),
    )
  const valaszthatok = ajanlatok.filter((a) => ajandekAllapot(a, most) === 'szabad')

  useEffect(() => {
    const ido = window.setTimeout(() => setLathato(true), 1000)
    return () => window.clearTimeout(ido)
  }, [])

  const nyitva = lathato && valaszthatok.length > 0

  const mostNem = () => {
    bezartaMost()
    // Ezen a latogataskor a "Beváltom" mar nem kerdez regisztraciot
    elutasitottaMost()
    onBezar()
  }

  useEffect(() => {
    if (!nyitva) return
    funnelEsemeny('popup_shown')
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === 'Escape') mostNem()
    }
    window.addEventListener('keydown', billentyu)
    // iOS-on is biztos zar, lasd gorgetesZar.ts
    const feloldas = gorgetesZarolasa()
    return () => {
      window.removeEventListener('keydown', billentyu)
      feloldas()
    }
  }, [nyitva]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!nyitva) return null

  // A belepo lap tetejen a valasztott ajandek matricaja: sorra koppintva
  // annak a szazaleka, a nagy gombbal a legnagyobb
  const regisztral = (cimke: string) => {
    onBezar()
    // A popupbol nem egy helyrol jon: regisztracio utan nincs visszaut
    visszaTorlese()
    belepesNyitasaAjandekkal(cimke, max)
  }
  // Ha minden ajanlatnal ugyanannyi a bevaltasi ido, kiirjuk
  // (Beváltási ablakos ajandeknal, pl. csak dec. 3-ig, nem igaz, ezert akkor nincs)
  const napok = new Set(valaszthatok.map((a) => a.ervenyes_nap))
  const nap = napok.size === 1 && !valaszthatok.some((a) => a.bevalthato_ig) ? [...napok][0] : null

  // A legnagyobb welcome szazalek a cimbe
  const max = legnagyobbSzazalek(ajanlatok)

  // Osszevetes a sima (alap) kedvezmennyel ugyanezeknel a helyeknel. Ha
  // nincs mihez merni, vagy nem nagyobb, a sor elmarad.
  const alapok = valaszthatok
    .map((a) => szazalek(alapAjanlat(kinalat, a.partner_slug)))
    .filter((x): x is number => x !== null)
  const alapMin = alapok.length > 0 ? Math.min(...alapok) : null
  const alapMax = alapok.length > 0 ? Math.max(...alapok) : null
  const osszevetes =
    max !== null && alapMin !== null && alapMax !== null && max > alapMax
      ? `A sima kedvezmény ${alapMin === alapMax ? alapMin : `${alapMin}-${alapMax}`}%, ez akár ${max}%`
      : null

  return (
    <div
      className="fiok-retes fiok-retes-attetszo ap-retes"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${azon}-cim`}
      onClick={(e) => {
        if (e.target === e.currentTarget) mostNem()
      }}
    >
      <MarkaLogo />
      <div className="fiok-lap mozi-oldal-panel ap-lap">
        <div className="tn-panel-belso mozi-panel fiok-lap-belso ap-belso">
          <span className="ap-fogo" aria-hidden="true" />
          <button type="button" className="fiok-zaro" onClick={mostNem} aria-label="Bezárás">
            <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </button>

          <p className="ap-cimke">Ingyenes · csak e-mail kell</p>
          {/* A Felirat sotet valtozatanak osztalyai, hogy a szazalek kulon szint kaphasson */}
          <h2 id={`${azon}-cim`} className="tn-panel-cim ap-cim">
            <span className="tn-felirat tn-felirat-kicsi tn-felirat-sotet mozi-fejlec">
              <span className="tn-felirat-elso">
                {max !== null ? (
                  <>
                    Akár <span className="ap-cim-szam">{max}%</span> kedvezmény ajándékba
                  </>
                ) : (
                  'Kedvezmény ajándékba'
                )}
              </span>
            </span>
          </h2>
          <p className="ap-szoveg">
            Regisztrálj, és válassz egy helyet. Egyszer használhatod{nap ? `, ${nap} napig` : ''}.
          </p>

          <ul className="ap-lista">
            {ajanlatok.map((a, i) => {
              const sz = szazalek(a)
              const all = ajandekAllapot(a, most)
              return (
                <li key={a.id} style={{ '--ap-sor': i } as React.CSSProperties}>
                  <AjandekKartya
                    ajanlat={a}
                    max={max}
                    elfogyott={all !== 'szabad'}
                    alsoSor={all === 'lejart' ? 'Lejárt' : all === 'elfogyott' ? 'Elfogyott' : undefined}
                    onClick={() => regisztral(sz !== null ? `−${sz}% vár rád` : 'Ajándék vár rád')}
                  />
                </li>
              )
            })}
          </ul>

          {osszevetes ? <p className="ap-osszevetes">{osszevetes}</p> : null}

          <button
            type="button"
            className="tn-kapszula mozi-gomb ap-cta"
            onClick={() => regisztral(max !== null ? `Akár −${max}% vár rád` : 'Ajándék vár rád')}
          >
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Kérem az ajándékom</span>
            <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="fiok-masodlagos ap-also">
            <button type="button" className="fiok-szoveggomb" onClick={mostNem}>
              Most nem
            </button>
            <span className="ap-megjegyzes">Jelszó nem kell</span>
          </div>
        </div>
      </div>
    </div>
  )
}
