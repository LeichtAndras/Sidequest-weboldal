import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { FiokHiba, kodEllenorzese, kodKuldese, profilMentese } from '../../fiok/fiok'
import { funnelEsemeny } from '../../fiok/funnel'

type Lepes = 'email' | 'kod' | 'profil'

const UJ_KOD_VARAKOZAS = 60
const KOD_HELYKITOLTO = ['N', 'E', 'K', 'E', 'D', '!']
const KOD_ERVENYES = 10 * 60 * 1000

const uzenet = (hiba: unknown) =>
  hiba instanceof FiokHiba ? hiba.message : 'Valami félrement. Próbáld újra pár másodperc múlva.'

/**
 * Belepes / regisztracio az oldalba agyazva (2026-12-10, /outfitverseny/):
 * ugyanaz a 6 jegyu kodos belepes, ugyanazokkal a fuggvenyekkel es mezokkel,
 * mint a felugro lap (BelepesAblak), de atiranyitas nelkul. Uj fioknal a
 * keresztnev es a ket kotelezo elfogadas (16+, adatkezeles) is itt jon. A
 * vegen az onKesz fut (pl. automatikus elojelentkezes).
 *
 * kezdoLepes: 'profil', ha mar be van lepve, de meg nincs profilja.
 */
export default function BelepesBeagyazott({
  onKesz,
  kezdoLepes = 'email',
  bevezeto,
}: {
  /** ujFiok: most hozta letre a profilt (uj fiok), nem egy meglevo fiokkal lepett be */
  onKesz: (ujFiok: boolean) => void
  kezdoLepes?: 'email' | 'profil'
  bevezeto?: string
}) {
  const azon = useId()
  const [lepes, setLepes] = useState<Lepes>(kezdoLepes)
  const [email, setEmail] = useState('')
  const [kod, setKod] = useState('')
  const [nev, setNev] = useState('')
  const [elmult16, setElmult16] = useState(false)
  const [elfogadja, setElfogadja] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const [varakozas, setVarakozas] = useState(0)
  const [rossz, setRossz] = useState(false)
  const [kodFokusz, setKodFokusz] = useState(false)
  const elsoMezo = useRef<HTMLInputElement>(null)
  const kodKuldveIdo = useRef(0)
  const ellenorzesFut = useRef(false)
  const utolsoRossz = useRef<string | null>(null)

  useEffect(() => {
    elsoMezo.current?.focus()
  }, [lepes])

  useEffect(() => {
    if (varakozas <= 0) return
    const ido = window.setTimeout(() => setVarakozas((v) => v - 1), 1000)
    return () => window.clearTimeout(ido)
  }, [varakozas])

  async function futtat(munka: () => Promise<void>) {
    setDolgozik(true)
    setHiba(null)
    try {
      await munka()
    } catch (h) {
      setHiba(uzenet(h))
    } finally {
      setDolgozik(false)
    }
  }

  const kuldes = (e?: FormEvent) => {
    e?.preventDefault()
    void futtat(async () => {
      await kodKuldese(email)
      funnelEsemeny('registration_started')
      kodKuldveIdo.current = Date.now()
      utolsoRossz.current = null
      setKod('')
      setVarakozas(UJ_KOD_VARAKOZAS)
      setLepes('kod')
    })
  }

  const razas = () => {
    setRossz(false)
    requestAnimationFrame(() => setRossz(true))
  }

  const ellenoriz = (beirt: string) => {
    if (ellenorzesFut.current || dolgozik) return
    ellenorzesFut.current = true
    setDolgozik(true)
    setHiba(null)
    void (async () => {
      try {
        const { ujFiok } = await kodEllenorzese(email, beirt)
        if (ujFiok) setLepes('profil')
        else onKesz(false)
      } catch (h) {
        if (h instanceof FiokHiba && h.ok === 'hibas_kod' && Date.now() - kodKuldveIdo.current < KOD_ERVENYES) {
          setHiba('Hibás kód, próbáld újra')
          utolsoRossz.current = beirt
          setKod('')
          razas()
          elsoMezo.current?.focus()
        } else {
          setHiba(uzenet(h))
        }
      } finally {
        ellenorzesFut.current = false
        setDolgozik(false)
      }
    })()
  }

  const kodValtozas = (ertek: string) => {
    const tiszta = ertek.replace(/\D/g, '').slice(0, 6)
    setKod(tiszta)
    if (tiszta.length > 0) setRossz(false)
    if (tiszta.length === 6 && tiszta !== utolsoRossz.current) ellenoriz(tiszta)
  }

  const mentes = (e: FormEvent) => {
    e.preventDefault()
    void futtat(async () => {
      await profilMentese(nev, elmult16, elfogadja, marketing)
      onKesz(true)
    })
  }

  return (
    <div className="bb" aria-live="polite">
      {lepes === 'email' ? (
        <form onSubmit={kuldes} noValidate>
          <p className="mozi-jelzes">
            {bevezeto ??
              'Csak az e-mail-címed kell: küldünk egy 6 jegyű kódot, jelszó nincs. Ha már van fiókod, ugyanígy lépsz be.'}
          </p>
          <label className="mozi-cimke" htmlFor={`${azon}-email`}>
            E-mail-cím
          </label>
          <input
            ref={elsoMezo}
            id={`${azon}-email`}
            className="mozi-mezo fiok-mezo"
            type="email"
            inputMode="email"
            enterKeyHint="go"
            autoComplete="email"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="pelda@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={dolgozik}
          />
          {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
          <button type="submit" className="tn-kapszula mozi-gomb" disabled={dolgozik || !/^\S+@\S+\.\S+$/.test(email.trim())}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{dolgozik ? 'Küldés...' : 'Kód küldése'}</span>
          </button>
        </form>
      ) : null}

      {lepes === 'kod' ? (
        <form onSubmit={(e) => { e.preventDefault(); ellenoriz(kod) }} noValidate>
          <p className="mozi-jelzes">
            Elküldtük a 6 jegyű kódot ide: <strong>{email.trim()}</strong>. Ha nem látod, nézd meg a spam mappát is.
          </p>
          <label className="mozi-cimke" htmlFor={`${azon}-kod`}>
            Kód
          </label>
          <div className={`fiok-kod-keret${dolgozik ? ' fiok-kod-ellenoriz' : ''}${rossz ? ' fiok-kod-rossz' : ''}`}>
            <input
              ref={elsoMezo}
              id={`${azon}-kod`}
              className="mozi-mezo fiok-mezo fiok-kod"
              aria-label="6 jegyű kód"
              onFocus={() => setKodFokusz(true)}
              onBlur={() => setKodFokusz(false)}
              type="text"
              inputMode="numeric"
              enterKeyHint="go"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]*"
              aria-busy={dolgozik}
              value={kod}
              onChange={(e) => kodValtozas(e.target.value)}
              onPaste={(e) => {
                const szoveg = e.clipboardData.getData('text')
                if (!szoveg) return
                e.preventDefault()
                kodValtozas(szoveg)
              }}
              readOnly={dolgozik}
            />
            <span className="fiok-kod-rekeszek" aria-hidden="true">
              {KOD_HELYKITOLTO.map((betu, i) => (
                <span
                  key={i}
                  className={`fiok-kod-rekesz${kod[i] ? ' fiok-kod-rekesz-tele' : ''}${
                    kodFokusz && !dolgozik && i === Math.min(kod.length, 5) && !kod[i] ? ' fiok-kod-rekesz-aktiv' : ''
                  }`}
                >
                  {kod[i] ?? betu}
                </span>
              ))}
            </span>
          </div>
          {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
          <button type="submit" className="tn-kapszula mozi-gomb" disabled={dolgozik || !/^\d{6}$/.test(kod)}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{dolgozik ? 'Ellenőrzés...' : 'Belépés'}</span>
          </button>
          <div className="fiok-masodlagos">
            <button type="button" className="fiok-szoveggomb" onClick={() => kuldes()} disabled={dolgozik || varakozas > 0}>
              {varakozas > 0 ? `Új kód ${varakozas} mp múlva` : 'Új kód küldése'}
            </button>
            <button
              type="button"
              className="fiok-szoveggomb"
              onClick={() => {
                setHiba(null)
                setLepes('email')
              }}
              disabled={dolgozik}
            >
              Másik e-mail-cím
            </button>
          </div>
        </form>
      ) : null}

      {lepes === 'profil' ? (
        <form onSubmit={mentes} noValidate>
          <p className="mozi-jelzes">Add meg a keresztneved, ezen a néven várunk.</p>
          <label className="mozi-cimke" htmlFor={`${azon}-nev`}>
            Keresztnév
          </label>
          <input
            ref={elsoMezo}
            id={`${azon}-nev`}
            className="mozi-mezo fiok-mezo"
            type="text"
            autoComplete="given-name"
            maxLength={40}
            placeholder="Pl. Anna"
            value={nev}
            onChange={(e) => setNev(e.target.value)}
            disabled={dolgozik}
          />
          <label className="fiok-pipa">
            <input type="checkbox" checked={elmult16} onChange={(e) => setElmult16(e.target.checked)} disabled={dolgozik} />
            <span>Elmúltam 16 éves</span>
          </label>
          <label className="fiok-pipa">
            <input type="checkbox" checked={elfogadja} onChange={(e) => setElfogadja(e.target.checked)} disabled={dolgozik} />
            <span>
              Elfogadom az{' '}
              <a href="/adatkezeles/" target="_blank" rel="noopener">
                adatkezelési tájékoztatót
              </a>
            </span>
          </label>
          <label className="fiok-pipa bl-pipa-opcio">
            <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} disabled={dolgozik} />
            <span>
              Kérek heti tippeket emailben
              <small>Nem kötelező. Bármikor leiratkozhatsz a Fiókom oldalon.</small>
            </span>
          </label>
          {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
          <button type="submit" className="tn-kapszula mozi-gomb" disabled={dolgozik || nev.trim() === '' || !elmult16 || !elfogadja}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{dolgozik ? 'Mentés...' : 'Előjelentkezem'}</span>
          </button>
        </form>
      ) : null}
    </div>
  )
}
