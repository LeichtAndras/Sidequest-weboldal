import { useEffect, useRef, useState } from 'react'
import partnersData from '../../data/partners.json'
import type { Partner } from '../../types'
import Felirat from '../Felirat'
import { regisztracioNyitasa, useFiok } from '../../fiok/fiok'
import { ajandekMax } from '../../fiok/bevaltasKeres'
import { hataridoNap, type Kinalat } from '../../fiok/kinalat'
import { napokRovid, type FomoElem } from '../../fiok/fomo'
import { dropMatricaRejtve, szazalek } from './AjandekKartya'
import FizetettCimke from '../FizetettCimke'
import { kartyahozGorget } from '../../fiok/kartyahoz'
import { FomoPecset, IdoSzalagElem, KeszletSzalag, LimitaltJelveny, MaIgenyelt } from './Fomo'

const partnerSlug = new Map((partnersData as Partner[]).map((p) => [p.slug, p]))

/** Csokkentett mozgast kert-e a latogato (akkor nincs automatikus valtas). */
function useKevesMozgas(): boolean {
  const [keves, setKeves] = useState(false)
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!m) return
    setKeves(m.matches)
    const f = () => setKeves(m.matches)
    m.addEventListener?.('change', f)
    return () => m.removeEventListener?.('change', f)
  }, [])
  return keves
}

/**
 * Mai Drop a fooldalon (FOMO, elonezetben): a most futo dropok es akciok
 * (Baltadobálás 25%, Padel King) egy kartyan, tobb eseten 5 mp-enkent
 * magatol valtva, pottyokkel es lapozassal; elol a hamarabb lejaro.
 * Erintesre vagy lapozasra a valtas 15 mp-re megall; csokkentett mozgasnal
 * nem valt magatol. Csak valodi adat: a keszlet a szerver szama, az ido a
 * valodi hatarido.
 */
