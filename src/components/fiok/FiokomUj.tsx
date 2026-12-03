import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import BelepesAblak from './BelepesAblak'
import Kodjaim, { Visszaadas } from './Kodjaim'
import RejtettKod from './RejtettKod'
import AjandekFoglalas from './AjandekFoglalas'
import DropErtesites from './DropErtesites'
import { bevalthatoMost, korlatMondat, mikorFelulir, mikortolGomb, vanKorlat } from '../../fiok/napkorlat'
import { legnagyobbSzazalek, szazalek } from './AjandekKartya'
import KodJegy from './KodJegy'
import { nevFormazas } from '../../fiok/nev'
import { kepernyoEl, partnerek, useBevaltas, usePartnerNev } from './BevaltasFolyamat'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import {
  FiokHiba,
  belepesNyitasa,
  fiokTorlese,
  igenylesekBetoltese,
  kijelentkezes,
  tesztBevaltasokTorlese,
  marketingBeallitasa,
  useFiok,
  welcomeAllapot,
  type Igenyles,
  type WelcomeAllapot,
} from '../../fiok/fiok'
import { ajandekAllapot, hataridoNap, useKinalat, useSzerverIdo } from '../../fiok/kinalat'
import { naptariNapok, oraPercMp, useFomo } from '../../fiok/fomo'
import type { Ajanlat } from '../../fiok/kinalat'

const NAPON = ['', 'Hétfőn', 'Kedden', 'Szerdán', 'Csütörtökön', 'Pénteken', 'Szombaton', 'Vasárnap']
const NAPIG = ['', 'hétfőig', 'keddig', 'szerdáig', 'csütörtökig', 'péntekig', 'szombatig', 'vasárnapig']

/** A het napja budapesti ido szerint, 1 = hetfo. */
function hetNapja(ms: number): number {
  const nev = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', weekday: 'short' }).format(ms)
  return ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(nev)
}

/**
 * FOMO a napkorlatos ajandeknal (Baltadobálás 50%, nov. 30. - dec. 3., hetfotol
 * csutortokig): az ablak elott "Hétfőn indul! Foglalj MA időpontot, ...", az
 * ablakban "Már csak X napod van, csak csütörtökig!", az utolso napon
 * visszaszamlalas ejfelig. Csak valodi datumokbol.
 */
function NapkorlatFomo({ a, most }: { a: Ajanlat; most: number }) {
  const tol = a.bevalthato_tol ? Date.parse(a.bevalthato_tol) : null
  const ig = a.bevalthato_ig ? Date.parse(a.bevalthato_ig) : null
  if (tol !== null && most < tol) {
    const kozel = tol - most < 7 * NAP_MS
    return (
      <p className="kj-sor kj-sor-eros fk-fomo-sor">
        {kozel ? `${NAPON[hetNapja(tol)]} indul!` : `Indul: ${hataridoNap(a.bevalthato_tol!)}.`} Foglalj MA időpontot, online
        legalább 24 órával előre kell.
      </p>
    )
  }
  if (ig !== null && most <= ig) {
    // Kezzel megadott ablak (pl. ket kulon het): a darabszam felrevezetne; a pontos
    // szoveget a korlat sor (korlatMondat) mar kiirja, itt nem ismeteljuk
    if (mikorFelulir(a)) return null
    const napok = naptariNapok(ig, most)
    // Az utolso napon a felso "MA LEJÁR" sav es a visszaszamlalas mar elmondja
    return napok <= 0 ? null : (
      <p className="kj-sor kj-sor-eros fk-fomo-sor">
        Már csak {napok + 1} napod van, csak {NAPIG[hetNapja(ig)]}!
      </p>
    )
  }
  return null
}

import MarkaLogo from './MarkaLogo'
const NAP_MS = 24 * 60 * 60 * 1000

/**
 * A Fiókom oldal az uj rendszerben (csak ?uj=1 / tesztelo, amig nincs
 * elesites): a jatekos "felszerelese". Fent a jatekos kartya (a nev
 * nagyban, es hany kedvezmenyt valtott be), alatta az udvozlo ajandek mint
 * kulonleges zsakmany, a Kódjaim jegyek (perforacioval, pecsettel), legalul
 * a beallitasok (e-mail, heti tippek, kijelentkezes, torles). A beváltás, a
 * valasztas es a torles logikaja ugyanaz, mint eddig; ez csak a megjelenes.
 */
