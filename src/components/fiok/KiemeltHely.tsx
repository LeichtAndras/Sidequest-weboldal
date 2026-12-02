import { useEffect, useMemo, useRef, useState } from 'react'
import { korlatMondat, vanKorlat } from '../../fiok/napkorlat'
import partnersData from '../../data/partners.json'
import type { Partner } from '../../types'
import Felirat from '../Felirat'
import { felulirasok } from '../../ajanlat/beallitas'
import { ajanlatRa, budapestiNap, kovetkezoEjfel } from '../../ajanlat/valasztas'
import { KATTINTAS, MEGJELENT, kovet } from '../../ajanlat/esemeny'
import { bevaltasKerese, useFiok } from '../../fiok/fiok'
import { regisztracioBevaltashoz } from '../../fiok/bevaltasKeres'
import { kiemelesFrissitese, useKiemeles, type MaiExtra } from '../../fiok/kiemeles'
import { alapAjanlat, dropAllapot, useKinalat, useSzerverIdo, type Ajanlat } from '../../fiok/kinalat'
import { tesztKepNelkul, tesztKiemeles, tesztKinalat } from '../../fiok/teszt'
import { dropMatricaRejtve, szazalek } from './AjandekKartya'
import MaiDrop from './MaiDrop'
import FizetettCimke from '../FizetettCimke'
import { fomoElemek, useFomo } from '../../fiok/fomo'
import { honapNap, napPecset } from '../../fiok/datum'

const partnerek = partnersData as Partner[]
const partnerSlug = new Map(partnerek.map((p) => [p.slug, p]))

const ORA = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' })


/** Pecset a drophoz: egy napon "nov. 20. · 18:00-20:00", tobb napon "dec. 20-ig". */
function dropPecset(a: Ajanlat): string {
  const k = Date.parse(a.drop_kezdes!)
  const v = Date.parse(a.drop_vege!)
  if (budapestiNap(k) === budapestiNap(v)) return `${honapNap(k)} · ${ORA.format(k)}-${ORA.format(v)}`
  // Tobb nap: a vege, roviden, gondolatjel nelkul: "dec. 20-ig" (a matrica keskeny)
  return `${honapNap(v).replace(/\.$/, '')}-ig`
}

/**
 * A visszaszamlalo matrica szovege szavakkal: "1 nap 4 óra", "4 óra 55
 * perc", "12 perc", az utolso percben "40 mp". (A rovid "4ó 55p" a nagy
 * betus matricán furcsan olvasodott.)
 */
function hatra(ms: number): string {
  const mp = Math.max(0, Math.floor(ms / 1000))
  const n = Math.floor(mp / 86400)
  const o = Math.floor((mp % 86400) / 3600)
  const p = Math.floor((mp % 3600) / 60)
  if (n > 0) return `${n} nap ${o} óra`
  if (o > 0) return `${o} óra ${p} perc`
  if (p > 0) return `${p} perc`
  return `${mp % 60} mp`
}

/** A leiras elso mondata, egy sorba. */
function egySor(szoveg?: string) {
  if (!szoveg) return ''
  const elso = szoveg.split('\n')[0].trim()
  const mondat = elso.match(/^[^.!?]+[.!?]/)
  return (mondat ? mondat[0] : elso).trim()
}

