import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon, CopyIcon } from '../Icons'
import { FiokHiba, visszaadas, useFiok, type Igenyles } from '../../fiok/fiok'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { hataridoNap, useKinalat, type Ajanlat } from '../../fiok/kinalat'
import { bevalthatoMost, ervenyesNapok, mikortolGomb, vanKorlat } from '../../fiok/napkorlat'
import { szazalek } from './AjandekKartya'
import { TIPUS, csoport, kepernyoEl, partnerek, usePartnerNev } from './BevaltasFolyamat'
import Pecset from './Pecset'

const IDOPONT = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

type Props = {
  /** A pultnal valo beváltás inditasa (useBevaltas). */
  onBevalt: (c: Igenyles) => void
  dolgozik: boolean
  hiba: string | null
  /** Az aktiv welcome ajandek id-je, ha fent, a kiemelt kartyan mar latszik. */
  rejtett?: string | null
}

/**
 * Kódjaim a Fiókom oldalon: minden igenyles (alap, welcome, drop) egy-egy
 * jegy kartyan. Elol az aktivak; a beváltott es a lejart jegyek egy
 * lenyithato "Korábbiak" alatt, halvanyan. Online kodnal a kod maga,
 * masolas gombbal; helyszininel "Beváltom", ugyanazzal a megerosito
 * ablakkal es teljes kepernyovel, mint a kartyan.
 */