export default function FiokomUj() {
  const fiok = useFiok()
  const bevaltas = useBevaltas()
  const w = welcomeAllapot(fiok.igenylesek)

  const betolt = fiok.allapot === 'ismeretlen' || (fiok.allapot === 'bent' && fiok.email === null)
  const kesz = fiok.allapot === 'bent' && fiok.keresztnev !== null && fiok.email !== null

  // Az emlekezteto e-mail linkje (/fiokom/#kod-<igenyles>): ha betoltottek az
  // igenylesek (belepes utan is), a kodhoz gorget es roviden kiemeli
  const ugrott = useRef(false)
  useEffect(() => {
    if (ugrott.current || !kesz || !fiok.igenylesek) return
    const cel = /^#kod-([0-9a-f-]{36})$/i.exec(window.location.hash)?.[1]
    if (!cel) return
    const ido = window.setTimeout(() => {
      const elem = document.getElementById(`kod-${cel}`)
      if (!elem) return
      ugrott.current = true
      const keves = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      elem.scrollIntoView({ block: 'center', behavior: keves ? 'auto' : 'smooth' })
      elem.classList.add('kj-kiemelve')
      window.setTimeout(() => elem.classList.remove('kj-kiemelve'), 2500)
    }, 200)
    return () => window.clearTimeout(ido)
  }, [kesz, fiok.igenylesek])

  return (
    <div className="relative min-h-dvh fk-oldal">
      <div className="oldal-hatter" />
      <div className="fk-felso-sotet" aria-hidden="true" />

      <div className="tartalom-szakasz">
        <div className="tartalom-arnyek" />

        <main className="fk-tartalom" aria-busy={betolt || (kesz && fiok.igenylesek === null)}>
          <a href="/" className="fk-vissza">
            <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
              <path d="M19 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Vissza a SideQuest oldalára
          </a>

          {/* A latszo cim a jatekos neve; az oldal neve a kepernyoolvasonak */}
          <h1 className="sr-only">Fiókom</h1>

          {betolt ? <Vaz /> : null}

          {fiok.allapot === 'kint' ? (
            <section className="fk-kartya">
              <h2 className="fk-szakasz-cim">Nem vagy belépve</h2>
              <p className="fk-szoveg">Lépj be az e-mail-címeddel, egy 6 jegyű kóddal. Jelszó nem kell.</p>
              <button type="button" className="tn-kapszula mozi-gomb ap-cta fk-fo-gomb" onClick={belepesNyitasa}>
                <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Belépés</span>
              </button>
            </section>
          ) : null}

          {fiok.allapot === 'bent' && fiok.keresztnev === null && fiok.email !== null ? (
            <>
              <JatekosKartya nev={null} igenylesek={null} />
              <section className="fk-kartya">
                <h2 className="fk-szakasz-cim">Még egy lépés</h2>
                <p className="fk-szoveg">Még nem adtad meg a keresztneved. Ehhez kell a kedvezmények beváltásához.</p>
                <button type="button" className="tn-kapszula mozi-gomb ap-cta fk-fo-gomb" onClick={belepesNyitasa}>
                  <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Kitöltöm</span>
                </button>
              </section>
              <Beallitasok email={fiok.email} tippek={false} />
            </>
          ) : null}

          {kesz ? (
            <>
              <JatekosKartya nev={fiok.keresztnev} igenylesek={fiok.igenylesek} />

              {fiok.igenylesek === null ? (
                <>
                  <VazKartya magas />
                  <VazKartya />
                </>
              ) : fiok.igenylesHiba ? (
                <BetoltesiHiba />
              ) : (
                <>
                  <Ajandek w={w} onBevalt={bevaltas.inditas} dolgozik={bevaltas.dolgozik} />
                  <Kodjaim
                    onBevalt={bevaltas.inditas}
                    dolgozik={bevaltas.dolgozik}
                    hiba={bevaltas.hiba}
                    rejtett={w?.statusz === 'aktiv' ? (w.igenyles?.id ?? null) : null}
                  />
                </>
              )}

              <Beallitasok email={fiok.email} tippek />
            </>
          ) : null}
        </main>
      </div>

      {bevaltas.elemek}
      <BelepesAblak />
    </div>
  )
}

/**
 * Jatekos kartya: a nev nagyban (formazva, "ANdris" -> "Andris"), alatta egy
 * valodi adat: hany kedvezmenyt valtott be eddig (ha legalabb egyet).
 */
