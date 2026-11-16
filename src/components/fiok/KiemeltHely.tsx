import { useEffect, useMemo, useRef, useState } from 'react'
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
import { kiemeltValtozat, tesztKepNelkul, tesztKiemeles, tesztKinalat } from '../../fiok/teszt'
import { szazalek } from './AjandekKartya'
import { honapNap, napPecset, napSzam } from '../../fiok/datum'

const partnerek = partnersData as Partner[]
const partnerSlug = new Map(partnerek.map((p) => [p.slug, p]))

const ORA = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' })


/** Pecset a drophoz: egy napon "nov. 20. · 18:00-20:00", tobb napon "nov. 20.-22.". */
function dropPecset(a: Ajanlat): string {
  const k = Date.parse(a.drop_kezdes!)
  const v = Date.parse(a.drop_vege!)
  if (budapestiNap(k) === budapestiNap(v)) return `${honapNap(k)} · ${ORA.format(k)}-${ORA.format(v)}`
  return `${honapNap(k)}-${napSzam(v)}`
}

/** "1n 4ó", "6ó 12p", "12p 30mp": a visszaszamlalo matrica szovege. */
function hatra(ms: number): string {
  const mp = Math.max(0, Math.floor(ms / 1000))
  const n = Math.floor(mp / 86400)
  const o = Math.floor((mp % 86400) / 3600)
  const p = Math.floor((mp % 3600) / 60)
  if (n > 0) return `${n}n ${o}ó`
  if (o > 0) return `${o}ó ${p}p`
  return `${p}p ${mp % 60}mp`
}

const ket = (n: number) => String(n).padStart(2, '0')

/** "05:11:42", egy napnal tobbnel "1 nap 04:12". Csak szamok, igy minden betuvel tisztan olvashato. */
function oraPerc(ms: number): string {
  const mp = Math.max(0, Math.floor(ms / 1000))
  const n = Math.floor(mp / 86400)
  const o = Math.floor((mp % 86400) / 3600)
  const p = Math.floor((mp % 3600) / 60)
  return n > 0 ? `${n} nap ${ket(o)}:${ket(p)}` : `${ket(o)}:${ket(p)}:${ket(mp % 60)}`
}

/**
 * A hely monogramja a tartalek hatterhez: tobb szonal a kezdobetuk
 * ("Rage Room Budapest" -> "RR"), egy szonal a nagybetuk ("TimeHeist" ->
 * "TH"), vagy az elso ket betu ("Yoáron" -> "YO").
 */
