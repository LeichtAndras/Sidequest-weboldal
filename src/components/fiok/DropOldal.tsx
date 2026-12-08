import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Partner } from '../../types'
import { foglalos } from '../../partner'
import { hataridoNap } from '../../fiok/kinalat'
import { keszletSzoveg, napokRovid, type FomoElem } from '../../fiok/fomo'
import { dropSzazalek, fejenkentiAr, szazalek } from './AjandekKartya'
import FejenkentiAr from './FejenkentiAr'
import BevaltasBlokk from './BevaltasBlokk'
import DropTetel from './DropTetel'
import KedvezmenyMatrica from './KedvezmenyMatrica'
import KulsoGomb from '../KulsoGomb'
import { IdoSzalagElem, KeszletSzalag, MaIgenyelt } from './Fomo'
import { FoglalasLepes, FoglalasMegjegyzes } from './DropFoglalas'

/** "december 6" -> "December 6" */
const nagy = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`

/**
 * Leiras legfeljebb ket sorban, "Tovább" linkkel, ha hosszabb.
 */
function RovidLeiras({ szoveg }: { szoveg: string }) {
  const [nyitva, setNyitva] = useState(false)
  const [hosszu, setHosszu] = useState(false)
  const elem = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const e = elem.current
    if (e && !nyitva) setHosszu(e.scrollHeight > e.clientHeight + 1)
  }, [szoveg, nyitva])
  return (
    <div className="dp-leiras-doboz">
      <p ref={elem} className={`pb-tagline dp-leiras${nyitva ? ' dp-leiras-nyitva' : ''}`}>
        {szoveg}
      </p>
      {hosszu && !nyitva ? (
        <button type="button" className="dp-tovabb" onClick={() => setNyitva(true)}>
          Tovább
        </button>
      ) : null}
    </div>
  )
}

/**
 * Drop partner oldal (FOMO, elonezetben): Padel King, es a Baltadobálás,
 * amig fut a 25%. Sorrend: (a kartya kepe felette) leiras ket sorban ->
 * KIEMELT IGÉNYLÉS BLOKK (−25% LIMITÁLT · a keszlet vagy az ido nagyban ·
 * Igénylem / Beváltom · kis betuvel a napok es a hatarido) -> Így működik ->
 * Feltételek. Ha a blokk kigorget, alul ragados sav a keszlettel es a
 * gombbal; ha a blokk latszik, eltunik. A gomb ugyanaz, mint mashol (drop:
 * DropTetel, akcio: a hely sajat Beváltom blokkja), uj beváltási ut nincs.
 */
export default function DropOldal({ partner, elem, most }: { partner: Partner; elem: FomoElem; most: number }) {
  const a = elem.ajanlat
  const blokk = useRef<HTMLElement>(null)
  const [savKell, setSavKell] = useState(false)

  // A ragados sav: csak ha a blokk nem latszik, es mar elgorgettunk mellette
  useEffect(() => {
    const e = blokk.current
    if (!e) return
    // Csak a nyitott kartyanal (a zart panel is a lapon van, csak osszecsukva)
    const figyelo = new IntersectionObserver(([b]) =>
      setSavKell(!b.isIntersecting && b.boundingClientRect.top < 0 && Boolean(e.closest('.tn-panel-nyitva'))),
    )
    figyelo.observe(e)
    return () => figyelo.disconnect()
  }, [])

  const sz = dropSzazalek(a)
  const ar = elem.fajta === 'drop' ? fejenkentiAr(a.partner_slug) : null
  const sima = elem.fajta === 'akcio' ? szazalek({ jelveny: null, szoveg: partner.discount }) : null
  const napok = napokRovid(a.napok)
  const vege =
    elem.fajta === 'akcio'
      ? hataridoNap(`${a.akcio_ig}T12:00:00Z`)
      : hataridoNap(a.bevalthato_ig ?? a.drop_vege!)
  const kicsi = elem.fajta === 'akcio' ? `Bármelyik nap · ${vege}-ig` : `${napok ? `Csak ${napok} · ` : ''}${vege}-ig`
  // A drop sajat feltetelei az igenyles gomb elott vannak (DropTetel); itt csak
  // az akcio feltetelei es a hely altalanos feltetele
  const feltetelek = [
    ...(elem.fajta === 'drop' ? [] : (a.feltetel ?? '').split('\n').map((f) => f.trim())),
    partner.conditions?.trim() ?? '',
  ].filter(Boolean)

  // A ragados sav gombja a blokk sajat gombjat nyomja meg (ugyanaz a folyamat)
  const savGomb = () => {
    const e = blokk.current
    if (!e) return
    e.scrollIntoView({ block: 'center' })
    e.querySelector<HTMLButtonElement>('button.bev-gomb:not(:disabled):not(.drop-masolas-gomb)')?.click()
  }
  // Foglalas, aztan felfedes (felfedes_nap) vagy a regi: a kod az igenylestol ervenyes
  const igenylesLepes = a.felfedes_nap
    ? `Igényeld a kódot (fent): ${a.ervenyes_nap} napig a tiéd a hely. Felfedés után még ${a.felfedes_nap} napod van felhasználni.`
    : `Igényeld a kódot (fent), az igényléstől ${a.ervenyes_nap} napig érvényes.`
  const savSzoveg = elem.fajta === 'drop' ? keszletSzoveg(a.szabad) : `Csak még ${vege}-ig`
  const savGombSzoveg = elem.fajta === 'drop' ? 'Igénylem' : 'Beváltom'

  return (
    <>
      {partner.tagline?.trim() ? <RovidLeiras szoveg={partner.tagline.trim()} /> : null}

      <section ref={blokk} className="dp-blokk" aria-label={elem.fajta === 'drop' ? 'Limitált drop' : 'Limitált akció'}>
        <div className="dp-fej">
          {sz !== null ? <KedvezmenyMatrica>{`−${sz}%`}</KedvezmenyMatrica> : null}
          {ar ? <FejenkentiAr slug={a.partner_slug} className="dp-ar" /> : null}
          {sima !== null && sima !== sz ? <s className="dp-athuzott">−{sima}%</s> : null}
          <span className="pb-kedv-szoveg">{elem.fajta === 'drop' ? 'Limitált drop' : 'Limitált akció'}</span>
        </div>
        {elem.fajta === 'akcio' && sz !== null && sima !== null && sima !== sz ? (
          <p className="pb-kedv-sor dp-kedv-sor">{`${nagy(vege)}-ig ${sz}%, utána újra ${sima}%.`}</p>
        ) : null}
        <div className="dp-nagy">
          {elem.fajta === 'drop' ? <KeszletSzalag n={a.szabad} /> : <IdoSzalagElem ig={elem.ig} most={most} />}
        </div>
        {elem.fajta === 'drop' ? (
          <DropTetel ajanlat={a} most={most} beagyazott kompakt />
        ) : (
          <ol className="pb-lepesek drop-akcio-lepes dp-akcio">
            <BevaltasBlokk partner={partner} />
          </ol>
        )}
        <p className="dp-kicsi">{kicsi}</p>
        <MaIgenyelt ajanlat={a} />
      </section>

      <section className="pb-hogyan" aria-label="Így működik">
        <h3 className="pb-szekcio-cim">Így működik</h3>
        <FoglalasMegjegyzes f={a.foglalas} />
        {a.mod === 'online_kod' && a.foglalas?.mod === 'kod' ? (
          // Egyedi online kod (pl. Playtomic): igenyles, aztan foglalas a koddal
          <ol className="pb-lepesek">
            <li className="pb-lepes">
              <p className="pb-lepes-szoveg">{igenylesLepes}</p>
            </li>
            <FoglalasLepes f={a.foglalas} partner={partner.slug} />
          </ol>
        ) : (
        <ol className="pb-lepesek">
          {a.foglalas ? (
            // A foglalasi mod az ajanlat adatabol (telefon / kod)
            <FoglalasLepes f={a.foglalas} partner={partner.slug} />
          ) : elem.fajta === 'drop' ? (
            <li className="pb-lepes">
              <p className="pb-lepes-szoveg">{`Igényeld a kódot (fent), ${a.ervenyes_nap} napig érvényes.`}</p>
            </li>
          ) : null}
          {foglalos(partner) && partner.bookingUrl ? (
            <li className="pb-lepes">
              <p className="pb-lepes-szoveg">{partner.foglalasLepes?.trim() || 'Foglalj időpontot'}</p>
              {partner.bookingNote ? <p className="pb-lepes-megj">{partner.bookingNote}</p> : null}
              <KulsoGomb href={partner.bookingUrl} felirat={partner.bookingLabel ?? 'Időpontfoglalás'} partner={partner.slug} />
            </li>
          ) : null}
          <li className="pb-lepes">
            <p className="pb-lepes-szoveg">
              {partner.bevaltasLepes?.trim() || 'A helyszínen, fizetés előtt nyomd meg a Beváltom gombot, és mutasd meg a képernyőt.'}
            </p>
          </li>
        </ol>
        )}
      </section>

      {feltetelek.length > 0 ? (
        <section className="dp-feltetelek" aria-label="Feltételek">
          <h3 className="pb-szekcio-cim">Feltételek</h3>
          <ul className="pb-feltetel pb-feltetelek">
            {feltetelek.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {savKell
        ? createPortal(
            <div className="dp-sav" role="region" aria-label="Gyors igénylés">
              <span className="dp-sav-szoveg">{savSzoveg}</span>
              <button type="button" className="tn-kapszula dp-sav-gomb" onClick={savGomb}>
                <span className="tn-gomb-felirat tn-gomb-felirat-sotet">{savGombSzoveg}</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** A partner FOMO eleme a partner oldalhoz (drop vagy futo akcio), ha van. */
export function dropOldalElem(elemek: FomoElem[], partner: Partner): FomoElem | null {
  return elemek.find((e) => e.ajanlat.partner_slug === partner.slug && !e.elfogyott) ?? null
}
