import { useEffect, useRef, useState } from 'react'
import E from '../data/esemeny-outfitverseny.json'
import { FiokHiba, useFiok, valaszthat, welcomeAllapot } from '../fiok/fiok'
import {
  esemenyAllapot,
  esemenyJelentkezes,
  esemenyLemondas,
  esemenySzakasz,
  forrasRogzitese,
  type EsemenyAllapot,
} from '../fiok/esemeny'
import { anEn } from '../fiok/fomo'
import { SITE_URL } from '../site'
import Visszaszamlalo from './fiok/Visszaszamlalo'
import BelepesBeagyazott from './fiok/BelepesBeagyazott'

export const KEZDES = Date.parse(E.kezdes)
export const VEGE = Date.parse(E.vege)
const OLDAL_URL = `${SITE_URL}/${E.slug}/`

/** Google Naptar: UTC-ben, "20261219T100000Z" */
const gcalIdo = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
export const helyszinSor = [E.helyszin, E.cim].filter((x) => x && !x.startsWith('[')).join(', ')
export const GOOGLE_NAPTAR = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(E.nev)}&dates=${gcalIdo(
  KEZDES,
)}/${gcalIdo(VEGE)}&details=${encodeURIComponent(`Részletek: ${OLDAL_URL}`)}&location=${encodeURIComponent(helyszinSor || E.helyszin)}`
export const ICS_URL = `/esemeny/${E.slug}.ics`

type Nyeremeny = { nev: string; ikon: string; kep: string | null }
const NYEREMENYEK = E.nyeremenyek as Nyeremeny[]
type Sorsolas = { cim: string; szoveg: string; ikon: string; kep: string | null }
/** A verseny alatt: a vasarloi sorsolas (B) es a napkozbeni kisebb sorsolasok (C), kulon szinnel */
const SORSOLASOK: [Sorsolas, string][] = [
  [E.vasarloiSorsolas, 'ev-sorsolas-vasarlo'],
  [E.napiSorsolas, 'ev-sorsolas-nap'],
]

/** A plakat: telefonra a kisebb, nagyobb kepernyore a teljes valtozat (a <head> elotoltese ugyanezt kéri). */
export const PLAKAT_SRCSET = `${E.plakatKicsi} ${E.plakatKicsiSzel}w, ${E.plakat} ${E.plakatSzel}w`
/** 2026-12-11: webp (kb. fele akkora, lathato kulonbseg nelkul); a JPG a tartalek */
export const PLAKAT_WEBP_SRCSET = `${E.plakatKicsiWebp} ${E.plakatKicsiSzel}w, ${E.plakatWebp} ${E.plakatSzel}w`
export const PLAKAT_SIZES = '(max-width: 520px) calc(100vw - 2.5rem), 480px'

/**
 * Az esemeny teljes tartalma (2026-12-12), ugyanaz a fooldalon (amig az
 * esemeny atveszi a tetejet, lasd FooldalEsemeny) es az /outfitverseny/
 * oldalon (hirdetes, Google):
 *   1. a plakat teljes szelessegben, vagas nelkul (ez a hero, mellette nincs szoveg)
 *   2. Előjelentkezem gomb (a belepes is itt nyilik), a 16 év alatti sor, "Mi lesz még?"
 *   3. Nyeremények: a verseny dijai (fokusz), alatta a vasarloi sorsolas es a
 *      napkozbeni kisebb sorsolasok (kisebb kartyak)
 *   4. tomoren: Így működik, visszaszamlalo, helyszin es terkep, belepo, Szabályzat
 *
 * Elojelentkezes: belepve egy koppintas; kijelentkezve a kodos belepes a
 * gomb alatt (BelepesBeagyazott), utana magatol jelentkezik. Uj fioknal
 * az "Ott leszel ✓" alatt a regisztracios ajandek sora. A forras (UTM,
 * hivatkozo) memoriaban, a jelentkezessel megy.
 *
 * Szakaszok a szerver ideje szerint: elotte visszaszamlalo; 11:00 es 18:00
 * kozott "Most zajlik – gyere be!"; utana "Ez volt" (a fooldalon ilyenkor
 * mar nincs atvetel).
 */
export default function EsemenyBlokk({ fooldal = false }: { fooldal?: boolean }) {
  const fiok = useFiok()
  const [allapot, setAllapot] = useState<EsemenyAllapot | null>(null)
  const [eltolas, setEltolas] = useState(0)
  // Elorenderelesnel (es az elso rajzolasnal) nincs ido: a visszaszamlalo csak utana latszik
  const [most, setMost] = useState<number | null>(null)
  const [belepesNyitva, setBelepesNyitva] = useState(false)
  const [profilKell, setProfilKell] = useState(false)
  const [ujFiok, setUjFiok] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const [uzenet, setUzenet] = useState<string | null>(null)
  const belepesHely = useRef<HTMLDivElement>(null)

  const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null

  useEffect(() => {
    forrasRogzitese()
    setMost(Date.now())
    const ido = window.setInterval(() => setMost(Date.now()), 1000)
    return () => window.clearInterval(ido)
  }, [])

  // Allapot (szamlalo, sajat jelentkezes, szerver ideje); belepeskor ujra
  useEffect(() => {
    if (fiok.allapot === 'ismeretlen') return
    let el = true
    const kuldve = Date.now()
    void esemenyAllapot(E.slug, fiok.allapot === 'bent').then((a) => {
      if (!el || !a) return
      setAllapot(a)
      setEltolas(Date.parse(a.most) - (kuldve + Date.now()) / 2)
    })
    return () => {
      el = false
    }
  }, [fiok.allapot, fiok.keresztnev])

  const szerverIdo = most === null ? null : most + eltolas
  const szakasz = szerverIdo === null ? 'elotte' : esemenySzakasz(KEZDES, VEGE, szerverIdo)
  const jelentkezett = allapot?.jelentkezett === true

  const jelentkezik = async () => {
    setDolgozik(true)
    setHiba(null)
    try {
      const r = await esemenyJelentkezes(E.slug)
      setAllapot((a) => (a ? { ...a, jelentkezett: true, db: r.db ?? a.db } : a))
      setBelepesNyitva(false)
      setProfilKell(false)
    } catch (h) {
      const szoveg = h instanceof FiokHiba ? h.message : 'Nem sikerült a jelentkezés. Próbáld újra.'
      // Belepett, de nincs profilja (keresztnev, 16+): itt toltheti ki
      if (szoveg.startsWith('Előbb add meg')) {
        setProfilKell(true)
        setBelepesNyitva(true)
      } else {
        setHiba(szoveg)
      }
    } finally {
      setDolgozik(false)
    }
  }

  const gomb = () => {
    if (belepve) {
      void jelentkezik()
      return
    }
    setProfilKell(fiok.allapot === 'bent' && fiok.keresztnev === null)
    setBelepesNyitva(true)
    window.setTimeout(() => belepesHely.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const lemond = async () => {
    setDolgozik(true)
    setHiba(null)
    try {
      await esemenyLemondas(E.slug)
      setAllapot((a) => (a ? { ...a, jelentkezett: false } : a))
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült lemondani. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  const megoszt = async () => {
    setUzenet(null)
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: E.nev, text: E.megosztasSzoveg, url: OLDAL_URL })
        return
      }
    } catch (h) {
      if (h instanceof DOMException && h.name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(`${E.megosztasSzoveg} ${OLDAL_URL}`)
      setUzenet('Link kimásolva, küldd el a haverjaidnak.')
    } catch {
      setUzenet(OLDAL_URL)
    }
  }

  const db = allapot?.db ?? null
  // Uj fiok (most regisztralt): a regisztracios ajandek is jar, ha meg nem valasztott
  const ajandekSor = ujFiok && valaszthat(welcomeAllapot(fiok.igenylesek))
  const Cim = fooldal ? 'h2' : 'h1'

  return (
    <div className="ev-tartalom">
      {/* A plakaton minden adat rajta van: a szoveg csak a keresonek es a kepernyoolvasonak */}
      <Cim className="sr-only">
        {E.nev}, {E.datumSzoveg}, {E.idoSzoveg}, {E.helyszin}
      </Cim>
      <figure className="ev-plakat">
        <picture>
          <source type="image/webp" srcSet={PLAKAT_WEBP_SRCSET} sizes={PLAKAT_SIZES} />
          <img
          src={E.plakatKicsi}
          srcSet={PLAKAT_SRCSET}
          sizes={PLAKAT_SIZES}
          alt={E.plakatAlt}
          width={E.plakatSzel}
          height={E.plakatMag}
          fetchPriority="high"
          decoding="async"
          />
        </picture>
      </figure>

      <section className="ev-jelentkezes" aria-label="Előjelentkezés">
        {szakasz === 'zajlik' ? (
          <p className="ev-most">
            <strong>Most zajlik – gyere be!</strong>
            <a href={E.terkepUrl} target="_blank" rel="noopener noreferrer">
              {helyszinSor || E.helyszin} ↗
            </a>
          </p>
        ) : null}

        {szakasz === 'vege' ? (
          <p className="ev-vege">Ez volt! Köszi mindenkinek, aki ott volt.</p>
        ) : jelentkezett ? (
          <div className="ev-kesz">
            <p className="ev-ott-leszel" role="status">
              Ott leszel ✓
            </p>
            {ajandekSor ? (
              <a className="ev-ajandek" href="/ajandek/">
                Új fiókkal regisztrációs ajándék is jár neked →
              </a>
            ) : null}
            <div className="ev-kesz-gombok">
              <details className="ev-naptar">
                <summary className="fk-gomb-masod">Naptárba</summary>
                <div className="ev-naptar-lista">
                  <a href={GOOGLE_NAPTAR} target="_blank" rel="noopener noreferrer">
                    Google Naptár ↗
                  </a>
                  <a href={ICS_URL} download={`${E.slug}.ics`}>
                    Apple / Outlook (.ics)
                  </a>
                </div>
              </details>
              <button type="button" className="fk-gomb-masod" onClick={() => void megoszt()}>
                Megosztás
              </button>
            </div>
            {uzenet ? <p className="ev-uzenet">{uzenet}</p> : null}
            <button type="button" className="fiok-szoveggomb ev-lemond" onClick={() => void lemond()} disabled={dolgozik}>
              Mégsem jövök
            </button>
          </div>
        ) : (
          <button type="button" className="tn-kapszula mozi-gomb ev-cta" onClick={gomb} disabled={dolgozik || fiok.allapot === 'ismeretlen'}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet ev-cta-felirat">{dolgozik ? 'Pillanat...' : 'Előjelentkezem'}</span>
          </button>
        )}
        {hiba ? (
          <p className="mozi-hiba" role="alert">
            {hiba}
          </p>
        ) : null}
        {db !== null && szakasz !== 'vege' ? (
          <p className="ev-szamlalo">
            Már {db}-{anEn(db)} jelentkeztek
          </p>
        ) : null}
        {szakasz !== 'vege' ? (
          <p className="ev-kicsi">16 év alatt? Előjelentkezés nélkül is jöhetsz, a helyszínen tudsz nevezni.</p>
        ) : null}
        <p className="ev-mi-meg">
          <strong>Mi lesz még?</strong> {E.miLeszMeg.join(' · ')}
        </p>
      </section>

      {belepesNyitva && !jelentkezett && szakasz !== 'vege' ? (
        <section ref={belepesHely} className="mozi-oldal-panel ev-belepes" aria-label="Belépés az előjelentkezéshez">
          <div className="tn-panel-belso mozi-panel">
            <h2 className="ev-alcim">{profilKell ? 'Még egy lépés' : 'Előjelentkezés 30 mp alatt'}</h2>
            <BelepesBeagyazott
              key={profilKell ? 'profil' : 'email'}
              kezdoLepes={profilKell ? 'profil' : 'email'}
              bevezeto="Csak az e-mail-címed kell: küldünk egy 6 jegyű kódot, és már jelentkeztél is. Jelszó nincs, és ezzel SideQuest fiókot is kapsz."
              onKesz={(uj) => {
                setUjFiok(uj)
                void jelentkezik()
              }}
            />
          </div>
        </section>
      ) : null}

      {/* Nyeremenyek: a verseny (fokusz) es alatta a vasarloi sorsolas (kisebb kartya) */}
      <section className="ev-nyeremenyek" aria-labelledby="ev-nyeremenyek-cim">
        <h2 id="ev-nyeremenyek-cim" className="ev-nyer-cim">
          {E.nyeremenyCim}
        </h2>

        <div className="ev-verseny">
          <h3 className="ev-verseny-cim">
            Outfit Battle nyeremények
          </h3>
          <p className="ev-verseny-al">A legjobb outfitek nyernek:</p>
          <ul className="ev-nyer-lista">
            {NYEREMENYEK.map((n) => (
              <li key={n.nev} className={`ev-nyer-kartya${n.kep ? ' ev-nyer-kepes' : ''}`}>
                {n.kep ? (
                  <img className="ev-nyer-kep" src={n.kep} alt={n.nev} loading="lazy" decoding="async" />
                ) : (
                  <span className="ev-nyer-ikon" aria-hidden="true">
                    {n.ikon}
                  </span>
                )}
                <span className="ev-nyer-nev">{n.nev}</span>
              </li>
            ))}
          </ul>
        </div>

        {SORSOLASOK.map(([so, szin]) => (
          <div key={so.cim} className={`ev-sorsolas ${szin}`}>
            {so.kep ? (
              <img className="ev-sorsolas-kep" src={so.kep} alt="" loading="lazy" decoding="async" />
            ) : (
              <span className="ev-nyer-ikon" aria-hidden="true">
                {so.ikon}
              </span>
            )}
            <div>
              <h3 className="ev-sorsolas-cim">{so.cim}</h3>
              <p className="ev-sorsolas-szoveg">{so.szoveg}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Tomoren: hogyan, mikor, hol, mennyiert, szabalyzat */}
      <section className="mozi-oldal-panel ev-szakasz ev-info" aria-label="Részletek">
        <div className="tn-panel-belso mozi-panel">
          <h2 className="ev-alcim">Így működik</h2>
          <ol className="ev-lista ev-lista-szam">
            {E.hogyan.map((l) => (
              <li key={l}>{instaLinkek(l)}</li>
            ))}
          </ol>
          {szakasz === 'elotte' && szerverIdo !== null ? (
            <div className="ev-ora">
              <Visszaszamlalo cel={KEZDES} most={szerverIdo} felirat="Kezdésig" />
            </div>
          ) : null}
          <p className="ev-szoveg ev-hely">
            <strong>{E.helyszin}</strong>
            {E.cim ? `, ${E.cim}` : null}
            <br />
            {E.datumSzoveg} · {E.idoSzoveg}
          </p>
          <a className="fk-gomb-masod ev-terkep" href={E.terkepUrl} target="_blank" rel="noopener noreferrer">
            Megnyitás a Google Térképen ↗
          </a>
          <p className="ev-szoveg">
            <strong>Belépő:</strong> {E.belepo}
          </p>
          <p className="ev-szoveg">
            <a href={`/${E.slug}/szabalyzat/`}>Szabályzat</a>
          </p>
        </div>
      </section>
    </div>
  )
}

/** Instagram nevek (@side_quest.bp, @budapestvintagestore) linkkel; egy esetleges [HELYORZO] sima szoveg marad. */
export function instaLinkek(szoveg: string) {
  const reszek = szoveg.split(/(@[A-Za-z0-9._]*[A-Za-z0-9_])/g)
  return reszek.map((r, i) =>
    /^@[A-Za-z0-9._]*[A-Za-z0-9_]$/.test(r) ? (
      <a key={i} href={`https://www.instagram.com/${r.slice(1)}/`} target="_blank" rel="noopener noreferrer">
        {r}
      </a>
    ) : (
      r
    ),
  )
}