function monogram(nev: string): string {
  const szavak = nev.split(/\s+/).filter(Boolean)
  if (szavak.length > 1) return szavak.slice(0, 2).map((sz) => sz.charAt(0)).join('').toLocaleUpperCase('hu-HU')
  const nagy = szavak[0]?.match(/\p{Lu}/gu) ?? []
  return (nagy.length >= 2 ? nagy.slice(0, 2).join('') : (szavak[0] ?? '').slice(0, 2)).toLocaleUpperCase('hu-HU')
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
  // A kiemelt hely kepei sorban; ha egy nem tolt be, jon a kovetkezo
  const [kepIndex, setKepIndex] = useState(0)
  const valtozat = kiemeltValtozat()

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
  let idoCimke: string
  let idoErtek: string
  let extra: string | null = null
  let fo: { szam: string; alatta: string | null; athuzott: string | null; harsany: boolean }
  let gomb: { szoveg: string; katt?: () => void; href?: string }

  if (tartalom.fajta === 'drop') {
    const d = tartalom.drop
    const elo = tartalom.allapot === 'elo'
    cimke = elo ? 'Mai drop' : 'Hamarosan drop'
    slug = d.partner_slug
    nev = d.partner
    leiras = d.szoveg
    pecset = dropPecset(d)
    ido = elo ? `Vége · ${hatra(Date.parse(d.drop_vege!) - most)}` : `Indul · ${hatra(Date.parse(d.drop_kezdes!) - most)}`
    idoCimke = elo ? 'Vége' : 'Indul'
    idoErtek = oraPerc((elo ? Date.parse(d.drop_vege!) : Date.parse(d.drop_kezdes!)) - most)
    darab = `még ${d.szabad} db`
    const sz = szazalek(d)
    fo = { szam: sz !== null ? `−${sz}%` : (d.jelveny ?? 'Drop'), alatta: 'Drop', athuzott: null, harsany: true }
    gomb = elo ? { szoveg: 'Megszerzem', href: '/drop/' } : { szoveg: 'Emlékeztess', katt: () => naptarba(d) }
  } else {
    const p = tartalom.partner
    const e = tartalom.extra
    const alap = alapAjanlat(kinalat, p.slug)
    const sima = szazalek(alap) ?? szazalek({ jelveny: null, szoveg: p.discount })
    cimke = 'Mai Quest'
    slug = p.slug
    nev = p.name
    leiras = valtozat ? (p.pitch ?? egySor(p.description)) : egySor(p.description)
    pecset = napPecset(most)
    ido = `Holnap új quest · ${hatra(kovetkezoEjfel(most) - most)}`
    idoCimke = 'Holnap új quest'
    idoErtek = oraPerc(kovetkezoEjfel(most) - most)
    extra = e?.szoveg ?? null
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
  const kep = partner?.venue && !kepHiba ? `/venues/${partner.venue.replace(/(\.\w+)$/, '-640$1')}` : null

  if (valtozat) {
    // Kepek sorban: heroImage, helyszinkep, a nyers foto; a vegen a mintas papir
    const kepek = tesztKepNelkul()
      ? []
      : [
          partner?.heroImage,
          partner?.venue ? `/venues/${partner.venue.replace(/(\.\w+)$/, '-640$1')}` : undefined,
          partner?.image,
        ].filter((x): x is string => Boolean(x))
    const forras = kepek[kepIndex] ?? null
    const kepElem = forras ? (
      <img src={forras} alt="" decoding="async" onError={() => setKepIndex((i) => i + 1)} />
    ) : (
      <span className="mq-papir" aria-hidden="true">
        <span>{monogram(nev)}</span>
      </span>
    )
    const gombElem = gomb.href ? (
      <a className="tn-kapszula mq-gomb" href={gomb.href}>
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{gomb.szoveg}</span>
        <Nyil />
      </a>
    ) : (
      <button type="button" className="tn-kapszula mq-gomb" onClick={gomb.katt}>
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{gomb.szoveg}</span>
        <Nyil />
      </button>
    )
    const szamElem = (
      <>
        {fo.athuzott ? <s className="mq-regi">{fo.athuzott}</s> : null}
        <span className="mq-szam">{fo.szam}</span>
      </>
    )

    if (valtozat === 'a') {
      return (
        <section className="ma-szekcio mq-szekcio" aria-labelledby="kiemelt-cim">
          <article ref={doboz} className="mqa">
            <div className="mqa-kep">
              {kepElem}
              <div className="mqa-arnyek" />
              <h2 id="kiemelt-cim" className="mqa-ful">
                {cimke}
              </h2>
              <span className="mqa-matrica">{szamElem}</span>
              <div className="mqa-also">
                <h3 className="mqa-nev">{nev}</h3>
                {leiras ? <p className="mqa-pitch">{leiras}</p> : null}
              </div>
            </div>
            <div className="mqa-alja">
              {extra ? (
                <p className="mqa-extra">
                  <Csillag />
                  <span>
                    {extra} <small>csak ma</small>
                  </span>
                </p>
              ) : null}
              {gombElem}
              <p className="mqa-ido" role="timer" aria-live="off">
                {idoCimke}: <strong>{idoErtek}</strong>
                {darab ? ` · ${darab}` : ''}
              </p>
            </div>
          </article>
        </section>
      )
    }

    return (
      <section className="ma-szekcio mq-szekcio" aria-labelledby="kiemelt-cim">
        <div className="mqb-fej">
          <h2 id="kiemelt-cim" className="mqb-cim">
            {cimke}
          </h2>
          <p className="mqb-ido" role="timer" aria-live="off">
            {idoCimke} <strong>{idoErtek}</strong>
          </p>
        </div>
        <article ref={doboz} className="mqb">
          <span className="szalag mqb-szalag" aria-hidden="true" />
          <div className="mqb-fo">
            <div className="mqb-kep">{kepElem}</div>
            <h3 className="mqb-nev">{nev}</h3>
          </div>
          {/* A pitch teljes szelessegben, hogy ket sorba elferjen */}
          {leiras ? <p className="mqb-pitch">{leiras}</p> : null}
          <div className="mqb-ajanlat">
            <span className="mqb-kedvezmeny">{szamElem}</span>
            {extra ? (
              <span className="mqb-extra">
                {extra}
                <small>csak ma</small>
              </span>
            ) : (
              <span className="mqb-extra mqb-extra-sima">{darab ?? 'kedvezmény'}</span>
            )}
          </div>
          {gombElem}
          {extra && darab ? <p className="mqb-darab">{darab}</p> : null}
        </article>
      </section>
    )
  }

  return (
    <section className="ma-szekcio" aria-labelledby="kiemelt-cim">
      <h2 id="kiemelt-cim" className="ma-cim">
        <Felirat szoveg={cimke} />
      </h2>

      <article ref={doboz} className={`kh-polaroid${tartalom.fajta === 'drop' ? ' kh-polaroid-drop' : ''}`}>
        <span className="szalag kh-szalag" aria-hidden="true" />

        <div className="kh-foto">
          {kep ? (
            <img src={kep} alt={`${nev}, Budapest`} decoding="async" onError={() => setKepHiba(true)} />
          ) : (
            <span className="kh-foto-ures" aria-hidden="true">
              {nev}
            </span>
          )}

          <span className="kh-pecset">{pecset}</span>

          <span className={`kh-matrica${fo.harsany ? ' kh-matrica-harsany' : ''}`}>
            {fo.athuzott ? (
              <s className="kh-matrica-regi" aria-label={`helyett ${fo.athuzott}`}>
                {fo.athuzott}
              </s>
            ) : null}
            <span className="kh-matrica-szam">{fo.szam}</span>
            {fo.alatta ? <span className="kh-matrica-alatta">{fo.alatta}</span> : null}
          </span>

          <span className="kh-ido" role="timer" aria-live="off">
            {ido}
            {darab ? <strong>{darab}</strong> : null}
          </span>
        </div>

        <div className="kh-alja">
          <h3 className="kh-nev">{nev}</h3>
          {leiras ? <p className="kh-leiras">{leiras}</p> : null}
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

/** A gomb nyila, mint a site tobbi fo gombjan. */
function Nyil() {
  return (
    <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true">
      <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Kis csillag az extra elott. */
function Csillag() {
  return (
    <svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true">
      <path
        d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"
        fill="currentColor"
        stroke="#0B1B3A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}