/** A .ics naptarbejegyzes a drop indulasarol, 15 perces emlekeztetovel. */
function naptarba(a: Ajanlat) {
  const ics = (ido: number) => new Date(ido).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const k = Date.parse(a.drop_kezdes!)
  const sorok = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SideQuest//Drop//HU',
    'BEGIN:VEVENT',
    `UID:drop-${a.id}@sidequestbp.hu`,
    `DTSTAMP:${ics(Date.now())}`,
    `DTSTART:${ics(k)}`,
    `DTEND:${ics(Date.parse(a.drop_vege!))}`,
    `SUMMARY:SideQuest drop: ${a.partner}`,
    `DESCRIPTION:${a.szoveg}. Korlátozott darabszám: https://sidequestbp.hu/drop/`,
    'URL:https://sidequestbp.hu/drop/',
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    'DESCRIPTION:15 perc múlva indul a SideQuest drop',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const url = URL.createObjectURL(new Blob([sorok.join('\r\n')], { type: 'text/calendar' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'sidequest-drop.ics'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

type Tartalom =
  | { fajta: 'drop'; drop: Ajanlat; allapot: 'kozelgo' | 'elo'; kiemelt: boolean }
  | { fajta: 'quest'; partner: Partner; extra: MaiExtra | null }

/**
 * Kiemelt hely a fooldalon, a Mai Quest helyen (csak az uj rendszerben).
 * Elsobbseg: kiemelt drop (a kezdes elott teaserkent is), elo drop, vegul
 * a Mai Quest. A Mai Quest forgatasa csak azokat valasztja, akiknel van
 * napi extra; ha senkinel nincs, a regi forgatas marad.
 *
 * Kinezet: kitűzött polaroid a hero kollazs stilusaban (dontve, celluxszal),
 * pecset a datummal, visszaszamlalo matrica, kedvezmeny matrica.
 */
export default function KiemeltHely() {
  const kinalat = tesztKinalat(useKinalat())
  const kiemeles = tesztKiemeles(useKiemeles())
  const fiok = useFiok()
  const most = useSzerverIdo(kinalat?.eltolas ?? 0)
  const nap = budapestiNap(most)
  const doboz = useRef<HTMLElement>(null)
  const [kepHiba, setKepHiba] = useState(false)
  const [logoHiba, setLogoHiba] = useState(false)

  const tartalom: Tartalom | null = useMemo(() => {
    if (!kinalat || !kiemeles) return null
    const dropok = kinalat.ajanlatok.filter((a) => a.tipus === 'drop')
    const kiemeltId = new Set(kiemeles.dropok.map((d) => d.id))
    // a) kiemelt drop: kozelgo (teaser) vagy elo
    for (const d of dropok.filter((a) => kiemeltId.has(a.id))) {
      const all = dropAllapot(d, most)
      if (all !== 'lezart') return { fajta: 'drop', drop: d, allapot: all, kiemelt: true }
    }
    // b) elo drop
    const elo = dropok.find((a) => dropAllapot(a, most) === 'elo')
    if (elo) return { fajta: 'drop', drop: elo, allapot: 'elo', kiemelt: false }
    // c) Mai Quest: ha a szerver mondja meg a mait (extraval), az; a szerver
    //    is ezt valtja be. Kulonben a regi forgatas, extra nelkul.
    const mq = kiemeles.mai_quest
    const szerveri = mq ? partnerSlug.get(mq.slug) : undefined
    if (mq && szerveri) return { fajta: 'quest', partner: szerveri, extra: mq }
    const mai = ajanlatRa(partnerek, nap, felulirasok)
    return mai ? { fajta: 'quest', partner: mai, extra: null } : null
    // A "most" percenkent eleg, de az allapotvaltasnal (indulas, vege) pontos kell
  }, [kinalat, kiemeles, nap, Math.floor(most / 1000)]) // eslint-disable-line react-hooks/exhaustive-deps

  // Uj budapesti nap: a szerver uj Mai Questet valaszt, ujratoltjuk
  const elsoNap = useRef(nap)
  useEffect(() => {
    if (nap !== elsoNap.current) {
      elsoNap.current = nap
      kiemelesFrissitese()
    }
  }, [nap])

  // Megjelenes esemeny a Mai Questnel, ugyanugy, mint a regi kartyanal
  const questSlug = tartalom?.fajta === 'quest' ? tartalom.partner.slug : null
  const szoltRol = useRef<string | null>(null)
  useEffect(() => {
    const elem = doboz.current
    if (!elem || !questSlug) return
    const figyelo = new IntersectionObserver(
      ([b]) => {
        if (!b.isIntersecting || szoltRol.current === questSlug) return
        szoltRol.current = questSlug
        kovet(MEGJELENT, { slug: questSlug })
      },
      { threshold: 0.4 },
    )
    figyelo.observe(elem)
    return () => figyelo.disconnect()
  }, [questSlug])

  // FOMO (elonezetben): a most futo dropok es akciok egy valtakozo Mai Drop kartyan
  const fomo = useFomo()
  const fomoLista = useMemo(
    () => (fomo && kinalat ? fomoElemek(kinalat.ajanlatok, most) : []),
    [fomo, kinalat, Math.floor(most / 1000)], // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (fomo && kinalat && fomoLista.length > 0) return <MaiDrop elemek={fomoLista} kinalat={kinalat} most={most} />

  if (!tartalom) {
    return (
      <section className="ma-szekcio" aria-hidden="true">
        <div className="kh-polaroid kh-vaz" />
      </section>
    )
  }

  // ---- A tartalom szerinti reszek ----
  let cimke: string
  let slug: string
  let nev: string
  let leiras: string
  let pecset: string
  let ido: string
  let darab: string | null = null
  let korlat: string | null = null
  let fo: { szam: string; alatta: string | null; athuzott: string | null; harsany: boolean }
  let gomb: { szoveg: string; katt?: () => void; href?: string }

  if (tartalom.fajta === 'drop') {
    const d = tartalom.drop
    const elo = tartalom.allapot === 'elo'
    cimke = elo ? 'Mai drop' : 'Hamarosan drop'
    slug = d.partner_slug
    nev = d.partner
    leiras = d.szoveg
    korlat = vanKorlat(d) ? korlatMondat(d) : null
    pecset = dropPecset(d)
    ido = elo ? `Vége · ${hatra(Date.parse(d.drop_vege!) - most)}` : `Indul · ${hatra(Date.parse(d.drop_kezdes!) - most)}`
    darab = `még ${d.szabad} db`
    const sz = szazalek(d)
    // Rejtett matricanal (partners.json hideDropBadge, pl. Padel King) nincs matrica
    fo = dropMatricaRejtve(d.partner_slug)
      ? { szam: '', alatta: null, athuzott: null, harsany: true }
      : { szam: sz !== null ? `−${sz}%` : (d.jelveny ?? 'Drop'), alatta: 'Drop', athuzott: null, harsany: true }
    gomb = elo ? { szoveg: 'Megszerzem', href: '/drop/' } : { szoveg: 'Emlékeztess', katt: () => naptarba(d) }
  } else {
    const p = tartalom.partner
    const e = tartalom.extra
    const alap = alapAjanlat(kinalat, p.slug)
    const sima = szazalek(alap) ?? szazalek({ jelveny: null, szoveg: p.discount })
    cimke = 'Mai Quest'
    slug = p.slug
    nev = p.name
    leiras = egySor(p.description)
    pecset = napPecset(most)
    ido = `Holnap új quest · ${hatra(kovetkezoEjfel(most) - most)}`
    if (e?.szazalek) {
      fo = {
        szam: `−${e.szazalek}%`,
        alatta: e.szoveg ? `${e.szoveg} · csak ma` : 'Csak ma',
        athuzott: sima !== null && sima !== e.szazalek ? `−${sima}%` : null,
        harsany: true,
      }
    } else if (e?.szoveg) {
      fo = { szam: sima !== null ? `−${sima}%` : p.discount, alatta: `${e.szoveg} · csak ma`, athuzott: null, harsany: true }
    } else {
      fo = { szam: sima !== null ? `−${sima}%` : p.discount, alatta: null, athuzott: null, harsany: false }
    }
    const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null
    gomb = {
      szoveg: 'Beváltom',
      katt: () => {
        kovet(KATTINTAS, { slug: p.slug })
        if (!belepve) {
          regisztracioBevaltashoz(p.slug, kinalat)
          return
        }
        // A hely kartyaja (es vele a beváltás ablak) a lista resze; ha a
        // kategoria szuro miatt nincs az oldalon, a hely sajat oldalara megyunk
        if (document.getElementById(`partner-${p.slug}`)) bevaltasKerese(p.slug, false)
        else window.location.assign(`/${p.slug}/?bevaltas=1`)
      },
    }
  }

  const partner = partnerSlug.get(slug)
  // Kep sorrend: valodi foto (heroImage) -> logo a falon -> a hely neve a falra fujva
  const nincsKep = tesztKepNelkul()
  const hero = !nincsKep && !kepHiba ? partner?.heroImage : undefined
  const kep = hero ? (hero.startsWith('/venues/') ? hero.replace(/(\.\w+)$/, '-640$1') : hero) : null
  const logo = !kep && !nincsKep && !logoHiba ? (partner?.logo ?? null) : null
  const falSzin = { '--fal-szin': partner?.brandColor ?? '#0B1B3A' } as React.CSSProperties

  return (
    <section className="ma-szekcio" aria-labelledby="kiemelt-cim">
      <h2 id="kiemelt-cim" className="ma-cim">
        <Felirat szoveg={cimke} />
      </h2>

      <article ref={doboz} className={`kh-polaroid${tartalom.fajta === 'drop' ? ' kh-polaroid-drop' : ''}`}>
        <span className="szalag kh-szalag" aria-hidden="true" />

        <div className="kh-foto">
          {kep ? (
            <img src={kep} alt={`${nev}, Budapest`} width={640} height={480} decoding="async" onError={() => setKepHiba(true)} />
          ) : (
            // Nincs foto: a graffiti fal egy darabja a hely szinere szinezve, rajta
            // a logo matricakent, vagy ha az sincs, a hely neve a falra fujva
            <span className="kh-fal" style={falSzin}>
              <span className="kh-fal-kep" aria-hidden="true" />
              <span className="kh-fal-szin" aria-hidden="true" />
              {logo ? (
                <span className="kh-logo-matrica">
                  <img src={logo} alt={`${nev} logó`} decoding="async" onError={() => setLogoHiba(true)} />
                </span>
              ) : (
                <SprayFelirat szoveg={nev} />
              )}
            </span>
          )}

          <span className="kh-pecset">{pecset}</span>

          {fo.szam ? (
          <span className={`kh-matrica${fo.harsany ? ' kh-matrica-harsany' : ''}`}>
            {fo.athuzott ? (
              <s className="kh-matrica-regi" aria-label={`helyett ${fo.athuzott}`}>
                {fo.athuzott}
              </s>
            ) : null}
            <span className="kh-matrica-szam">{fo.szam}</span>
            {fo.alatta ? <span className="kh-matrica-alatta">{fo.alatta}</span> : null}
          </span>
          ) : null}

          <span className="kh-ido" role="timer" aria-live="off">
            {ido}
            {darab ? <strong>{darab}</strong> : null}
          </span>
        </div>

        <div className="kh-alja">
          <h3 className="kh-nev">{nev}</h3>
          {/* Fizetett kampany (Mai Quest vagy drop a helyen): jelolve */}
          {partner?.fizetettKampany ? (
            <p className="fizetett-sor">
              <FizetettCimke />
            </p>
          ) : null}
          {leiras ? <p className="kh-leiras">{leiras}</p> : null}
          {korlat ? <p className="drop-korlat kh-korlat">{korlat}</p> : null}
          {gomb.href ? (
            <a className="tn-kapszula kh-gomb" href={gomb.href}>
              <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{gomb.szoveg}</span>
            </a>
          ) : (
            <button type="button" className="tn-kapszula kh-gomb" onClick={gomb.katt}>
              <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{gomb.szoveg}</span>
            </button>
          )}
        </div>
      </article>
    </section>
  )
}

/**
 * A hely neve a falra fujva, ha se foto, se logo nincs. A spray betu csak
 * ilyenkor toltodik be (Google Fonts, Rubik Spray Paint: magyar ekezetekkel).
 */
function SprayFelirat({ szoveg }: { szoveg: string }) {
  useEffect(() => {
    if (document.getElementById('spray-betu')) return
    const link = document.createElement('link')
    link.id = 'spray-betu'
    link.rel = 'stylesheet'
    link.href = 'https://fonts.googleapis.com/css2?family=Rubik+Spray+Paint&display=swap'
    document.head.appendChild(link)
  }, [])
  return (
    <span className="kh-spray" aria-hidden="true">
      {szoveg}
    </span>
  )
}