export default function MaiDrop({ elemek, kinalat, most }: { elemek: FomoElem[]; kinalat: Kinalat; most: number }) {
  const [hol, setHol] = useState(0)
  const [szunetIg, setSzunetIg] = useState(0)
  const keves = useKevesMozgas()
  const erintes = useRef<number | null>(null)
  const db = elemek.length
  const i = hol % Math.max(1, db)

  // Automatikus valtas 5 mp-enkent (nem, ha egy van, ha szunet van, vagy keves mozgas)
  useEffect(() => {
    if (db < 2 || keves) return
    const ido = window.setInterval(() => {
      if (Date.now() < szunetIg) return
      setHol((h) => (h + 1) % db)
    }, 5000)
    return () => window.clearInterval(ido)
  }, [db, keves, szunetIg])

  const megall = () => setSzunetIg(Date.now() + 15000)
  const lapoz = (irany: number) => {
    megall()
    setHol((h) => (h + irany + db) % db)
  }

  return (
    <section className="ma-szekcio md-szekcio" aria-labelledby="kiemelt-cim" aria-roledescription="körhinta">
      <h2 id="kiemelt-cim" className="ma-cim">
        <Felirat szoveg="Mai drop" />
      </h2>

      <div
        className="md-ablak"
        onTouchStart={(e) => {
          megall()
          erintes.current = e.touches[0].clientX
        }}
        onTouchEnd={(e) => {
          const kezdet = erintes.current
          erintes.current = null
          if (kezdet === null || db < 2) return
          const dx = e.changedTouches[0].clientX - kezdet
          if (Math.abs(dx) > 40) lapoz(dx < 0 ? 1 : -1)
        }}
        onPointerDown={megall}
      >
        <MaiDropKartya key={elemek[i].ajanlat.id} elem={elemek[i]} kinalat={kinalat} most={most} />
      </div>

      {db > 1 ? (
        <div className="md-pottyok" role="tablist" aria-label="Dropok">
          {elemek.map((e, n) => (
            <button
              key={e.ajanlat.id}
              type="button"
              role="tab"
              className={`md-potty${n === i ? ' md-potty-aktiv' : ''}`}
              aria-selected={n === i}
              aria-label={`${e.ajanlat.partner} (${n + 1}/${db})`}
              onClick={() => {
                megall()
                setHol(n)
              }}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

function MaiDropKartya({ elem, kinalat, most }: { elem: FomoElem; kinalat: Kinalat; most: number }) {
  const fiok = useFiok()
  const [kepHiba, setKepHiba] = useState(false)
  const a = elem.ajanlat
  const p = partnerSlug.get(a.partner_slug)
  const hero = !kepHiba ? p?.heroImage : undefined
  const kep = hero ? (hero.startsWith('/venues/') ? hero.replace(/(\.\w+)$/, '-640$1') : hero) : null
  const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null

  const sz = szazalek(a)
  // Akcional (Balta 25%) athuzva a sima kedvezmeny (−10%)
  const sima = elem.fajta === 'akcio' ? szazalek({ jelveny: null, szoveg: p?.discount ?? '' }) : null
  const napok = napokRovid(a.napok)
  const pecset =
    elem.fajta === 'akcio'
      ? `${hataridoNap(`${a.akcio_ig}T12:00:00Z`).replace(/^(\p{L}+) /u, (_, h: string) => `${h.slice(0, 3)}. `)}-ig`
      : napok
        ? `Csak ${napok}`
        : `${hataridoNap(a.drop_vege!)}-ig`
  const leiras = elem.fajta === 'akcio' ? `Bármelyik nap, ${hataridoNap(`${a.akcio_ig}T12:00:00Z`)}-ig.` : a.szoveg

  let gomb: { szoveg: string; href?: string; katt?: () => void }
  if (elem.elfogyott) {
    // Nincs ertesito rendszer: kijelentkezve a regisztracio (hirlevel), belepve a Fiókom
    gomb = belepve
      ? { szoveg: 'Szólj, ha jön új drop', href: '/fiokom/' }
      : { szoveg: 'Szólj, ha jön új drop', katt: () => regisztracioNyitasa(ajandekMax(kinalat)) }
  } else {
    // A partner kartyajahoz a listaban (ott a szabalyok, a foglalas es az
    // Igénylem / Beváltom); ha nincs kartyaja, a /drop/ oldalra
    gomb = {
      szoveg: 'Megnézem',
      katt: () =>
        kartyahozGorget(a.partner_slug, elem.fajta === 'drop' ? `/drop/#drop-${a.id}` : `/drop/#partner-${a.partner_slug}`),
    }
  }

  return (
    <article className={`kh-polaroid kh-polaroid-drop md-kartya${elem.elfogyott ? ' fomo-szurke' : ''}`}>
      <span className="szalag kh-szalag" aria-hidden="true" />
      <div className="kh-foto" onClick={elem.elfogyott ? undefined : gomb.katt} role={elem.elfogyott ? undefined : 'presentation'}>
        {kep ? (
          <img src={kep} alt={p?.kepAlt ?? `${a.partner}, Budapest`} width={640} height={480} decoding="async" onError={() => setKepHiba(true)} />
        ) : (
          <span className="kh-fal" style={{ '--fal-szin': p?.brandColor ?? '#0B1B3A' } as React.CSSProperties} />
        )}
        <span className="kh-pecset">{pecset}</span>
        {elem.fajta === 'drop' && dropMatricaRejtve(a.partner_slug) ? null : (
        <span className="kh-matrica kh-matrica-harsany">
          {sima !== null && sima !== sz ? (
            <s className="kh-matrica-regi" aria-label={`helyett −${sima}%`}>
              −{sima}%
            </s>
          ) : null}
          <span className="kh-matrica-szam">{sz !== null ? `−${sz}%` : (a.jelveny ?? 'Drop')}</span>
          <span className="kh-matrica-alatta">{elem.fajta === 'akcio' ? 'Akció' : 'Drop'}</span>
        </span>
        )}
        {/* A szalag a regi "VÉGE · 49 NAP" helyett: keszlet, es ha egy honapon belul van, az ido */}
        <span className="md-szalagok">
          {elem.fajta === 'drop' && !elem.elfogyott ? <KeszletSzalag n={a.szabad} /> : null}
          {!elem.elfogyott ? <IdoSzalagElem ig={elem.ig} most={most} /> : null}
        </span>
        {elem.elfogyott ? <FomoPecset fajta="elfogyott" /> : null}
      </div>
      <div className="kh-alja">
        <div className="md-fej">
          <h3 className="kh-nev">{a.partner}</h3>
          <LimitaltJelveny />
        </div>
        {p?.fizetettKampany ? (
          <p className="fizetett-sor">
            <FizetettCimke />
          </p>
        ) : null}
        <p className="kh-leiras">{leiras}</p>
        <MaIgenyelt ajanlat={a} />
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
  )
}
