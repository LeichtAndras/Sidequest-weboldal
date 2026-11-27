import { useEffect, useRef, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import type { Partner } from '../../types'
import CouponCode from '../CouponCode'
import { kattintasNaplo } from '../../fiok/kattintas'
import RegisztracioSor from './RegisztracioSor'
import { budapestiNap } from '../../ajanlat/valasztas'
import {
  FiokHiba,
  alapBevaltasa,
  alapBevaltasaAnonim,
  anonimKerese,
  bevaltasElerheto,
  bevaltasKerese,
  useFiok,
} from '../../fiok/fiok'
import { alapAjanlat, keretSzoveg, useKinalat } from '../../fiok/kinalat'
import { kartyaMutatasa, regisztracioBevaltashoz, useBevaltasCimbol } from '../../fiok/bevaltasKeres'

import MarkaLogo from './MarkaLogo'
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

/** "40% a foglalás teljes árából" -> "−40%" (ha nincs benne %, a szoveg maga). */
function ajandekJelveny(szoveg: string): string {
  const m = szoveg.match(/(\d+)\s?%/)
  return m ? `−${m[1]}%` : szoveg
}

/** "40% a foglalás teljes árából" -> "a foglalás teljes árából" (ami a % utan all). */
function ajandekReszlet(szoveg: string): string | null {
  const m = szoveg.match(/\d+\s?%\s*(.+)$/)
  const t = m?.[1]?.replace(/^kedvezmény\b\s*/i, '').trim()
  return t ? t : null
}

/** Belepve van-e (keresztnevvel), mint a blokk tobbi resze. */
const belepveFiok = (f: { allapot: string; keresztnev: string | null }) => f.allapot === 'bent' && f.keresztnev !== null

const DATUM = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric' })

/**
 * Online partnereknel az alap kedvezmeny kodja, amit foglalaskor kell beirni.
 *
 * Kozos kodnal (partners.json "code", pl. Pixity, Rage Room: SIDEQUEST10;
 * korlatlan): a kod elobb nem latszik, csak az "Aktiválom" utan. Az
 * aktivalas ugyanaz a beváltás, mint a tobbi partnernel (belepve es nelkule
 * is), igy partnerenkent, datummal bekerul a statisztikaba. Utana a kod
 * Masolassal latszik, es a "Foglalás" gomb kimasolja es uj lapon nyitja a
 * foglalasi oldalt. Kodkepernyo nincs (online fizetnek). Aki ma mar
 * aktivalt, annak a kod rogton latszik.
 *
 * Kodbanknal (egyedi kodok): a kod tenyleg fogy, ezert marad a megerosito
 * lap, es csak belepve kerheto.
 */
export default function OnlineKodBlokk({ partner }: { partner: Partner }) {
  const fiok = useFiok()
  const kinalat = useKinalat()
  const [kerdes, setKerdes] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  // Kozos kodnal a rovid "Kimásolva" jelzes, es az eppen aktivalt kod
  const [jelzes, setJelzes] = useState<string | null>(null)
  const jelzesIdo = useRef<number | undefined>(undefined)
  const [frissKod, setFrissKod] = useState<string | null>(null)
  // Belepes nelkul a ma mar aktivalt kod a tarolobol (csak a bongeszoben, hidratalas utan)
  const [anonimKod, setAnonimKod] = useState<string | null>(null)
  useEffect(() => () => window.clearTimeout(jelzesIdo.current), [])

  const alap = alapAjanlat(kinalat, partner.slug)
  // A kozos kod a partners.json-bol: szerver nelkul is azonnal latszik
  const kozosKod = partner.code ?? null
  const kozos = kozosKod !== null || alap?.kozos === true
  const sajat = (fiok.igenylesek ?? []).filter((c) => c.partner_slug === partner.slug && c.kod)
  // A visszaadott ("Mégsem kell") kod mar nem a useré, akkor sem, ha meg nem jart le
  const ervenyes = sajat.filter((c) => Date.parse(c.lejarat) > Date.now() && !c.visszaadva)
  // Aktiv udvozlo ajandek (pl. Pixity SIDEQUEST40): kiemelt blokk az alap kod folott
  const ajandek = belepveFiok(fiok) ? (ervenyes.find((c) => c.tipus === 'welcome') ?? null) : null
  const ajandekAjanlat = ajandek ? (kinalat?.ajanlatok.find((a) => a.id === ajandek.offer_id) ?? null) : null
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

  useEffect(() => {
    if (!belepve) setAnonimKod(maiAnonimKod(partner.slug))
  }, [belepve, partner.slug])

  // A ma mar aktivalt kozos kod: rogton latszik, ujra aktivalni nem kell
  const aktivKod = frissKod ?? (belepve ? (maiAlap.length > 0 ? (maiAlap.find((c) => c.kod)?.kod ?? kozosKod) : null) : anonimKod)

  /**
   * Kozos kod aktivalasa (Aktiválom): ugyanaz a beváltás, mint a tobbi
   * partnernel (alap_bevaltas, belepes nelkul alap_bevaltas_anonim), igy
   * minden aktivalas partnerenkent, datummal bekerul a statisztikaba es az
   * admin listaba. A kod csak ezutan latszik, es a vagolapra is kerul.
   * Kodkepernyo nincs: ezeknel a helyeknel online fizetnek.
   */
  const aktival = () => {
    if (!alap || dolgozik) return
    setHiba(null)
    setDolgozik(true)
    const kod: Promise<string> = (belepve ? alapBevaltasa(alap.id) : alapBevaltasaAnonim(alap.id)).then(({ kod: k }) => {
      // A beváltás rögzült; ha a szerver nem kuldott kodot, a kozos kod ervenyes
      const vegso = k ?? kozosKod
      if (!vegso) throw new FiokHiba('Nem sikerült aktiválni a kódot. Próbáld újra.')
      if (!belepve) anonimKodMentese(partner.slug, vegso)
      return vegso
    })
    // A masolast meg a koppintasban kell inditani (iOS)
    const masolva = vagolapra(kod)
    kod
      .then(async (k) => {
        setFrissKod(k)
        if (await masolva) jelez(`Aktiválva és kimásolva: ${k}`)
      })
      .catch((h) => setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült aktiválni a kódot. Próbáld újra.'))
      .finally(() => setDolgozik(false))
  }

  const jelez = (szoveg: string) => {
    setJelzes(szoveg)
    window.clearTimeout(jelzesIdo.current)
    jelzesIdo.current = window.setTimeout(() => setJelzes(null), 2200)
  }

  /**
   * A Foglalás gomb (uj lapon): aktiv ajandeknal az ajandek kodja, kulonben
   * a mar aktivalt kozos kod kerul a vagolapra; aktivalas elott csak a link.
   */
  const foglalas = () => {
    kattintasNaplo(partner.slug, 'foglalas')
    const kod = ajandek?.kod ?? aktivKod
    if (!kod) return
    void vagolapra(Promise.resolve(kod)).then((ok) => {
      if (ok) jelez(`Kimásolva: ${kod}`)
    })
  }

  /** A kozos kod Masolas gombja: kattintasnaplo (az aktivalas mar rogzitett). */
  const masolas = () => kattintasNaplo(partner.slug, 'masolas')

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

  // A kozos kod alap igenyleset a kod maga mutatja; a lista a tobbi kodot (pl. ajandek)
  const listaKodok = ervenyes.filter((c) => !(kozos && c.tipus === 'alap') && c.id !== ajandek?.id)
  if (kinalat && !alap && !kozosKod && listaKodok.length === 0) return null
  // Egyedi kodot csak ott kerhet, ahol a szerver engedi (kozos kodnal nincs mit tiltani)
  if (!kozosKod && !bevaltasElerheto(partner.ujBevaltas, fiok)) return null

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

  let felirat = 'Kódot kérek'
  let kattintas: () => void = () => {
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

  // A bemutato "Hogyan" listajanak ket lepese (a szamot a lista adja):
  // 1. a kod (kozos kodnal rogton, masolassal), 2. foglalaskor beirni
  // Aktivalas elott a foglalas csak masodlagos (a fo gomb az Aktiválom)
  const foglalasFo = !kozosKod || Boolean(aktivKod) || Boolean(ajandek?.kod)
  const foglalasGomb = partner.bookingUrl ? (
    <a
      className={foglalasFo ? 'tn-kapszula bev-gomb bev-foglalas-fo' : 'pb-masodlagos'}
      href={partner.bookingUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={kozosKod ? foglalas : undefined}
    >
      <span className={foglalasFo ? 'tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat' : undefined}>Foglalás</span>
      <svg className={foglalasFo ? 'bev-kulso-ikon' : 'pb-masodlagos-ikon'} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="sr-only">{kozosKod ? ` ${partner.name}, új lapon nyílik, a kódot kimásoljuk` : ` ${partner.name}, új lapon nyílik`}</span>
    </a>
  ) : null

  return (
    <>
      <li className="pb-lepes bev-blokk">
        <p className="pb-lepes-szoveg">{kozosKod ? (aktivKod ? 'Másold ki a kódot' : 'Aktiváld a kódot') : 'Kérd a kódot'}</p>

        {/* Aktiv udvozlo ajandek: kiemelve, a valodi lejarattal (legkesobb dec. 20.) */}
        {ajandek?.kod ? (
          <div className="bev-ajandek-blokk">
            <p className="bev-ajandek-cim">Üdvözlő ajándékod: {ajandekJelveny(ajandek.szoveg)}</p>
            <p className="bev-ajandek-sor">
              {[
                ajandekReszlet(ajandek.szoveg),
                `${DATUM.format(new Date(Date.parse(ajandek.lejarat) - 1000)).replace(/\.$/, '')}-ig érvényes`,
                ajandekAjanlat?.feltetel?.trim(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <CouponCode code={ajandek.kod} nagy onMasolas={() => kattintasNaplo(partner.slug, 'masolas')} />
          </div>
        ) : null}

        {belepve
          ? listaKodok.map((c) => (
              <div key={c.id} className="bev-kod-sor">
                <p className="bev-kod-cimke">
                  {c.tipus === 'welcome' ? `Üdvözlő ajándék: ${c.szoveg}` : c.szoveg}
                  <span> · {DATUM.format(new Date(Date.parse(c.lejarat) - 1000)).replace(/\.$/, '')}-ig</span>
                </p>
                <CouponCode code={c.kod!} />
              </div>
            ))
          : null}

        {kozosKod && aktivKod ? (
          // Aktivalt kozos kod: masolassal (ajandek mellett "Alap kedvezmény" felirattal)
          <>
            {ajandek?.kod ? <p className="bev-kod-cimke bev-alap-cimke">Alap kedvezmény: {alap?.jelveny ?? partner.discount}</p> : null}
            <CouponCode code={aktivKod} nagy={!ajandek?.kod} onMasolas={masolas} />
          </>
        ) : kozosKod ? (
          // Kozos kod aktivalas elott: a kod meg nem latszik
          <>
            {ajandek?.kod ? <p className="bev-kod-cimke bev-alap-cimke">Alap kedvezmény: {alap?.jelveny ?? partner.discount}</p> : null}
            <button type="button" className="tn-kapszula bev-gomb" onClick={aktival} disabled={betolt || dolgozik || !alap}>
              <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
                {betolt ? 'Betöltés...' : dolgozik ? 'Pillanat...' : 'Aktiválom'}
              </span>
            </button>
          </>
        ) : alap || !kinalat ? (
          // Kodbank: a kod a megerosites utan jon (csak belepve)
          <button type="button" className="tn-kapszula bev-gomb" onClick={kattintas} disabled={tiltva || dolgozik}>
            <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">
              {dolgozik && !kerdes ? 'Pillanat...' : felirat}
            </span>
          </button>
        ) : null}

        {alap && kinalat && !kozosKod && keretSzoveg(alap, kinalat) ? (
          <p className={`bev-keret${elfogyott ? ' bev-keret-elfogyott' : ''}`}>{keretSzoveg(alap, kinalat)}</p>
        ) : null}
        {belepve && napiLimit && !kozos ? <p className="bev-hatarido">Ma már kértél kódot. Holnap kérhetsz újat.</p> : null}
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
                <MarkaLogo />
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
      </li>

      <li className="pb-lepes">
        <p className="pb-lepes-szoveg">Foglaláskor írd be</p>
        {foglalasGomb}
        {!betolt && !belepve ? <RegisztracioSor kinalat={kinalat} /> : null}
      </li>
    </>
  )
}
