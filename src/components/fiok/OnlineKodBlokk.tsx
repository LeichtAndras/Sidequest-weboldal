import { useEffect, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import type { Partner } from '../../types'
import CouponCode from '../CouponCode'
import { budapestiNap } from '../../ajanlat/valasztas'
import { FiokHiba, alapBevaltasa, alapBevaltasaAnonim, anonimKerese, bevaltasKerese, useFiok } from '../../fiok/fiok'
import { akcioSzoveg, alapAjanlat, keretSzoveg, useKinalat } from '../../fiok/kinalat'
import {
  ajandekMax,
  belepesNelkulMehet,
  kartyaMutatasa,
  regisztracioBevaltashoz,
  useBevaltasCimbol,
} from '../../fiok/bevaltasKeres'

const ANONIM_KOD = 'sq-anon-kod'

/** A belepes nelkul kert kozos kod (pl. SIDEQUEST10), hogy ujratolteskor is latszodjon. */
function anonimKodOlvasasa(slug: string): { kod: string; lejarat: string } | null {
  try {
    const k = (JSON.parse(localStorage.getItem(ANONIM_KOD) ?? '{}') as Record<string, { kod: string; lejarat: string }>)[slug]
    return k && Date.parse(k.lejarat) > Date.now() ? k : null
  } catch {
    return null
  }
}

function anonimKodMentese(slug: string, kod: string, napok: number) {
  try {
    const t = JSON.parse(localStorage.getItem(ANONIM_KOD) ?? '{}') as Record<string, { kod: string; lejarat: string }>
    t[slug] = { kod, lejarat: new Date(Date.now() + napok * 864e5).toISOString() }
    localStorage.setItem(ANONIM_KOD, JSON.stringify(t))
  } catch {
    // Tarolo nelkul csak most latszik
  }
}

const DATUM = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric' })

/**
 * Online partnereknel (Pixity, Rage Room) az alap kedvezmeny egy
 * szemelyes kod a kodbankbol, amit foglalaskor kell beirni. Keret nincs,
 * csak a kodbank fogyhat ki; a napi limit marad. A kod kiadasa a beváltás.
 * Hogy jar-e kod, azt a szerver donti el, ez a blokk csak kiirja.
 */
export default function OnlineKodBlokk({ partner }: { partner: Partner }) {
  const fiok = useFiok()
  const kinalat = useKinalat()
  const [kerdes, setKerdes] = useState(false)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  // Belepes nelkul (kozos kodnal): a megerosites es a kapott kod
  const [anonim, setAnonim] = useState(false)
  const [anonimKod, setAnonimKod] = useState<{ kod: string; lejarat: string } | null>(null)
  useEffect(() => {
    setAnonimKod(anonimKodOlvasasa(partner.slug))
  }, [partner.slug])

  const alap = alapAjanlat(kinalat, partner.slug)
  const sajat = (fiok.igenylesek ?? []).filter((c) => c.partner_slug === partner.slug && c.kod)
  const ervenyes = sajat.filter((c) => Date.parse(c.lejarat) > Date.now())
  const maiDarab = sajat.filter((c) => c.tipus === 'alap' && budapestiNap(Date.parse(c.igenyelve)) === budapestiNap()).length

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

  // Regisztracio vagy belepes utan: ha mar van itt ervenyes kodja (pl. most
  // kapta az ajandekkal), csak odagorgetunk; kulonben a kodkeres ablak nyilik
  const keres = fiok.bevaltasKeres === partner.slug
  useEffect(() => {
    if (!keres) return
    if (fiok.allapot === 'kint') {
      bevaltasKerese(null)
      if (kinalat && belepesNelkulMehet(partner.slug, kinalat)) {
        setAnonim(true)
        setKerdes(true)
      }
      return
    }
    if (betolt || !belepve) return
    bevaltasKerese(null)
    if (fiok.bevaltasGorget) kartyaMutatasa(partner.slug)
    if (ervenyes.length === 0 && alap && !elfogyott && !napiLimit) setKerdes(true)
  }, [keres, betolt, belepve, fiok.allapot]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Regisztráció nélkül folytatom" a regisztracios laprol
  const anonimKeres = fiok.anonimKeres === partner.slug
  useEffect(() => {
    if (!anonimKeres) return
    anonimKerese(null)
    if (anonimKodOlvasasa(partner.slug)) return
    setHiba(null)
    setAnonim(true)
    setKerdes(true)
  }, [anonimKeres]) // eslint-disable-line react-hooks/exhaustive-deps

  if (kinalat && !alap && ervenyes.length === 0) return null

  const kerd = async () => {
    if (!alap) return
    setDolgozik(true)
    setHiba(null)
    try {
      if (anonim) {
        const { kod } = await alapBevaltasaAnonim(alap.id)
        if (kod) {
          anonimKodMentese(partner.slug, kod, alap.ervenyes_nap)
          setAnonimKod(anonimKodOlvasasa(partner.slug))
        }
      } else await alapBevaltasa(alap.id)
      setKerdes(false)
      setAnonim(false)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült kódot kérni. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  let felirat = `Kódot kérek: ${szoveg}`
  let kattintas: () => void = () => {
    setHiba(null)
    setKerdes(true)
  }
  let tiltva = elfogyott || napiLimit
  if (betolt) {
    felirat = 'Betöltés...'
    tiltva = true
  } else if (!belepve) {
    felirat = `Kódot kérek: ${szoveg}`
    kattintas = () => regisztracioBevaltashoz(partner.slug, kinalat)
    tiltva = false
  }
  // Belepes nelkul mar megkapta a kozos kodot: nem kell ujra kernie
  const anonimLatszik = !betolt && !belepve && anonimKod !== null
  const max = ajandekMax(kinalat)
  const regisztracioSzoveg =
    !betolt && !belepve
      ? max !== null
        ? `Regisztrálj 30 mp alatt, és válassz egy ajándékot: akár ${max}%`
        : 'Regisztrálj 30 mp alatt, és már kérheted is.'
      : null

  return (
    <div className="bev-blokk">
      {belepve
        ? ervenyes.map((c) => (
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

      {anonimLatszik && anonimKod ? (
        <div className="bev-kod-sor">
          <p className="bev-kod-cimke">{szoveg}</p>
          <CouponCode code={anonimKod.kod} />
          <p className="bev-egy-kod">1 kód / foglalás</p>
        </div>
      ) : null}

      {/* Alap ajanlat nelkul csak a meglevo (pl. welcome) kodok latszanak */}
      {(alap || !kinalat) && !anonimLatszik ? (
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
      {regisztracioSzoveg && !anonimLatszik ? <p className="bev-hatarido">{regisztracioSzoveg}</p> : null}
      {belepve && napiLimit ? <p className="bev-hatarido">Ma már kértél kódot. Holnap kérhetsz újat.</p> : null}

      {(belepve || anonimLatszik) && partner.bookingUrl ? (
        <a className="tn-kapszula tn-kapszula-panel bev-foglalas" href={partner.bookingUrl} target="_blank" rel="noopener noreferrer">
          <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '4.4cqw' }}>
            Foglalás az oldalukon
          </span>
        </a>
      ) : null}

      {hiba && !kerdes ? <p className="mozi-hiba">{hiba}</p> : null}

      {kerdes
        ? createPortal(
            <div
              className="fiok-retes"
              role="dialog"
              aria-modal="true"
              aria-label="Kód kérése"
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) {
                  setKerdes(false)
                  setAnonim(false)
                }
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
                    <button
                      type="button"
                      className="fiok-szoveggomb"
                      onClick={() => {
                        setKerdes(false)
                        setAnonim(false)
                      }}
                      disabled={dolgozik}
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
