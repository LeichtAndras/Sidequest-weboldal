import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import helyekAdat from './data/osztalyprogram.json'
import partnersData from './data/partners.json'
import type { Partner } from './types'
import { osztalyKeresBekuldese, type BekuldesEredmeny } from './fiok/osztalykeres'

/**
 * /osztalyprogram/: osztalyprogram-menu osztalyfonokoknek. Kulon zona ugyanazon
 * az oldalon: sehonnan nem linkeljuk, sajat minimalis fejlec (csak a logo),
 * nincs drop, Fiókom, regisztracio, popup. A helyek a sajat adatfajlbol jonnek
 * (src/data/osztalyprogram.json, lasd OSZTALYPROGRAM.md), nem a partners.json-bol;
 * a partners.json-bol csak a hely fotoja jon (partnerId). Nem partner helynel
 * a foto a "kep" mezobol jon (public/venues/, scripts/helyszinek.mjs keszíti).
 *
 * A kartyak a fooldal partnerkartyajanak szerkezete es stilusa (hk-kartya),
 * de beváltás, belepes es kinalat nelkul: a gomb "Ezt kérem", ami a helyet
 * kivalasztja az urlapon, es odagorget.
 */
type Hely = {
  id: string
  name: string
  district?: string
  group: 'egesz' | 'fel'
  partnerId?: string
  /** Sajat foto a public/venues/-bol (pl. "pannon-paintball.webp"); elsobbsege van a partner fotoja elott */
  kep?: string
  leiras: string
  letszam: string
  kedvezmeny: string
  feltetelek: string[]
  capacity?: number
}

const HELYEK = helyekAdat as Hely[]
const PARTNER = new Map((partnersData as Partner[]).map((p) => [p.slug, p]))
const CSOPORTOK: { id: Hely['group']; cim: string }[] = [
  { id: 'egesz', cim: 'Egész osztálynak' },
  { id: 'fel', cim: 'Fél osztálynak vagy két körben' },
]
const AJANLJATOK = 'Még nem tudjuk – ajánljatok'
const KAPCSOLAT_EMAIL = 'leicht.andras@gmail.com'
const KAPCSOLAT_TEL = '+36 20 333 5751'
const KAPCSOLAT_TEL_LINK = '+36203335751'
const SULI_KULCS = 'sq-suli'

/** "10%" -> "−10%"; "10% + ingyenes ütőbérlés" -> "−10%"; kulonben "Egyedi" */
function matrica(kedvezmeny: string): string {
  const szam = kedvezmeny.trim().match(/^(\d+)\s?%/)
  return szam ? `−${szam[1]}%` : 'Egyedi'
}

/** A kedvezmeny teljes szovege kell-e kulon sorban (ha tobb, mint a szam) */
const csakSzam = (kedvezmeny: string) => /^\d+\s?%$/.test(kedvezmeny.trim())

const kisebbKep = (fajl: string) => fajl.replace(/\.webp$/, '-640.webp')