function JatekosKartya({ nev, igenylesek }: { nev: string | null; igenylesek: Igenyles[] | null }) {
  const bevaltott = (igenylesek ?? []).filter((c) => c.bevaltva !== null && !c.visszaadva).length
  return (
    <header className="fk-jatekos">
      <p className="fk-jatekos-nev">{nev ? nevFormazas(nev) : 'Szia!'}</p>
      {bevaltott > 0 ? (
        <p className="fk-jatekos-stat">
          <strong>{bevaltott}</strong> kedvezményt váltottál be eddig
        </p>
      ) : null}
    </header>
  )
}

/** Betoltes kozben: a fejlec es ket kartya korvonala. */
function Vaz() {
  return (
    <>
      <div className="fk-jatekos" aria-hidden="true">
        <span className="fk-vaz fk-vaz-nev" />
      </div>
      <VazKartya magas />
      <VazKartya />
      <p className="sr-only" role="status">
        Betöltés...
      </p>
    </>
  )
}

function VazKartya({ magas }: { magas?: boolean }) {
  return (
    <div className="fk-kartya fk-vaz-kartya" aria-hidden="true">
      <span className="fk-vaz fk-vaz-cim" />
      <span className={`fk-vaz fk-vaz-doboz${magas ? ' fk-vaz-doboz-magas' : ''}`} />
      <span className="fk-vaz fk-vaz-sor" />
    </div>
  )
}

function BetoltesiHiba() {
  const [dolgozik, setDolgozik] = useState(false)
  return (
    <section className="fk-kartya fk-hiba-kartya" role="alert">
      <span className="fk-hiba-ikon" aria-hidden="true">
        !
      </span>
      <h2 className="fk-szakasz-cim">Ez most nem jött össze</h2>
      <p className="fk-szoveg">Nem sikerült betölteni a kódjaidat. Nézd meg, van-e net, és próbáld újra.</p>
      <button
        type="button"
        className="fk-gomb-masod"
        disabled={dolgozik}
        onClick={async () => {
          setDolgozik(true)
          await igenylesekBetoltese().catch(() => {})
          setDolgozik(false)
        }}
      >
        {dolgozik ? 'Pillanat...' : 'Újrapróbálom'}
      </button>
    </section>
  )
}

/** Hany nap van meg hatra (felfele kerekitve, legalabb 0). */
const hatraNap = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / NAP_MS))

/**
 * Az udvozlo ajandek kartyaja negy allapotban:
 *   nincs:     kek kartya "akár X%" matricaval, gomb az /ajandek/ oldalra
 *   aktiv:     a valasztott hely kartyaja, hatarido, kod vagy beváltás gomb
 *   lejart:    halvany, rovid uzenet; ujra valaszthat (eddig is igy volt)
 *   bevaltott: halvany, rovid uzenet
 */
