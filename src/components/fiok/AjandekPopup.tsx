import { useEffect, useId, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { belepesNyitasa, belepesNyitasaAjandekkal, useFiok } from '../../fiok/fiok'
import { alapAjanlat, useKinalat, ajandekAllapot } from '../../fiok/kinalat'
import { funnelEsemeny } from '../../fiok/funnel'
import { visszaTorlese } from '../../fiok/vissza'
import { elutasitottaMost } from '../../fiok/bevaltasKeres'
import AjandekKartya, { dropSzazalek, legnagyobbSzazalek, szazalek } from './AjandekKartya'

import MarkaLogo from './MarkaLogo'
import { partnerSorrend } from '../../partner'
import { fomoElemek, regisztraltJelolese, regisztraltMar, useFomo } from '../../fiok/fomo'
import { regPopupBezarasa, useRegPopup } from '../../fiok/regPopup'
const KULCS = 'sq-ajandek-popup'
/** Bezaras utan ennyi ideig nem jon fel ujra: egy nap. */
const SZUNET = 24 * 60 * 60 * 1000
/** Ezeken az oldalakon soha nem jelenik meg. */
const TILTOTT = ['fiokom', 'adatkezeles', 'ajandek']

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

  // Aki mar volt belepve ebben a bongeszoben, annak nem jon fel ujra (FOMO kapcsolo mogott)
  useEffect(() => {
    if (fiok.allapot === 'bent') regisztraltJelolese()
    if (fomo && regisztraltMar()) setSzabad(false)
  }, [fiok.allapot, fomo])

  // A tarolot csak a bongeszoben olvassuk, a hidratalas utan
  useEffect(() => {
    const ut = window.location.pathname.replace(/^\/+|\/+$/g, '')
    if (!TILTOTT.includes(ut) && !nemregBezarta() && !(fomo && regisztraltMar())) setSzabad(true)
  }, [])

  const kezi = useRegPopup()
  if (fiok.allapot !== 'kint' || fiok.ablak) return null
  // Kezi megnyitas (Regisztráció gomb, drop gombja): azonnal, a tiltott oldalakon is
  if (kezi.nyitva) {
    return fomo ? <RegAblak drop={kezi.drop} azonnal onBezar={regPopupBezarasa} /> : <Ablak onBezar={regPopupBezarasa} />
  }
  if (!szabad) return null
  return fomo ? <RegAblak drop={null} onBezar={() => setSzabad(false)} /> : <Ablak onBezar={() => setSzabad(false)} />
}

/**
 * Az uj regisztracios popup (FOMO, az elesitestol mindenkinek): "Regisztrálj,
 * és tiéd:" (1) az udvozlo ajandek, (2) a limitalt dropok, mindketto elo
 * szamokkal. Dropbol nyitva a drop all elol, az ajandek masodiknak. Csak
 * valodi szam; elfogyott sor kimarad, 0 soha nem latszik. Akinek mar volt
 * fiokja ebben a bongeszoben, annak a gomb a belepest nyitja.
 */
function RegAblak({ drop, azonnal = false, onBezar }: { drop: number | null; azonnal?: boolean; onBezar: () => void }) {
  const kinalat = useKinalat()
  const azon = useId()
  const [lathato, setLathato] = useState(azonnal)
  const most = Date.now()
  const ajandekok = (kinalat?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome')
  const szabadAjandekok = ajandekok.filter((a) => ajandekAllapot(a, most) === 'szabad')
  const max = legnagyobbSzazalek(ajandekok)
  const legszukosebb = szabadAjandekok.length > 0 ? Math.min(...szabadAjandekok.map((a) => a.szabad)) : null
  const dropok = fomoElemek(kinalat?.ajanlatok ?? [], most)
    .filter((e) => e.fajta === 'drop' && !e.elfogyott)
    .sort((x, y) => x.ajanlat.szabad - y.ajanlat.szabad)
  const okDrop = drop !== null ? (dropok.find((e) => e.ajanlat.id === drop) ?? null) : null
  const foDrop = okDrop ?? dropok[0] ?? null
  const fiokVolt = regisztraltMar()

  useEffect(() => {
    if (azonnal) return
    const ido = window.setTimeout(() => setLathato(true), 1000)
    return () => window.clearTimeout(ido)
  }, [azonnal])

  const nyitva = lathato && kinalat !== null && (szabadAjandekok.length > 0 || dropok.length > 0 || azonnal)

  const mostNem = () => {
    if (!azonnal) {
      bezartaMost()
      elutasitottaMost()
    }
    onBezar()
  }

  useEffect(() => {
    if (!nyitva) return
    funnelEsemeny('popup_shown')
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === 'Escape') mostNem()
    }
    window.addEventListener('keydown', billentyu)
    const feloldas = gorgetesZarolasa()
    return () => {
      window.removeEventListener('keydown', billentyu)
      feloldas()
    }
  }, [nyitva]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!nyitva) return null

  const dropSz = foDrop ? dropSzazalek(foDrop.ajanlat) : null
  const dropSzoveg = foDrop
    ? `${dropSz !== null ? `−${dropSz}% ` : ''}${foDrop.ajanlat.partner}, már csak ${foDrop.ajanlat.szabad} db`
    : null
  const ajandekSor =
    szabadAjandekok.length > 0
      ? {
          cim: okDrop ? `Plusz üdvözlő ajándék akár −${max}%` : `Üdvözlő ajándék, akár −${max}%`,
          elo: legszukosebb !== null ? `már csak ${legszukosebb} maradt` : null,
        }
      : null
  const dropSor = okDrop
    ? { cim: `${dropSz !== null ? `−${dropSz}% ` : ''}${okDrop.ajanlat.partner}, limitált drop`, elo: `már csak ${okDrop.ajanlat.szabad} db, csak regisztráltaknak` }
    : { cim: 'Limitált dropok, csak regisztráltaknak', elo: dropSzoveg ? `most: ${dropSzoveg}` : 'hetente új ajánlatok' }
  const sorok = (okDrop ? [dropSor, ajandekSor] : [ajandekSor, dropSor]).filter(
    (x): x is { cim: string; elo: string | null } => x !== null,
  )

  const tovabb = () => {
    onBezar()
    // A popupbol nem egy helyrol jon (a drop celt a regPopup mar elmentette)
    visszaTorlese()
    if (fiokVolt) belepesNyitasa()
    else belepesNyitasaAjandekkal(okDrop && dropSz !== null ? `−${dropSz}% drop vár rád` : max !== null ? `Akár −${max}% vár rád` : 'Ajándék vár rád', max)
  }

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
          <h2 id={`${azon}-cim`} className="tn-panel-cim ap-cim">
            <span className="tn-felirat tn-felirat-kicsi tn-felirat-sotet mozi-fejlec">
              <span className="tn-felirat-elso">Regisztrálj, és tiéd:</span>
            </span>
          </h2>
          <ol className="rp-lista">
            {sorok.map((s, i) => (
              <li key={s.cim} className="rp-sor">
                <span className="rp-szam" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="rp-szoveg">
                  <strong className="rp-cim">{s.cim}</strong>
                  {s.elo ? <span className="rp-elo">{s.elo}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          <button type="button" className="tn-kapszula mozi-gomb ap-cta" onClick={tovabb}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{fiokVolt ? 'Belépek' : 'Regisztrálok'}</span>
            <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <p className="rp-kicsi">Ingyenes, 16 éves kortól. Csak e-mail cím kell.</p>
          <div className="fiok-masodlagos ap-also">
            <button type="button" className="fiok-szoveggomb" onClick={mostNem}>
              Most nem
            </button>
          </div>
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