/** "2026-12-14" a mai budapesti nap + n nap */
function budapestiNap(plusz = 0): string {
  const ma = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const d = new Date(`${ma}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + plusz)
  return d.toISOString().slice(0, 10)
}

function gorgessIde(id: string) {
  const elem = document.getElementById(id)
  if (!elem) return
  const keves = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  elem.scrollIntoView({ behavior: keves ? 'auto' : 'smooth', block: 'start' })
}

function HelyKartya({ hely, onKerem }: { hely: Hely; onKerem: (h: Hely) => void }) {
  const partner = hely.partnerId ? PARTNER.get(hely.partnerId) : undefined
  const [kepHiba, setKepHiba] = useState(false)
  const fajl = hely.kep ?? partner?.venue
  const kep = fajl && !kepHiba ? `/venues/${fajl}` : null
  return (
    <article id={`hely-${hely.id}`} className="hk-kartya op-kartya">
      <div className="hk-lap">
        {kep ? (
          <img
            className="hk-foto"
            src={kep}
            srcSet={`/venues/${kisebbKep(fajl!)} 640w, ${kep} 960w`}
            sizes="(min-width: 768px) 360px, 92vw"
            alt={(hely.kep ? undefined : partner?.kepAlt) ?? `${hely.name}, Budapest`}
            width={960}
            height={720}
            loading="lazy"
            decoding="async"
            onError={() => setKepHiba(true)}
          />
        ) : null}
        <div className="hk-arnyek" />
        {hely.district ? <span className="hk-kategoria">{hely.district}</span> : null}
        <span className="hk-matrica" aria-label={`Kedvezmény: ${hely.kedvezmeny}`}>
          {matrica(hely.kedvezmeny)}
        </span>
        <div className="hk-also">
          <h3 className="hk-nev">{hely.name}</h3>
          <div className="hk-sor op-sor">
            <button type="button" className="tn-kapszula hk-tobb op-kerem" onClick={() => onKerem(hely)}>
              <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '4cqw' }}>
                Ezt kérem
              </span>
            </button>
          </div>
        </div>
      </div>
      <div className="tn-panel-belso op-reszletek">
        <p className="op-leiras">{hely.leiras}</p>
        <p className="op-sor-adat">
          <strong>Létszám:</strong> {hely.letszam}
        </p>
        {csakSzam(hely.kedvezmeny) ? null : (
          <p className="op-sor-adat">
            <strong>Kedvezmény:</strong> {hely.kedvezmeny}
          </p>
        )}
        {hely.feltetelek.length > 0 ? (
          <ul className="op-feltetelek">
            {hely.feltetelek.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  )
}

type Idopont = { datum: string; ido: string }

export default function Osztalyprogram() {
  const [iskola, setIskola] = useState('')
  const [tanar, setTanar] = useState('')
  const [email, setEmail] = useState('')
  const [telefon, setTelefon] = useState('')
  const [helyek, setHelyek] = useState<string[]>([])
  const [letszam, setLetszam] = useState('')
  const [idopontok, setIdopontok] = useState<Idopont[]>([
    { datum: '', ido: '' },
    { datum: '', ido: '' },
    { datum: '', ido: '' },
  ])
  const [megjegyzes, setMegjegyzes] = useState('')
  const [weboldal, setWeboldal] = useState('')
  const [suli, setSuli] = useState<string | null>(null)
  const [allapot, setAllapot] = useState<'urlap' | 'kuldes' | 'kesz' | 'hiba'>('urlap')
  const [hibaFajta, setHibaFajta] = useState<BekuldesEredmeny | null>(null)
  const [helyHiba, setHelyHiba] = useState(false)
  const [maTol, setMaTol] = useState<string | null>(null)
  const urlap = useRef<HTMLFormElement>(null)

  // ?suli= a cimbol, a bongeszo munkamenetere megjegyezve
  useEffect(() => {
    setMaTol(budapestiNap())
    try {
      const q = new URLSearchParams(window.location.search).get('suli')?.trim().toLowerCase() ?? ''
      if (/^[a-z0-9-]{1,40}$/.test(q)) sessionStorage.setItem(SULI_KULCS, q)
      setSuli(sessionStorage.getItem(SULI_KULCS))
    } catch {
      const q = new URLSearchParams(window.location.search).get('suli')?.trim().toLowerCase() ?? ''
      setSuli(/^[a-z0-9-]{1,40}$/.test(q) ? q : null)
    }
  }, [])

  const valt = (nev: string) => {
    setHelyHiba(false)
    setHelyek((h) => (h.includes(nev) ? h.filter((x) => x !== nev) : [...h, nev]))
  }

  const kerem = (hely: Hely) => {
    setHelyHiba(false)
    setHelyek((h) => (h.includes(hely.name) ? h : [...h, hely.name]))
    gorgessIde('kerdes')
  }

  // Kapacitas: Pixity, Kvízbox (puha jelzes, nem tilt)
  const fo = Number(letszam)
  const kapacitasJelzes = useMemo(
    () =>
      HELYEK.filter((h) => h.capacity && helyek.includes(h.name) && fo > h.capacity).map(
        (h) => `A ${h.name} egyszerre max. ${h.capacity} főt fogad – fél osztállyal vagy két körben.`,
      ),
    [helyek, fo],
  )
  const ketHetMulva = maTol ? budapestiNap(14) : null

  const idopontValt = (i: number, mezo: keyof Idopont, ertek: string) =>
    setIdopontok((lista) => lista.map((sor, n) => (n === i ? { ...sor, [mezo]: ertek } : sor)))

  const kuld = async (e: FormEvent) => {
    e.preventDefault()
    if (helyek.length === 0) {
      setHelyHiba(true)
      gorgessIde('op-hova')
      return
    }
    if (!urlap.current?.reportValidity()) return
    setAllapot('kuldes')
    const eredmeny = await osztalyKeresBekuldese({
      iskola_osztaly: iskola.trim(),
      tanar_nev: tanar.trim(),
      email: email.trim(),
      telefon: telefon.trim(),
      helyek,
      letszam: letszam.trim(),
      idopontok: idopontok.filter((s, i) => i < 2 || s.datum).map((s) => ({ datum: s.datum, ido: s.ido.trim() })),
      megjegyzes: megjegyzes.trim(),
      suli,
      weboldal,
    })
    if (eredmeny === 'ok') {
      setAllapot('kesz')
      window.setTimeout(() => gorgessIde('kerdes'), 50)
    } else {
      setHibaFajta(eredmeny)
      setAllapot('hiba')
    }
  }

  // Hiba eseten: elore kitoltott e-mail, hogy egy keres se vesszen el
  const mailto = useMemo(() => {
    const sorok = [
      `Iskola és osztály: ${iskola}`,
      `Tanár neve: ${tanar}`,
      `Email: ${email}`,
      `Telefon: ${telefon}`,
      `Hova: ${helyek.join(', ')}`,
      `Hány fő: ${letszam}`,
      `Lehetséges időpontok: ${idopontok
        .filter((s) => s.datum)
        .map((s) => `${s.datum}${s.ido ? ` (${s.ido})` : ''}`)
        .join(', ')}`,
      `Megjegyzés: ${megjegyzes}`,
    ]
    return `mailto:${KAPCSOLAT_EMAIL}?subject=${encodeURIComponent(`Új osztálykérés – ${iskola}`)}&body=${encodeURIComponent(sorok.join('\n'))}`
  }, [iskola, tanar, email, telefon, helyek, letszam, idopontok, megjegyzes])

  return (
    <div className="relative min-h-dvh op-oldal">
      <div className="oldal-hatter" />

      <header className="op-fejlec">
        <a href="/" className="op-logo" aria-label="SideQuest főoldal">
          <img src="/sidequest-logo-uj-fejlec.webp" alt="SideQuest" width={61} height={51} />
        </a>
      </header>

      <div className="relative z-10 mx-auto w-full max-w-[480px] px-5 pb-14 md:max-w-[1100px]">
        <section className="op-nyito">
          <h1 className="op-cim">Osztályprogram Budapesten – mi megszervezzük</h1>
          <p className="op-lead">
            Az osztályprogramot mi szervezzük. A diákok kedvezményesen mennek, az osztály a helyszínen fizet, nekünk
            semmit nem kell fizetni.
          </p>
          <button type="button" className="tn-kapszula mozi-gomb op-fo-gomb" onClick={() => gorgessIde('kerdes')}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Programot kérek</span>
          </button>
        </section>

        <section className="op-szakasz" aria-labelledby="op-hogyan">
          <h2 id="op-hogyan" className="op-h2">
            Hogyan működik?
          </h2>
          <ol className="op-lepesek">
            <li>Kérjétek legalább 2-3 héttel előre</li>
            <li>Mi egyeztetünk a hellyel és foglalunk</li>
            <li>48 órán belül visszaírjuk a pontos időpontot és az árat</li>
          </ol>
        </section>

        {CSOPORTOK.map((cs) => (
          <section key={cs.id} className="op-szakasz" aria-labelledby={`op-${cs.id}`}>
            <h2 id={`op-${cs.id}`} className="op-h2">
              {cs.cim}
            </h2>
            <div className="mt-4 flex flex-col gap-6 md:grid md:grid-cols-3 md:gap-7">
              {HELYEK.filter((h) => h.group === cs.id).map((h) => (
                <HelyKartya key={h.id} hely={h} onKerem={kerem} />
              ))}
            </div>
          </section>
        ))}

        <section id="kerdes" className="op-szakasz op-kerdes" aria-labelledby="op-kerdes-cim">
          <h2 id="op-kerdes-cim" className="op-h2">
            Programot kérek
          </h2>
          <div className="mozi-oldal-panel op-panel">
            <div className="tn-panel-belso mozi-panel">
              {allapot === 'kesz' ? (
                <p className="op-kesz" role="status">
                  Megkaptuk, 48 órán belül visszaírunk a pontos időponttal és az árral.
                </p>
              ) : (
                <form ref={urlap} onSubmit={(e) => void kuld(e)} noValidate={false} className="op-urlap">
                  <label className="mozi-cimke" htmlFor="op-iskola">
                    Iskola és osztály
                  </label>
                  <input id="op-iskola" className="mozi-mezo" type="text" required maxLength={120} autoComplete="organization" placeholder="pl. Kölcsey Gimnázium, 10.B" value={iskola} onChange={(e) => setIskola(e.target.value)} />

                  <label className="mozi-cimke" htmlFor="op-tanar">
                    Tanár neve
                  </label>
                  <input id="op-tanar" className="mozi-mezo" type="text" required maxLength={80} autoComplete="name" value={tanar} onChange={(e) => setTanar(e.target.value)} />

                  <label className="mozi-cimke" htmlFor="op-email">
                    Email
                  </label>
                  <input id="op-email" className="mozi-mezo" type="email" inputMode="email" required maxLength={160} autoComplete="email" autoCapitalize="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />

                  <label className="mozi-cimke" htmlFor="op-telefon">
                    Telefon
                  </label>
                  <input id="op-telefon" className="mozi-mezo" type="tel" inputMode="tel" required minLength={6} maxLength={30} autoComplete="tel" value={telefon} onChange={(e) => setTelefon(e.target.value)} />

                  <fieldset id="op-hova" className="op-hova">
                    <legend className="mozi-cimke">Hova</legend>
                    {CSOPORTOK.map((cs) => (
                      <div key={cs.id} className="op-chip-csoport">
                        <p className="op-chip-cim">{cs.cim}</p>
                        <div className="op-chipek">
                          {HELYEK.filter((h) => h.group === cs.id).map((h) => (
                            <button key={h.id} type="button" className={`op-chip${helyek.includes(h.name) ? ' op-chip-be' : ''}`} aria-pressed={helyek.includes(h.name)} onClick={() => valt(h.name)}>
                              {h.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                    <div className="op-chipek">
                      <button type="button" className={`op-chip${helyek.includes(AJANLJATOK) ? ' op-chip-be' : ''}`} aria-pressed={helyek.includes(AJANLJATOK)} onClick={() => valt(AJANLJATOK)}>
                        {AJANLJATOK}
                      </button>
                    </div>
                    {helyHiba ? (
                      <p className="mozi-hiba" role="alert">
                        Válassz legalább egy helyet.
                      </p>
                    ) : null}
                  </fieldset>

                  <label className="mozi-cimke" htmlFor="op-letszam">
                    Hány fő
                  </label>
                  <input id="op-letszam" className="mozi-mezo op-szam" type="number" inputMode="numeric" min={1} max={500} value={letszam} onChange={(e) => setLetszam(e.target.value)} />
                  {kapacitasJelzes.map((j) => (
                    <p key={j} className="op-jelzes">
                      {j}
                    </p>
                  ))}

                  <fieldset className="op-idopontok">
                    <legend className="mozi-cimke">Lehetséges időpontok</legend>
                    {idopontok.map((sor, i) => (
                      <div key={i} className="op-idopont">
                        <div className="op-idopont-sor">
                          <input
                            className="mozi-mezo op-datum"
                            type="date"
                            aria-label={`${i + 1}. időpont dátuma${i < 2 ? '' : ' (nem kötelező)'}`}
                            required={i < 2}
                            min={maTol ?? undefined}
                            value={sor.datum}
                            onChange={(e) => idopontValt(i, 'datum', e.target.value)}
                          />
                          <input
                            className="mozi-mezo op-ido"
                            type="text"
                            aria-label={`${i + 1}. időpont, napszak vagy óra`}
                            maxLength={40}
                            placeholder="pl. délelőtt / 10:00"
                            value={sor.ido}
                            onChange={(e) => idopontValt(i, 'ido', e.target.value)}
                          />
                        </div>
                        {sor.datum && ketHetMulva && sor.datum < ketHetMulva ? (
                          <p className="op-jelzes">Ez 2 héten belül van, lehet, hogy már nehéz lesz helyet találni.</p>
                        ) : null}
                      </div>
                    ))}
                  </fieldset>

                  <label className="mozi-cimke" htmlFor="op-megjegyzes">
                    Megjegyzés
                  </label>
                  <textarea id="op-megjegyzes" className="mozi-mezo op-megjegyzes" rows={3} maxLength={1500} value={megjegyzes} onChange={(e) => setMegjegyzes(e.target.value)} />

                  {/* Csalimezo: embernek rejtett, robot kitolti */}
                  <div className="op-csali" aria-hidden="true">
                    <label htmlFor="op-weboldal">Weboldal</label>
                    <input id="op-weboldal" type="text" tabIndex={-1} autoComplete="off" value={weboldal} onChange={(e) => setWeboldal(e.target.value)} />
                  </div>

                  {allapot === 'hiba' ? (
                    <div className="op-hiba" role="alert">
                      <p>
                        {hibaFajta === 'tul_sok'
                          ? 'Most túl sok kérés érkezett. Próbáld újra pár perc múlva, vagy küldd el e-mailben:'
                          : 'Nem sikerült elküldeni. Küldd el e-mailben, minden adat benne van:'}
                      </p>
                      <a className="op-hiba-link" href={mailto}>
                        Kérés küldése e-mailben
                      </a>
                      <p>
                        Vagy hívj: <a href={`tel:${KAPCSOLAT_TEL_LINK}`}>{KAPCSOLAT_TEL}</a>
                      </p>
                    </div>
                  ) : null}

                  <button type="submit" className="tn-kapszula mozi-gomb" disabled={allapot === 'kuldes'}>
                    <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{allapot === 'kuldes' ? 'Küldés...' : 'Kérés elküldése'}</span>
                  </button>
                  <p className="op-adatkezeles">
                    A küldéssel elfogadod az <a href="/adatkezeles/">adatkezelési tájékoztatót</a>.
                  </p>
                </form>
              )}
            </div>
          </div>
        </section>

        <section className="op-szakasz" aria-labelledby="op-kapcsolat">
          <h2 id="op-kapcsolat" className="op-h2">
            Kapcsolat
          </h2>
          <p className="op-kapcsolat">
            <a href={`mailto:${KAPCSOLAT_EMAIL}`}>{KAPCSOLAT_EMAIL}</a>
            <br />
            <a href={`tel:${KAPCSOLAT_TEL_LINK}`}>{KAPCSOLAT_TEL}</a>
          </p>
        </section>
      </div>
    </div>
  )
}
