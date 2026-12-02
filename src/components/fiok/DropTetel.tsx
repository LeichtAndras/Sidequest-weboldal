import { useEffect, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import CouponCode from '../CouponCode'
import {
  FiokHiba,
  belepesNyitasa,
  dropIgenyles,
  igenylesBevaltasa,
  useFiok,
  type AktivBevaltas,
} from '../../fiok/fiok'
import { dropAllapot, dropIndulas, dropZaroSzoveg, hataridoNap, type Ajanlat } from '../../fiok/kinalat'
import { bevalthatoMost, korlatMondat, mikortolGomb, pipaSzoveg, vanKorlat } from '../../fiok/napkorlat'
import { partnerek } from './BevaltasFolyamat'
import BevaltasKepernyo from './BevaltasKepernyo'
import Visszaszamlalo from './Visszaszamlalo'

import MarkaLogo from './MarkaLogo'
import KulsoGomb from '../KulsoGomb'
import { FoglalasLepes, FoglalasMegjegyzes } from './DropFoglalas'
import AjandekKartya, { dropSzazalek, fejenkentiAr } from './AjandekKartya'
import FizetettCimke from '../FizetettCimke'
import partnerAdat from '../../data/partners.json'
import type { Partner } from '../../types'

/** Fizetett kampanyu helyek (partners.json fizetettKampany): a drop oldalon is jelolve. */
const FIZETETT_KAMPANY = new Set((partnerAdat as Partner[]).filter((p) => p.fizetettKampany).map((p) => p.slug))
import { oraPercMp, useFomo } from '../../fiok/fomo'
import { dropCelOlvasasa, dropCelTorlese, regPopupNyitasa } from '../../fiok/regPopup'
import { valaszthat, welcomeAllapot } from '../../fiok/fiok'
import { FomoSzalagok, MaIgenyelt } from './Fomo'
import { kattintasNaplo } from '../../fiok/kattintas'

const ket = (n: number) => String(n).padStart(2, '0')

/** "23:14:05" (ora:perc:mp) a varakozas vegeig. */
function hatraOra(ms: number): string {
  const mp = Math.max(0, Math.ceil(ms / 1000))
  return `${ket(Math.floor(mp / 3600))}:${ket(Math.floor((mp % 3600) / 60))}:${ket(mp % 60)}`
}

const BEVALTVA = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/**
 * Egy drop a /drop/ oldalon.
 *   kozelgo: visszaszamlalo az indulasig (a szerver idejehez igazitva)
 *   elo:     "Még X db" es "Igénylem"; kijelentkezve a belepest nyitja
 *   lezart:  "Elfogyott X perc alatt" vagy "Lezárult"
 * Ha mar igenyelte: a sajat kodja. Helyszini partnernel a pultnal kell
 * bevaltani (ugyanaz a kepernyo), online partnernel a kod a beváltás.
 * Foglalos helynel (pl. Padel King) a kod alatt ket lepes: foglalas, aztan
 * Beváltom. Hogy jar-e darab, a szerver donti el.
 *
 * Ismetelheto drop (varakozas_ora, pl. Padel King): egyszerre egy aktiv kod;
 * a hasznalat, a lejarat vagy a visszaadas utan varakozas, a kartyan
 * visszaszamlalassal ("Újra igényelheted: 23:14:05"), aztan ujra igenyelheto.
 *
 * beagyazott: a partner oldalon, a "Hogyan" reszben (nev, ajanlat es
 * feltetel nelkul, azok ott a kedvezmeny reszben vannak).
 */
export default function DropTetel({
  ajanlat,
  most,
  beagyazott = false,
  kompakt = false,
}: {
  ajanlat: Ajanlat
  most: number
  beagyazott?: boolean
  /** A partner oldal kiemelt blokkjaban: keszlet sor es lepesek nelkul (azok kulon vannak) */
  kompakt?: boolean
}) {
  const fiok = useFiok()
  const fomo = useFomo()
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const [kerdes, setKerdes] = useState(false)
  const [aktiv, setAktiv] = useState<AktivBevaltas | null>(null)
  // Napkorlatos dropnal az igenyles elott megerosites, kotelezo pipaval
  const [igenyKerdes, setIgenyKerdes] = useState(false)
  const [erti, setErti] = useState(false)

  useEffect(() => {
    if (!igenyKerdes) return
    const feloldas = gorgetesZarolasa()
    return () => {
      feloldas()
    }
  }, [igenyKerdes])

  useEffect(() => {
    if (!kerdes) return
    // iOS-on is biztos zar, lasd gorgetesZar.ts
    const feloldas = gorgetesZarolasa()
    return () => {
      feloldas()
    }
  }, [kerdes])

  const allapot = dropAllapot(ajanlat, most)
  const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null
  const ismetelheto = Boolean(ajanlat.varakozas_ora)
  // A legutobbi igenyles (a lista igenyles szerint csokkeno)
  const utolso = (fiok.igenylesek ?? []).find((c) => c.offer_id === ajanlat.id) ?? null
  // A pultnal beváltott kod kepernyoje 5 percig ujranyithato (online kodnal a
  // "bevaltva" a kiadas ideje, ott nincs kepernyo)
  const utolsoKepernyo = utolso?.bevaltva && !utolso.kod ? Date.parse(utolso.bevaltva) + 5 * 60 * 1000 > Date.now() : false
  // Ismetelheto dropnal a lezart (beváltott, lejart, visszaadott) kod mar nem
  // "sajat": utana varakozas jon, aztan ujra igenyelheto. Online kodnal (pl.
  // Playtomic) a kiadas nem beváltás: a kod a lejaratig a sajat, a varakozas
  // a lejarattol (vagy a visszaadastol) szamit, ugyanugy, mint a szerveren.
  const onlineKod = utolso?.kod != null
  const lezartKod =
    ismetelheto &&
    utolso !== null &&
    !utolsoKepernyo &&
    (onlineKod
      ? Boolean(utolso.visszaadva) || Date.parse(utolso.lejarat) <= most
      : utolso.bevaltva !== null || Boolean(utolso.visszaadva) || Date.parse(utolso.lejarat) <= most)
  const sajat = lezartKod ? null : utolso
  const ujra =
    lezartKod && utolso
      ? (onlineKod
          ? Date.parse(utolso.visszaadva ?? utolso.lejarat)
          : Math.min(Date.parse(utolso.bevaltva ?? utolso.visszaadva ?? utolso.lejarat), most)) +
        (ajanlat.varakozas_ora ?? 0) * 3600e3
      : null
  const varakozik = ujra !== null && most < ujra
  const kepernyoEl = sajat?.bevaltva ? utolsoKepernyo : false
  const korlat = vanKorlat(ajanlat)
  const hely = partnerek.get(ajanlat.partner_slug)
  const foglalas = hely?.bookingUrl
  // Foglalos helynel a kod alatt ket lepes: foglalas (kulso gomb), aztan Beváltom
  const foglalasLepes =
    !kompakt && hely?.booking === 'kotelezo' && foglalas ? (hely.foglalasLepes?.trim() || 'Foglalj időpontot') : null
  // FOMO: az igenyelt kodbol hatralevo ido ("Még 6 napod van beváltani", alatta ora:perc:mp)
  const kodHatra = fomo && sajat && !sajat.bevaltva && !sajat.kod ? Date.parse(sajat.lejarat) - most : null
  const feltetelek = (ajanlat.feltetel ?? '')
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean)
  // Az igenyelt (helyszini) kod most beváltható-e: ablak elott, rossz napon vagy lejarat utan nem
  const bevalthato = sajat && !sajat.kod ? bevalthatoMost(ajanlat, sajat.lejarat, most) : 'ok'

  // Regisztracio / belepes utan ide jott vissza (drop cel): magatol nyilik a megerosites
  useEffect(() => {
    if (!belepve || allapot !== 'elo' || sajat || varakozik) return
    if (dropCelOlvasasa() !== ajanlat.id) return
    dropCelTorlese()
    setHiba(null)
    setErti(false)
    if (korlat) setIgenyKerdes(true)
    document.getElementById(`drop-${ajanlat.id}`)?.scrollIntoView({ block: 'center' })
  }, [belepve, allapot, sajat, varakozik, ajanlat.id, korlat])

  const igenyel = async () => {
    setDolgozik(true)
    setHiba(null)
    try {
      await dropIgenyles(ajanlat.id)
      setIgenyKerdes(false)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült az igénylés. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  const bevalt = async () => {
    if (!sajat) return
    setDolgozik(true)
    setHiba(null)
    try {
      setAktiv(await igenylesBevaltasa(sajat.id))
      setKerdes(false)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült a beváltás. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  const bevaltomGomb = (
    <button
      type="button"
      className="tn-kapszula bev-gomb"
      onClick={kepernyoEl ? () => void bevalt() : () => setKerdes(true)}
      disabled={dolgozik || (!kepernyoEl && bevalthato !== 'ok')}
    >
      <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
        {kepernyoEl
          ? 'Aktív beváltás megnyitása'
          : bevalthato === 'elotte'
            ? mikortolGomb(ajanlat)
            : bevalthato === 'ma_nem'
              ? 'Ma nem váltható be'
              : 'Beváltom'}
      </span>
    </button>
  )

  return (
    <section id={`drop-${ajanlat.id}`} className={`${beagyazott ? 'drop-beagyazott' : 'tn-panel-blokk'} drop-tetel drop-${allapot}`}>
      {beagyazott ? null : (
        <>
          {/* Banner, ugyanaz a kartya, mint az /ajandek/ oldalon: foto, nev,
              LIMITÁLT, keszlet / ido szalag, a nagy dontott % matrica */}
          <h2 className="sr-only">{ajanlat.partner}</h2>
          <AjandekKartya
            statikus
            limitalt
            ajanlat={ajanlat}
            max={dropSzazalek(ajanlat)}
            elfogyott={allapot === 'lezart'}
            alsoSor={allapot === 'lezart' ? dropZaroSzoveg(ajanlat) : undefined}
            alsoElem={
              allapot === 'elo' ? (
                <FomoSzalagok ajanlat={ajanlat} most={most} />
              ) : allapot === 'kozelgo' ? (
                <span className="ap-also-sor">Indul: {dropIndulas(ajanlat)}</span>
              ) : undefined
            }
          />
          {FIZETETT_KAMPANY.has(ajanlat.partner_slug) ? (
            <p className="fizetett-sor">
              <FizetettCimke />
            </p>
          ) : null}
          {fejenkentiAr(ajanlat.partner_slug) ? <p className="drop-ar">{fejenkentiAr(ajanlat.partner_slug)}</p> : null}
          {/* Ha a feltetelek elso sora a szoveggel kezdodik (pl. Padel King: "3 000 Ft
              kedvezmény a pályafoglalásból: ..."), a szoveg nem ismetlodik */}
          {feltetelek[0]?.startsWith(ajanlat.szoveg) ? null : (
            <p className="drop-ajanlat drop-ajanlat-banner-alatt">{ajanlat.szoveg}</p>
          )}
          {/* Napkorlat: nem lehet elnezni (a sima 25%-os kedvezmeny barmelyik nap jo, ez nem) */}
          {/* Igenyles utan a sajat resznel all (egyszer), lezart dropnal mar nem kell. Ha a
              dropnak sajat feltetelei vannak (pl. "Csak hétvégi..."), azok mondjak el. */}
          {korlat && !sajat && allapot !== 'lezart' && feltetelek.length === 0 ? (
            <p className="drop-korlat">{korlatMondat(ajanlat)}</p>
          ) : null}
          {feltetelek.length > 1 ? (
            <ul className="drop-feltetelek">
              {feltetelek.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ) : feltetelek.length === 1 ? (
            <p className="drop-feltetel">{feltetelek[0]}</p>
          ) : null}
          {/* Kodos foglalas (offers.foglalas, pl. Playtomic): a link mar igenyles elott is latszik */}
          {ajanlat.foglalas?.mod === 'kod' && ajanlat.foglalas.url ? (
            <a
              className="drop-foglalas-link drop-idopont-link"
              href={ajanlat.foglalas.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => kattintasNaplo(ajanlat.partner_slug, 'foglalas')}
            >
              Időpontfoglalás →
            </a>
          ) : null}
        </>
      )}

      {allapot === 'kozelgo' ? (
        <>
          <Visszaszamlalo cel={Date.parse(ajanlat.drop_kezdes!)} most={most} felirat={`Indul: ${dropIndulas(ajanlat)}`} />
          <p className="bev-keret">{ajanlat.keret} db lesz</p>
        </>
      ) : null}

      {/* Ismetelheto drop: varakozas a kovetkezo igenylesig */}
      {varakozik && utolso ? (
        <div className="drop-varakozas">
          <p className="mozi-jelzes">
            {utolso.kod
              ? utolso.visszaadva
                ? 'A kódot visszaadtad.'
                : `A kódod lejárt: ${BEVALTVA.format(new Date(utolso.lejarat))}.`
              : utolso.bevaltva
              ? `Beváltva: ${BEVALTVA.format(new Date(utolso.bevaltva))}`
              : utolso.visszaadva
                ? 'A kódot visszaadtad.'
                : 'A kódod lejárt, nem váltottad be időben.'}
          </p>
          <p className="drop-ujra" role="timer" aria-live="off">
            Újra igényelheted: <span className="drop-ujra-ido">{hatraOra(ujra! - most)}</span>
          </p>
        </div>
      ) : null}

      {allapot === 'elo' && !sajat && !varakozik ? (
        <>
          {/* FOMO-ban a keszlet a szalagon (vagy a partner oldal blokkjaban nagyban) */}
          {fomo || kompakt ? null : <p className="bev-keret">Még {ajanlat.szabad} maradt</p>}
          {/* Egyedi online kod (pl. Padel, Playtomic): az igenylessel rogton latszik */}
          {ajanlat.mod === 'online_kod' && !ajanlat.kozos ? (
            <p className="drop-figyelmeztetes">Igénylés után a kódot nem tudod visszaadni.</p>
          ) : null}
          <button
            type="button"
            className="tn-kapszula bev-gomb"
            onClick={
              !belepve
                ? fomo
                  ? () => regPopupNyitasa(ajanlat.id)
                  : belepesNyitasa
                : korlat
                  ? () => {
                      setHiba(null)
                      setErti(false)
                      setIgenyKerdes(true)
                    }
                  : () => void igenyel()
            }
            disabled={dolgozik || (fiok.allapot === 'bent' && !belepve)}
          >
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
              {dolgozik ? (
                'Pillanat...'
              ) : belepve ? (
                'Igénylem'
              ) : fomo ? (
                <>
                  <Lakat /> Regisztrálok és igénylem
                </>
              ) : (
                'Lépj be az igényléshez'
              )}
            </span>
          </button>
          {fomo && !kompakt ? <MaIgenyelt ajanlat={ajanlat} /> : null}
          <p className="drop-szabaly">
            {ismetelheto
              ? `Egyszerre egy kódod lehet. Felhasználás vagy lejárat után ${ajanlat.varakozas_ora} óra múlva újra igényelheted.`
              : 'Fiókonként egy igényelhető.'}
          </p>
        </>
      ) : null}

      {allapot === 'lezart' && !sajat && !varakozik ? <p className="drop-zarva">{dropZaroSzoveg(ajanlat)}</p> : null}

      {sajat ? (
        <div className="drop-sajat">
          {sajat.visszaadva ? (
            <p className="mozi-jelzes">Ezt a dropot visszaadtad, újra nem igényelheted.</p>
          ) : sajat.kod && ajanlat.foglalas?.mod === 'kod' && ajanlat.foglalas.url ? (
            // Egyedi online kod (pl. Playtomic): a kod nagyban, Masolas, foglalas gomb, magyarazat
            <div className="drop-online-kod">
              <p className="bev-kod-cimke">Megvan! A kódod {hataridoNap(sajat.lejarat)}-ig érvényes.</p>
              <KodNagy kod={sajat.kod} partner={ajanlat.partner_slug} />
              <a
                className="tn-kapszula bev-gomb drop-playtomic-gomb"
                href={ajanlat.foglalas.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => kattintasNaplo(ajanlat.partner_slug, 'foglalas')}
              >
                <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
                  {ajanlat.foglalas.felirat ?? 'Időpontfoglalás'} →
                </span>
              </a>
              {ajanlat.foglalas.lepes ? <p className="drop-online-magyarazat">{ajanlat.foglalas.lepes}</p> : null}
              <p className="bev-egy-kod">1 kód / foglalás</p>
            </div>
          ) : sajat.kod ? (
            <>
              <p className="bev-kod-cimke">
                Megvan! Foglaláskor írd be, {hataridoNap(sajat.lejarat)}-ig érvényes.
              </p>
              <CouponCode code={sajat.kod} />
              {foglalas ? (
                <a className="tn-kapszula tn-kapszula-panel bev-foglalas" href={foglalas} target="_blank" rel="noopener noreferrer">
                  <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '0.9rem' }}>
                    {hely?.bookingLabel ?? 'Időpontfoglalás'}
                  </span>
                </a>
              ) : null}
              <p className="bev-egy-kod">1 kód / foglalás</p>
            </>
          ) : sajat.bevaltva && !kepernyoEl ? (
            <p className="mozi-jelzes">Beváltva: {BEVALTVA.format(new Date(sajat.bevaltva))}</p>
          ) : bevalthato === 'lejart' && !sajat.bevaltva ? (
            <p className="mozi-jelzes">A kódod lejárt, nem váltottad be időben.</p>
          ) : (
            <>
              <p className="bev-kod-cimke">
                {kepernyoEl
                  ? 'Beváltás folyamatban.'
                  : ismetelheto
                    ? `Megvan! A kódod ${hataridoNap(sajat.lejarat)}-ig érvényes.`
                    : korlat
                      ? 'Megvan! A pultnál váltod be.'
                      : `Megvan! ${hataridoNap(sajat.lejarat)}-ig váltsd be a pultnál.`}
              </p>
              {kodHatra !== null && kodHatra > 0 && !kepernyoEl ? (
                <p className="drop-kod-hatra" role="timer" aria-live="off">
                  {kodHatra > 86400e3
                    ? `Még ${Math.floor(kodHatra / 86400e3)} napod van beváltani`
                    : 'Ma lejár a kódod!'}
                  <span className="drop-kod-ora">
                    {kodHatra > 86400e3 ? `${Math.floor(kodHatra / 86400e3)} nap ` : ''}
                    {oraPercMp(kodHatra % 86400e3)}
                  </span>
                </p>
              ) : null}
              {ajanlat.foglalas && !kompakt && !kepernyoEl ? (
                // Foglalasi mod az ajanlat adatabol (telefon / kod): megjegyzes, 1. foglalas, 2. Beváltom
                <>
                  <FoglalasMegjegyzes f={ajanlat.foglalas} />
                  <ol className="pb-lepesek drop-lepesek">
                    <FoglalasLepes f={ajanlat.foglalas} partner={ajanlat.partner_slug} />
                    <li className="pb-lepes">
                      <p className="pb-lepes-szoveg">
                        {hely?.bevaltasLepes?.trim() || 'A helyszínen, fizetés előtt nyomd meg a Beváltom gombot, és mutasd meg a képernyőt.'}
                      </p>
                      {korlat ? <p className="drop-korlat drop-korlat-kicsi">{korlatMondat(ajanlat)}</p> : null}
                      {bevaltomGomb}
                    </li>
                  </ol>
                </>
              ) : foglalasLepes && !kepernyoEl ? (
                // Foglalos hely: 1. foglalas, 2. Beváltom (a pultnal)
                <ol className="pb-lepesek drop-lepesek">
                  <li className="pb-lepes">
                    <p className="pb-lepes-szoveg">{foglalasLepes}</p>
                    <KulsoGomb href={foglalas!} felirat={hely?.bookingLabel ?? 'Időpontfoglalás'} partner={ajanlat.partner_slug} />
                  </li>
                  <li className="pb-lepes">
                    <p className="pb-lepes-szoveg">
                      {hely?.bevaltasLepes?.trim() || 'A helyszínen, fizetés előtt nyomd meg, és mutasd meg a képernyőt.'}
                    </p>
                    {korlat ? <p className="drop-korlat drop-korlat-kicsi">{korlatMondat(ajanlat)}</p> : null}
                    {bevaltomGomb}
                  </li>
                </ol>
              ) : (
                <>
                  {/* Az igenyles utan is ott a korlat, hogy ne lepje meg a pultnal */}
                  {korlat && !kepernyoEl ? <p className="drop-korlat drop-korlat-kicsi">{korlatMondat(ajanlat)}</p> : null}
                  {bevaltomGomb}
                </>
              )}
              <p className="bev-egy-kod">1 kód / foglalás</p>
            </>
          )}
          {/* Dropbol regisztralt: a drop utan az udvozlo ajandek */}
          {fomo && valaszthat(welcomeAllapot(fiok.igenylesek)) ? (
            <a className="drop-ajandek-link" href="/ajandek/">
              Még vár rád egy üdvözlő ajándék →
            </a>
          ) : null}
        </div>
      ) : null}

      {hiba && !kerdes ? <p className="mozi-hiba">{hiba}</p> : null}

      {kerdes
        ? createPortal(
            <div
              className="fiok-retes"
              role="dialog"
              aria-modal="true"
              aria-label="Beváltás megerősítése"
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) setKerdes(false)
              }}
            >
              <MarkaLogo />
              <div className="fiok-lap mozi-oldal-panel">
                <div className="tn-panel-belso mozi-panel fiok-lap-belso">
                  <p className="bev-megerosites-cim">Csak a pultnál nyisd meg, 5 percig érvényes.</p>
                  <p className="mozi-jelzes">
                    {`Drop, ${ajanlat.partner}: ${ajanlat.szoveg}. Egyszer használható: amint megnyomod, beváltottnak számít, és 5 percig látszik a képernyőn. Mutasd meg a pultnál. 1 kód / foglalás.`}
                  </p>
                  {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
                  <button type="button" className="tn-kapszula mozi-gomb" onClick={() => void bevalt()} disabled={dolgozik}>
                    <span className="tn-gomb-felirat tn-gomb-felirat-sotet">
                      {dolgozik ? 'Pillanat...' : 'A pultnál vagyok, mutasd'}
                    </span>
                  </button>
                  <div className="fiok-masodlagos">
                    <button type="button" className="fiok-szoveggomb" onClick={() => setKerdes(false)} disabled={dolgozik}>
                      Mégsem
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {igenyKerdes
        ? createPortal(
            <div
              className="fiok-retes ap-retes"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`drop-korlat-${ajanlat.id}`}
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) setIgenyKerdes(false)
              }}
            >
              <MarkaLogo />
              <div className="fiok-lap mozi-oldal-panel ap-lap">
                <div className="tn-panel-belso mozi-panel fiok-lap-belso ap-belso">
                  <span className="ap-fogo" aria-hidden="true" />
                  <p className="bev-megerosites-cim">Mielőtt igényled</p>
                  <p id={`drop-korlat-${ajanlat.id}`} className="drop-korlat-nagy">
                    {korlatMondat(ajanlat, 'Ez a kedvezmény csak')}
                  </p>
                  <p className="mozi-jelzes">
                    {ajanlat.partner}: {ajanlat.szoveg}.{ajanlat.feltetel ? ` ${ajanlat.feltetel}` : ''}
                  </p>
                  <label className="fiok-pipa drop-pipa">
                    <input type="checkbox" checked={erti} onChange={(e) => setErti(e.target.checked)} disabled={dolgozik} />
                    <span>{ajanlat.foglalas?.pipa ?? pipaSzoveg(ajanlat)}</span>
                  </label>
                  {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
                  <button
                    type="button"
                    className="tn-kapszula mozi-gomb ap-cta"
                    onClick={() => void igenyel()}
                    disabled={dolgozik || !erti}
                  >
                    <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{dolgozik ? 'Pillanat...' : 'Igénylem'}</span>
                  </button>
                  <div className="fiok-masodlagos">
                    <button type="button" className="fiok-szoveggomb" onClick={() => setIgenyKerdes(false)} disabled={dolgozik}>
                      Mégsem
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {aktiv ? <BevaltasKepernyo bevaltas={aktiv} onBezar={() => setAktiv(null)} /> : null}
    </section>
  )
}

/** Kis lakat a "Regisztrálok és igénylem" gombon. */
function Lakat() {
  return (
    <svg className="drop-lakat" viewBox="0 0 24 24" width="0.95em" height="0.95em" aria-hidden="true">
      <path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor" />
    </svg>
  )
}

/**
 * Egyedi online kod nagyban, alatta teljes szelessegu Masolas gomb
 * ("Kimásolva ✓" 2 mp-ig). A masolas kattintaskent is naplozodik.
 */
function KodNagy({ kod, partner }: { kod: string; partner: string }) {
  const [kesz, setKesz] = useState(false)
  useEffect(() => {
    if (!kesz) return
    const ido = window.setTimeout(() => setKesz(false), 2000)
    return () => window.clearTimeout(ido)
  }, [kesz])

  const masol = async () => {
    kattintasNaplo(partner, 'masolas')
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
  }

  return (
    <div className="drop-kod-nagy">
      <code className="drop-kod-nagy-szoveg">{kod}</code>
      <button type="button" className="tn-kapszula bev-gomb drop-masolas-gomb" onClick={() => void masol()}>
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat" aria-live="polite">
          {kesz ? 'Kimásolva ✓' : 'Másolás'}
        </span>
      </button>
    </div>
  )
}