function Ajandek({
  w,
  onBevalt,
  dolgozik,
}: {
  w: WelcomeAllapot | null
  onBevalt: (c: Igenyles) => void
  dolgozik: boolean
}) {
  const kinalat = useKinalat()
  const nev = usePartnerNev()
  const fomo = useFomo()
  const most = useSzerverIdo(kinalat?.eltolas ?? 0, fomo && w?.statusz === 'aktiv')
  if (!w) return null

  // Meg nem valasztott: ugyanaz a jegy, sotet valtozat, a legnagyobb ajandek %-aval
  if (w.statusz === 'nincs') {
    const max = legnagyobbSzazalek((kinalat?.ajanlatok ?? []).filter((a) => a.tipus === 'welcome'))
    // FOMO: ha minden elfogyott vagy lejart, kartya helyett egy mondat
    const vanSzabad = (kinalat?.ajanlatok ?? []).some((a) => a.tipus === 'welcome' && ajandekAllapot(a, most) === 'szabad')
    if (fomo && kinalat && !vanSzabad) {
      return (
        <section className="fk-ajandek-szakasz" aria-label="Üdvözlő ajándék">
          <p className="fk-szoveg fk-nincs-ajandek">Most nincs elérhető ajándék, szólunk, ha lesz új.</p>
        </section>
      )
    }
    return (
      <section className="fk-ajandek-szakasz" aria-labelledby="ajandek-cim">
        <KodJegy
          valtozat="zsakmany"
          CimElem="h2"
          cimId="ajandek-cim"
          hely="Üdvözlő ajándék"
          kedvezmeny={max !== null ? `${max}%` : null}
          kedvezmenyFelette={max !== null ? 'akár' : undefined}
        >
          {fomo ? (
            <a className="fk-ajandek-link" href="/ajandek/">
              Még nem választottál üdvözlő ajándékot →
            </a>
          ) : (
            <p className="fk-szoveg">Egyszeri ajándék a regisztrációért: válassz egy helyet, és ott beváltod a kedvezményt.</p>
          )}
          <a className="tn-kapszula mozi-gomb fk-zsakmany-cta" href="/ajandek/">
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{fomo ? 'Megnézem' : 'Ajándék választása'}</span>
            <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </KodJegy>
      </section>
    )
  }

  const c = w.igenyles
  if (!c) return null
  const hely = nev(c.partner_slug)
  const sz = szazalek({ jelveny: null, szoveg: c.szoveg })
  const partner = partnerek.get(c.partner_slug)
  const kep = partner?.venue ? `/venues/${partner.venue.replace(/(\.\w+)$/, '-640$1')}` : null

  // Online kodnal (pl. Pixity) a kod kiadasa mar beváltás, de a lejaratig a
  // kod itt marad, mint az aktiv ajandek
  const kodEl = c.kod !== null && Date.parse(c.lejarat) > Date.now()
  if (w.statusz === 'aktiv' || (w.statusz === 'bevaltott' && kodEl)) {
    const ajanlat = kinalat?.ajanlatok.find((a) => a.id === c.offer_id) ?? null
    const korlat = ajanlat && vanKorlat(ajanlat) ? ajanlat : null
    // Napkorlat (Baltadobalas: csak hetfotol csutortokig): a gomb csak az ablakban aktiv
    const ma = korlat && !c.kod ? bevalthatoMost(korlat, c.lejarat, Date.now()) : 'ok'
    const napok = hatraNap(c.lejarat)
    const hatra = napok <= 1 ? `Utolsó nap: ${hataridoNap(c.lejarat)}` : `Még ${napok} nap · ${hataridoNap(c.lejarat)}-ig`
    const foglalas = partnerek.get(c.partner_slug)?.bookingUrl
    // FOMO: elo visszaszamlalas a lejaratig, az utolso 24 oraban felul sav
    const lejarIg = Date.parse(c.lejarat) - most
    const elotteNapkorlat = Boolean(korlat && !c.kod && korlat.bevalthato_tol && most < Date.parse(korlat.bevalthato_tol))
    return (
      <section className="fk-ajandek-szakasz" aria-label="Üdvözlő ajándék">
        <KodJegy
          id={`kod-${c.id}`}
          valtozat="zsakmany"
          kep={kep}
          CimElem="h2"
          hely={hely}
          alcim="Üdvözlő ajándék"
          kedvezmeny={sz !== null ? `−${sz}%` : null}
          pecset="aktiv"
        >
          {fomo && lejarIg > 0 && lejarIg < NAP_MS ? <p className="fk-fomo-sav">Ma lejár, ne hagyd elveszni!</p> : null}
          {fomo && lejarIg > 0 ? (
            <p className="kj-sor kj-sor-eros fk-fomo-ido" role="timer" aria-live="off">
              {lejarIg >= NAP_MS ? `Még ${Math.floor(lejarIg / NAP_MS)} nap ` : 'Még '}
              <span className="fomo-ora">{oraPercMp(lejarIg % NAP_MS)}</span>
              {` · ${hataridoNap(c.lejarat)}-ig`}
            </p>
          ) : (
            <p className="kj-sor kj-sor-eros">{hatra}</p>
          )}
          {fomo && korlat && !c.kod ? <NapkorlatFomo a={korlat} most={most} /> : null}
          {c.kod ? (
            <>
              {/* Elrejtve, "Mutasd a kódom" (megerositessel); utana a kod, "Foglalj itt" es a lejarat */}
              <RejtettKod igenyles={c} />
              <p className="kj-sor">1 kód / foglalás.{ajanlat?.feltetel ? ` ${ajanlat.feltetel}` : ''}</p>
            </>
          ) : (
            <>
              {korlat ? <p className="kj-sor">{korlatMondat(korlat)}</p> : null}
              {fomo && elotteNapkorlat && foglalas ? (
                // FOMO: az ablak elott a fo gomb a foglalas
                <a className="tn-kapszula mozi-gomb fk-zsakmany-cta" href={foglalas} target="_blank" rel="noopener noreferrer">
                  <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Időpontfoglalás ↗</span>
                </a>
              ) : (
                <AjandekFoglalas ajanlat={korlat} />
              )}
              <button
                type="button"
                className="tn-kapszula mozi-gomb fk-zsakmany-cta"
                onClick={() => onBevalt(c)}
                disabled={dolgozik || ma !== 'ok'}
              >
                <span className="tn-gomb-felirat tn-gomb-felirat-sotet">
                  {ma === 'elotte' ? mikortolGomb(korlat!) : ma === 'ma_nem' ? 'Ma nem váltható be' : 'Beváltom a pultnál'}
                </span>
              </button>
            </>
          )}
          {/* Mégsem kell: a hely visszakerul, es ujra valaszthat (ugyanazt is) */}
          {c.bevaltva === null && !c.felfedve ? (
            <div className="aj-visszaadas">
              <Visszaadas igenyles={c} />
            </div>
          ) : null}
        </KodJegy>
      </section>
    )
  }

  // Lejart vagy beváltott: ugyanaz a jegy, halvanyan, pecsettel
  const el = kepernyoEl(c)
  return (
    <section className="fk-ajandek-szakasz" aria-label="Üdvözlő ajándék">
      <KodJegy
        id={`kod-${c.id}`}
        valtozat="zsakmany"
        halvany
        CimElem="h2"
        hely={hely}
        alcim="Üdvözlő ajándék"
        kedvezmeny={sz !== null ? `−${sz}%` : null}
        pecset={w.statusz === 'lejart' ? 'lejart' : 'bevaltott'}
      >
        <p className="kj-sor">
          {w.statusz === 'lejart' && fomo
            ? 'A helyed visszakerült. Válassz másikat, ha van még.'
            : w.statusz === 'lejart'
            ? c.kod
              ? `${hataridoNap(c.lejarat)}-ig volt érvényes. Választhatsz újat.`
              : `Nem váltottad be ${hataridoNap(c.lejarat)}-ig. Választhatsz újat.`
            : 'Az üdvözlő ajándék egyszeri, ez megvolt.'}
        </p>
        {w.statusz === 'lejart' ? (
          <a className="tn-kapszula mozi-gomb fk-zsakmany-cta" href="/ajandek/">
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Új ajándék választása</span>
          </a>
        ) : null}
        {el ? (
          <button type="button" className="fk-gomb-masod" onClick={() => onBevalt(c)} disabled={dolgozik}>
            Aktív beváltás megnyitása
          </button>
        ) : null}
      </KodJegy>
    </section>
  )
}

