import { useEffect, useRef, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import type { Partner } from '../../types'
import CouponCode from '../CouponCode'
import RegisztracioSor from './RegisztracioSor'
import { budapestiNap } from '../../ajanlat/valasztas'
import { FiokHiba, alapBevaltasa, alapBevaltasaAnonim, anonimKerese, bevaltasKerese, useFiok } from '../../fiok/fiok'
import { akcioSzoveg, alapAjanlat, keretSzoveg, useKinalat } from '../../fiok/kinalat'
import { kartyaMutatasa, regisztracioBevaltashoz, useBevaltasCimbol } from '../../fiok/bevaltasKeres'
import { felfedveBeallit } from '../../fiok/felfedes'

const ANONIM_KOD = 'sq-anon-kod'

/**
 * Belepes nelkul a ma mar felfedett kozos kod (pl. SIDEQUEST10). Ugyanazon a
 * napon az ujabb koppintas nem kuld uj igenylest a szervernek (a statisztika
 * igy fejenkent, naponta egyet szamol).
 */
function maiAnonimKod(slug: string): string | null {
  try {
    const k = (JSON.parse(localStorage.getItem(ANONIM_KOD) ?? '{}') as Record<string, { kod: string; nap?: string }>)[slug]
    return k && k.nap === budapestiNap() ? k.kod : null
  } catch {
    return null
  }
}

function anonimKodMentese(slug: string, kod: string) {
  try {
    const t = JSON.parse(localStorage.getItem(ANONIM_KOD) ?? '{}') as Record<string, { kod: string; nap: string }>
    t[slug] = { kod, nap: budapestiNap() }
    localStorage.setItem(ANONIM_KOD, JSON.stringify(t))
  } catch {
    // Tarolo nelkul legfeljebb ujra szamoljuk
  }
}

/**
 * A kod vagolapra masolasa. A koppintas pillanataban kell elinditani (iOS-en
 * kulonben tiltott), ezert a kod lehet meg uton (Promise): a ClipboardItem
 * megvarja. Igaz, ha sikerult.
 */
async function vagolapra(kod: Promise<string>): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/plain': kod.then((k) => new Blob([k], { type: 'text/plain' })) }),
      ])
      return true
    }
  } catch {
    // tovabb a sima szovegre
  }
  try {
    await navigator.clipboard.writeText(await kod)
    return true
  } catch {
    return false
  }
}

const DATUM = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric' })

/**
 * Online partnereknel az alap kedvezmeny kodja, amit foglalaskor kell beirni.
 *
 * Kozos kodnal (Pixity, SIDEQUEST10; korlatlan): nincs megerosites. A
 * "Kódot kérek" koppintasra a kod rogton a gomb helyen latszik (masolas
 * gombbal es a foglalasi oldallal), a vagolapra is kerul ("Kimásolva"). A
 * felfedes igenylesnek szamit a statisztikaban (belepve es nelkule is), de
 * ugyanaz a ember ugyanazon a napon csak egyszer.
 *
 * Kodbanknal (egyedi kodok, pl. Rage Room): a kod tenyleg fogy, ezert marad
 * a megerosito lap, es csak belepve kerheto.
 */