export default function Kodjaim({ onBevalt, dolgozik, hiba, rejtett }: Props) {
  const fiok = useFiok()
  const nev = usePartnerNev()
  const kinalat = useKinalat()
  // Az igenyeles ajanlata (a napkorlatok miatt), ha meg a kinalatban van
  const ajanlatok = new Map((kinalat?.ajanlatok ?? []).map((a) => [a.id, a]))
  if (fiok.igenylesek === null) return null

  const lista = fiok.igenylesek.filter((c) => c.id !== rejtett)
  const aktivak = lista.filter((c) => csoport(c) === 'aktiv')
  const korabbiak = lista.filter((c) => csoport(c) !== 'aktiv')

  return (
    <section className="fk-kodjaim" aria-labelledby="kodjaim-cim">
      <h2 id="kodjaim-cim" className="fk-fal-cim">
        Kódjaim
      </h2>

      {lista.length === 0 ? (
        <div className="fk-ures">
          <svg className="fk-ures-ikon" viewBox="0 0 48 48" aria-hidden="true">
            <path
              d="M6 14a4 4 0 0 1 4-4h28a4 4 0 0 1 4 4v5a5 5 0 0 0 0 10v5a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4v-5a5 5 0 0 0 0-10z"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path d="M30 12v24" stroke="currentColor" strokeWidth="3" strokeDasharray="3 4" />
          </svg>
          <p className="fk-ures-szoveg">
            {rejtett ? 'A fenti ajándékon kívül még nincs kódod.' : 'Még nincs kódod.'} A helyek kártyáján váltsd be a
            kedvezményt, vagy nézd meg a dropot.
          </p>
          <div className="fk-gombsor">
            <a className="fk-gomb-masod" href="/">
              Helyek böngészése
            </a>
            <a className="fk-gomb-masod" href="/drop/">
              Heti drop
            </a>
          </div>
        </div>
      ) : null}

      {lista.length > 0 && aktivak.length === 0 ? (
        <p className="fk-halvany-szoveg">Most nincs aktív kódod. A korábbiakat lent találod.</p>
      ) : null}

      {aktivak.length > 0 ? (
        <ul className="fk-jegyek">
          {aktivak.map((c) => (
            <li key={c.id}>
              <Jegy c={c} nev={nev(c.partner_slug)} onBevalt={onBevalt} dolgozik={dolgozik} ajanlat={ajanlatok.get(c.offer_id)} />
            </li>
          ))}
        </ul>
      ) : null}

      {hiba ? (
        <p className="mozi-hiba" role="alert">
          {hiba}
        </p>
      ) : null}

      {korabbiak.length > 0 ? (
        <details className="fk-korabbiak" open={aktivak.length === 0 ? true : undefined}>
          <summary>
            <span>Korábbiak ({korabbiak.length})</span>
            <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true">
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <ul className="fk-jegyek">
            {korabbiak.map((c) => (
              <li key={c.id}>
                <Jegy c={c} nev={nev(c.partner_slug)} onBevalt={onBevalt} dolgozik={dolgozik} ajanlat={ajanlatok.get(c.offer_id)} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

function Jegy({
  c,
  nev,
  onBevalt,
  dolgozik,
  ajanlat,
}: {
  c: Igenyles
  nev: string
  onBevalt: (c: Igenyles) => void
  dolgozik: boolean
  ajanlat?: Ajanlat
}) {
  const allapot = csoport(c)
  const sz = szazalek({ jelveny: null, szoveg: c.szoveg })
  const foglalas = partnerek.get(c.partner_slug)?.bookingUrl
  const el = kepernyoEl(c)
  // Napkorlatos drop (pl. csak hetfotol csutortokig): a napok a kodon, es a
  // gomb csak az ablakban aktiv
  const korlat = ajanlat && vanKorlat(ajanlat) ? ajanlat : null
  const most = korlat && !c.kod && allapot === 'aktiv' && !el ? bevalthatoMost(korlat, c.lejarat, Date.now()) : 'ok'
  // Visszaadhato: nem lejart, nem visszaadott. Drop: helyszinen meg be nem
  // valtott, online barmikor. Welcome: amig nincs beváltva (a kozos online
  // kod, pl. Pixity, nem szamit beváltásnak, az a partnernel korlatozott).
  const visszaadhato =
    allapot === 'aktiv' &&
    !c.visszaadva &&
    !el &&
    ((c.tipus === 'drop' && (c.kod !== null || c.bevaltva === null)) ||
      (c.tipus === 'welcome' && c.bevaltva === null))

  const datum =
    allapot === 'aktiv'
      ? el
        ? 'Beváltás folyamatban'
        : `Lejár: ${hataridoNap(c.lejarat)}.`
      : allapot === 'bevaltott'
        ? `Beváltva: ${IDOPONT.format(new Date(c.bevaltva ?? c.igenyelve))}`
        : allapot === 'visszaadva'
          ? `Visszaadva: ${IDOPONT.format(new Date(c.visszaadva!))}`
          : `Lejárt: ${hataridoNap(c.lejarat)}.`

  const fajta = allapot

  return (
    <article className={`fk-jegy fk-jegy-${allapot === 'visszaadva' ? 'lejart' : allapot}`}>
      {/* Tusko: a kedvezmeny; perforacio valasztja el a jegy testetol */}
      <div className="fk-jegy-tusko" aria-hidden="true">
        <span className={`fk-jegy-szazalek${sz === null ? ' fk-jegy-szazalek-szo' : ''}`}>{sz !== null ? `−${sz}%` : '★'}</span>
      </div>
      <div className="fk-jegy-test">
        <Pecset fajta={fajta} className="fk-jegy-pecset" />
        <div className="fk-jegy-nev">
          <h3>{nev}</h3>
          <p>
            {/* "15% kedvezmény" mar a tuskon all, ilyenkor csak a tipus */}
            {/^\d+\s?% kedvezmény$/i.test(c.szoveg.trim()) ? TIPUS[c.tipus] : `${TIPUS[c.tipus]} · ${c.szoveg}`}
          </p>
        </div>

        {korlat && allapot === 'aktiv' ? <p className="fk-szalag fk-jegy-napok">{ervenyesNapok(korlat)}</p> : null}

        {c.kod && allapot === 'aktiv' ? <KodMasolo kod={c.kod} /> : null}
        {c.kod && allapot !== 'aktiv' ? <p className="fk-jegy-kod-halvany">{c.kod}</p> : null}

        <p className="fk-jegy-datum">
          {datum}
          {c.kod && allapot === 'aktiv' ? ' Foglaláskor írd be. 1 kód / foglalás.' : ''}
          {!c.kod && allapot === 'aktiv' && !el ? ' A pultnál váltható be.' : ''}
        </p>

        {allapot === 'aktiv' && !c.kod ? (
          // Az egyetlen elsodleges muvelet: tomor, nem teljes szelessegu
          <button type="button" className="fk-jegy-fo" onClick={() => onBevalt(c)} disabled={dolgozik || most !== 'ok'}>
            {el
              ? 'Aktív beváltás megnyitása'
              : most === 'elotte'
                ? mikortolGomb(korlat!)
                : most === 'ma_nem'
                  ? 'Ma nem váltható be'
                  : 'Beváltom'}
          </button>
        ) : null}

        {(allapot === 'aktiv' && c.kod && foglalas) || visszaadhato ? (
          <div className="fk-jegy-masod">
            {allapot === 'aktiv' && c.kod && foglalas ? (
              <a className="fk-jegy-link" href={foglalas} target="_blank" rel="noopener noreferrer">
                Időpontfoglalás
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            ) : null}
            {visszaadhato ? <Visszaadas igenyles={c} /> : null}
          </div>
        ) : null}
      </div>
    </article>
  )
}

/**
 * "Mégsem kell": egy igenyelt, meg be nem valtott drop vagy udvozlo ajandek
 * visszaadasa. Megerosites utan a hely azonnal visszakerul a keretbe;
 * ugyanazt utana nem lehet ujra igenyelni. Welcome-nal helyette masik
 * ajandekot valaszthat.
 */
export function Visszaadas({ igenyles }: { igenyles: Igenyles }) {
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

  const visszaad = async () => {
    setDolgozik(true)
    setHiba(null)
    try {
      await visszaadas(igenyles.id)
      setKerdes(false)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült visszaadni. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  return (
    <>
      <button type="button" className="fiok-szoveggomb fk-szoveggomb fk-megsem-kell" onClick={() => setKerdes(true)}>
        Mégsem kell
      </button>
      {kerdes
        ? createPortal(
            <div
              className="fiok-retes ap-retes"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="visszaadas-cim"
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) setKerdes(false)
              }}
            >
              <div className="fiok-lap mozi-oldal-panel ap-lap fk-lap">
                <div className="tn-panel-belso mozi-panel fiok-lap-belso ap-belso">
                  <span className="ap-fogo" aria-hidden="true" />
                  <h2 id="visszaadas-cim" className="fk-modal-cim">
                    Biztos?
                  </h2>
                  <p className="fk-szoveg">{igenyles.tipus === 'welcome'
                      ? 'A helyed felszabadul, más is elviheti. Utána újra választhatsz, akár ugyanezt is.'
                      : 'Valaki más kapja meg a helyed. Ezt a dropot utána nem igényelheted újra.'}</p>
                  {hiba ? (
                    <p className="mozi-hiba" role="alert">
                      {hiba}
                    </p>
                  ) : null}
                  <button type="button" className="fk-gomb-veszely" onClick={() => void visszaad()} disabled={dolgozik}>
                    {dolgozik ? 'Pillanat...' : 'Igen, visszaadom'}
                  </button>
                  <div className="fk-lap-also">
                    <button
                      type="button"
                      className="fiok-szoveggomb fk-szoveggomb"
                      onClick={() => setKerdes(false)}
                      disabled={dolgozik}
                      autoFocus
                    >
                      Mégsem, megtartom
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** A kod monospace betuvel, mellette masolas gomb (a CouponCode menete). */
export function KodMasolo({ kod }: { kod: string }) {
  const [kesz, setKesz] = useState(false)
  const ido = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(ido.current), [])

  async function masol() {
    try {
      await navigator.clipboard.writeText(kod)
    } catch {
      const mezo = document.createElement('textarea')
      mezo.value = kod
      mezo.setAttribute('readonly', '')
      mezo.style.position = 'fixed'
      mezo.style.opacity = '0'
      document.body.appendChild(mezo)
      mezo.select()
      document.execCommand('copy')
      document.body.removeChild(mezo)
    }
    setKesz(true)
    window.clearTimeout(ido.current)
    ido.current = window.setTimeout(() => setKesz(false), 2000)
  }

  return (
    <div className="fk-kod">
      <code className="fk-kod-szoveg">{kod}</code>
      <button type="button" className="fk-kod-gomb" onClick={() => void masol()} aria-label={`${kod} kód másolása`}>
        {kesz ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
        <span aria-live="polite">{kesz ? 'Kimásolva' : 'Másolás'}</span>
      </button>
    </div>
  )
}