/**
 * Heti tippek e-mailben: a regisztracional kulon, nem kotelezoen kert
 * hozzajarulas. Itt barmikor be- es kikapcsolhato (GDPR: a visszavonas
 * legyen olyan konnyu, mint a megadas).
 */
function HetiTippek() {
  const fiok = useFiok()
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)

  const valtas = async (be: boolean) => {
    setDolgozik(true)
    setHiba(null)
    try {
      await marketingBeallitasa(be)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült menteni. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  return (
    <div className="fk-beallitas-sor" aria-labelledby="tippek-cim">
      <h2 id="tippek-cim" className="fk-beallitas-cim">
        Heti tippek
      </h2>
      <label className="fk-kapcsolo">
        <span className="fk-kapcsolo-szoveg">
          Kérek heti tippeket emailben
          <small>Programötletek és új kedvezmények, hetente egyszer. Bármikor kikapcsolhatod.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={fiok.marketing}
          onChange={(e) => void valtas(e.target.checked)}
          disabled={dolgozik}
        />
        <span className="fk-kapcsolo-sin" aria-hidden="true" />
      </label>
      {hiba ? (
        <p className="mozi-hiba" role="alert">
          {hiba}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Beallitasok az oldal aljan, kartya nelkul, a falon: a belepett e-mail, a
 * heti tippek kapcsoloja, a kijelentkezes es a fioktorles.
 */
function Beallitasok({ email, tippek }: { email: string | null; tippek: boolean }) {
  return (
    <section className="fk-beallitasok" aria-label="Beállítások">
      {email ? (
        <p className="fk-beallitas-email">
          Belépve: <span>{email}</span>
        </p>
      ) : null}
      {tippek ? <HetiTippek /> : null}
      {tippek ? <DropErtesites cimmel /> : null}
      <TesztVisszaallitas />
      <FiokMuveletek />
    </section>
  )
}

/**
 * Csak tesztelonek: a sajat igenylesek es beváltások torlese, hogy ujra
 * bevalthasson (a napi limit is nullazodik) es ujra valaszthasson ajandekot.
 */
function TesztVisszaallitas() {
  const fiok = useFiok()
  const [dolgozik, setDolgozik] = useState(false)
  const [uzenet, setUzenet] = useState<string | null>(null)
  if (!fiok.tesztelo) return null
  const torol = async () => {
    setDolgozik(true)
    setUzenet(null)
    try {
      const db = await tesztBevaltasokTorlese()
      setUzenet(`Kész: ${db} igénylés törölve. Újra beválthatsz és választhatsz ajándékot.`)
    } catch (h) {
      setUzenet(h instanceof FiokHiba ? h.message : 'Nem sikerült a törlés.')
    } finally {
      setDolgozik(false)
    }
  }
  return (
    <div className="fk-teszt">
      <p className="fk-teszt-cim">Teszt (csak tesztelő látja)</p>
      <button type="button" className="fk-gomb-szellem" onClick={() => void torol()} disabled={dolgozik}>
        {dolgozik ? 'Pillanat...' : 'Beváltásaim törlése'}
      </button>
      {uzenet ? (
        <p className="fk-teszt-uzenet" role="status">
          {uzenet}
        </p>
      ) : null}
    </div>
  )
}

/** Kijelentkezes (szellemgomb) es fioktorles (kis piros link, megerosito ablakkal). */
function FiokMuveletek() {
  const [kerdes, setKerdes] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)

  useEffect(() => {
    if (!kerdes) return
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dolgozik) setKerdes(false)
    }
    window.addEventListener('keydown', billentyu)
    const feloldas = gorgetesZarolasa()
    return () => {
      window.removeEventListener('keydown', billentyu)
      feloldas()
    }
  }, [kerdes, dolgozik])

  const torles = async () => {
    setDolgozik(true)
    setHiba(null)
    try {
      await fiokTorlese()
      window.location.href = '/'
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült törölni a fiókot. Próbáld újra.')
      setDolgozik(false)
    }
  }

  const kilepes = async () => {
    setDolgozik(true)
    await kijelentkezes()
    window.location.href = '/'
  }

  return (
    <div className="fk-muveletek">
      <button type="button" className="fk-gomb-szellem" onClick={kilepes} disabled={dolgozik}>
        Kijelentkezés
      </button>
      <button
        type="button"
        className="fk-torles-link"
        onClick={() => {
          setHiba(null)
          setKerdes(true)
        }}
        disabled={dolgozik}
      >
        Fiók törlése
      </button>

      {kerdes
        ? createPortal(
            <div
              className="fiok-retes ap-retes"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="torles-cim"
              aria-describedby="torles-szoveg"
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) setKerdes(false)
              }}
            >
              <MarkaLogo />
              <div className="fiok-lap mozi-oldal-panel ap-lap fk-lap">
                <div className="tn-panel-belso mozi-panel fiok-lap-belso ap-belso">
                  <span className="ap-fogo" aria-hidden="true" />
                  <h2 id="torles-cim" className="fk-modal-cim">
                    Biztosan törlöd?
                  </h2>
                  <p id="torles-szoveg" className="fk-szoveg">
                    Ez nem visszavonható. A neved, az e-mail-címed és minden beváltásod végleg törlődik.
                  </p>
                  {hiba ? (
                    <p className="mozi-hiba" role="alert">
                      {hiba}
                    </p>
                  ) : null}
                  <button type="button" className="fk-gomb-veszely" onClick={torles} disabled={dolgozik}>
                    {dolgozik ? <span className="ap-porgo fk-porgo-feher" aria-hidden="true" /> : null}
                    {dolgozik ? 'Törlés...' : 'Igen, törlöm a fiókom'}
                  </button>
                  <div className="fk-lap-also">
                    <button
                      type="button"
                      className="fiok-szoveggomb fk-szoveggomb"
                      onClick={() => setKerdes(false)}
                      disabled={dolgozik}
                      autoFocus
                    >
                      Mégsem
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