export default function OnlineKodBlokk({ partner }: { partner: Partner }) {
  const fiok = useFiok()
  const kinalat = useKinalat()
  const [kerdes, setKerdes] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  // Kozos kodnal: a felfedett kod (a gomb helyen) es a rovid "Kimásolva" jelzes
  const [felfedve, setFelfedve] = useState<string | null>(null)
  const [jelzes, setJelzes] = useState<string | null>(null)
  const jelzesIdo = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(jelzesIdo.current), [])

  const alap = alapAjanlat(kinalat, partner.slug)
  const kozos = alap?.kozos === true
  const sajat = (fiok.igenylesek ?? []).filter((c) => c.partner_slug === partner.slug && c.kod)
  const ervenyes = sajat.filter((c) => Date.parse(c.lejarat) > Date.now())
  const maiAlap = sajat.filter((c) => c.tipus === 'alap' && budapestiNap(Date.parse(c.igenyelve)) === budapestiNap())
  const maiDarab = maiAlap.length

  useEffect(() => {
    if (!kerdes) return
    // iOS-on is biztos zar, lasd gorgetesZar.ts
    const feloldas = gorgetesZarolasa()
    return () => {
      feloldas()
    }
  }, [kerdes])

  useBevaltasCimbol(partner.slug)

  const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null
  const betolt =
    !kinalat || (fiok.allapot === 'bent' && (fiok.email === null || (fiok.keresztnev !== null && fiok.igenylesek === null)))
  const szoveg = alap?.szoveg ?? partner.discount
  const elfogyott = alap !== null && alap.szabad < 1
  const napiLimit = Boolean(alap?.napi_limit && maiDarab >= alap.napi_limit)

  /** Kozos kod: felfedes, masolas, jelzes; uj igenyles csak, ha ma meg nem volt. */
  const felfed = () => {
    if (!alap || dolgozik) return
    setHiba(null)
    // Ma mar felfedte: nincs uj igenyles (belepve a sajat igenylesbol, kulonben a tarolobol)
    const mar = belepve ? (maiAlap[0]?.kod ?? null) : maiAnonimKod(partner.slug)
    const kod: Promise<string> = mar
      ? Promise.resolve(mar)
      : (belepve ? alapBevaltasa(alap.id) : alapBevaltasaAnonim(alap.id)).then(({ kod: k }) => {
          if (!k) throw new FiokHiba('Nem sikerült kódot kérni. Próbáld újra.')
          if (!belepve) anonimKodMentese(partner.slug, k)
          return k
        })
    // A masolast meg a koppintasban kell inditani
    const masolva = vagolapra(kod)
    if (!mar) setDolgozik(true)
    kod
      .then(async (k) => {
        setFelfedve(k)
        // Az also "Időpontfoglalás" gomb eltunik: itt a nagy foglalasi gomb
        felfedveBeallit(partner.slug)
        if (await masolva) {
          setJelzes(`Kimásolva: ${k}`)
          window.clearTimeout(jelzesIdo.current)
          jelzesIdo.current = window.setTimeout(() => setJelzes(null), 2200)
        }
      })
      .catch((h) => setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült kódot kérni. Próbáld újra.'))
      .finally(() => setDolgozik(false))
  }

  // Regisztracio vagy belepes utan (vagy a ?bevaltas=1 cimrol)
  const keres = fiok.bevaltasKeres === partner.slug
  useEffect(() => {
    if (!keres) return
    if (fiok.allapot === 'kint') {
      bevaltasKerese(null)
      return
    }
    if (betolt || !belepve) return
    bevaltasKerese(null)
    if (fiok.bevaltasGorget) kartyaMutatasa(partner.slug)
    // Kodbanknal a megerosito lap nyilik; kozos kodnal a gomb rogton mukodik
    if (!kozos && ervenyes.length === 0 && alap && !elfogyott && !napiLimit) setKerdes(true)
  }, [keres, betolt, belepve, fiok.allapot]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Regisztráció nélkül folytatom" (kozos kodnal mar nem kell, de ha jon, nullazzuk)
  const anonimKeres = fiok.anonimKeres === partner.slug
  useEffect(() => {
    if (anonimKeres) anonimKerese(null)
  }, [anonimKeres])

  // A kozos kod alap igenyleset a felfedes mutatja; a lista a tobbi kodot (pl. ajandek)
  const listaKodok = ervenyes.filter((c) => !(kozos && c.tipus === 'alap'))
  if (kinalat && !alap && listaKodok.length === 0) return null

  // Kodbank: megerosites utan kod (csak belepve)
  const kerd = async () => {
    if (!alap) return
    setDolgozik(true)
    setHiba(null)
    try {
      await alapBevaltasa(alap.id)
      setKerdes(false)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült kódot kérni. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  let felirat = `Kódot kérek: ${szoveg}`
  let kattintas: () => void = kozos
    ? felfed
    : () => {
        setHiba(null)
        setKerdes(true)
      }
  // Kozos kodnal a napi limit nem tilt: ma mar megvan, ujra megmutatjuk
  let tiltva = elfogyott || (!kozos && napiLimit)
  if (betolt) {
    felirat = 'Betöltés...'
    tiltva = true
  } else if (!belepve && !kozos) {
    // Kodbank: belepes kell
    kattintas = () => regisztracioBevaltashoz(partner.slug, kinalat)
    tiltva = false
  }

  return (
    <div className="bev-blokk">
      {belepve
        ? listaKodok.map((c) => (
            <div key={c.id} className="bev-kod-sor">
              <p className="bev-kod-cimke">
                {c.tipus === 'welcome' ? `Üdvözlő ajándék: ${c.szoveg}` : c.szoveg}
                <span> · {DATUM.format(new Date(Date.parse(c.lejarat) - 1000)).replace(/\.$/, '')}-ig</span>
              </p>
              <CouponCode code={c.kod!} />
              <p className="bev-egy-kod">1 kód / foglalás</p>
            </div>
          ))
        : null}

      {felfedve ? (
        // A gomb helyen: a kod nagyban, masolas, foglalas
        <div className="bev-kod-felfedve">
          <p className="bev-kod-cimke">{szoveg}</p>
          <CouponCode code={felfedve} nagy />
          {partner.bookingUrl ? (
            // A kovetkezo lepes: nagy, teljes szelessegu gomb (mint a Kódot kérek), nyillal: kulso oldal
            <a className="tn-kapszula bev-gomb bev-foglalas-fo" href={partner.bookingUrl} target="_blank" rel="noopener noreferrer">
              <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
                Foglalás {partner.name.match(/^[aáeéiíoóöőuúüű]/i) ? 'az' : 'a'} {partner.name} oldalán
              </span>
              <svg className="bev-kulso-ikon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="sr-only"> (új lapon nyílik)</span>
            </a>
          ) : null}
          <p className="bev-hatarido">Foglaláskor írd be a kódot. 1 kód / foglalás.</p>
        </div>
      ) : alap || !kinalat ? (
        // Alap ajanlat nelkul csak a meglevo (pl. welcome) kodok latszanak
        <button type="button" className="tn-kapszula bev-gomb" onClick={kattintas} disabled={tiltva || dolgozik}>
          <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
            {dolgozik && !kerdes ? 'Pillanat...' : felirat}
          </span>
        </button>
      ) : null}

      {alap && kinalat && keretSzoveg(alap, kinalat) ? (
        <p className={`bev-keret${elfogyott ? ' bev-keret-elfogyott' : ''}`}>{keretSzoveg(alap, kinalat)}</p>
      ) : null}
      {alap && akcioSzoveg(alap) ? <p className="bev-akcio">{akcioSzoveg(alap)}</p> : null}
      {!betolt && !belepve ? <RegisztracioSor kinalat={kinalat} /> : null}
      {belepve && napiLimit && !kozos ? <p className="bev-hatarido">Ma már kértél kódot. Holnap kérhetsz újat.</p> : null}

      {/* A foglalasi gomb (Időpontfoglalás) a kartya reszleteiben is ott van, belepve es nelkule is */}

      {hiba && !kerdes ? <p className="mozi-hiba">{hiba}</p> : null}

      {jelzes
        ? createPortal(
            <div className="kod-jelzes" role="status">
              {jelzes}
            </div>,
            document.body,
          )
        : null}

      {kerdes
        ? createPortal(
            <div
              className="fiok-retes"
              role="dialog"
              aria-modal="true"
              aria-label="Kód kérése"
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) setKerdes(false)
              }}
            >
              <div className="fiok-lap mozi-oldal-panel">
                <div className="tn-panel-belso mozi-panel fiok-lap-belso">
                  <p className="bev-megerosites-cim">1 kód / foglalás</p>
                  <p className="mozi-jelzes">
                    {`${partner.name}: ${szoveg}. Akkor kérd, ha foglalni akarsz: amint megkapod, felhasználtnak számít. A kódot foglaláskor írd be.`}
                  </p>
                  {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
                  <button type="button" className="tn-kapszula mozi-gomb" onClick={() => void kerd()} disabled={dolgozik}>
                    <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{dolgozik ? 'Pillanat...' : 'Kérem a kódot'}</span>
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
    </div>
  )
}
