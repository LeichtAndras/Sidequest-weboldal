import { useEffect, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import partnersData from '../../data/partners.json'
import type { Partner } from '../../types'
import type { AktivBevaltas } from '../../fiok/fiok'
import { alapAjanlat, useKinalat } from '../../fiok/kinalat'
import { TagIcon } from '../Icons'
import { napPecset } from '../../fiok/datum'
import { ajandekMax } from '../../fiok/bevaltasKeres'

const partnerek = partnersData as Partner[]

const ORA_FORMA = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

const ket = (n: number) => String(n).padStart(2, '0')

/** "20%" -> "−20%", mint a kartya matricajan; mas jelveny (pl. "2=1") marad. */
function matricaSzoveg(jelveny: string): string {
  const szam = jelveny.trim().match(/^(\d+)\s?%$/)
  return szam ? `−${szam[1]}%` : jelveny
}

/**
 * A szerver szovegebol: "15% kedvezmény · Mai Quest · +1 ingyen ital".
 * A fo resz a kedvezmeny, utana a Mai Quest jelzes es a szoveges extra.
 */
function szovegReszek(szoveg: string) {
  const reszek = szoveg.split(' · ')
  const mq = reszek.indexOf('Mai Quest')
  return {
    fo: reszek[0],
    maiQuest: mq >= 0,
    extra: mq >= 0 ? reszek.slice(mq + 1).join(' · ') || null : null,
  }
}

/**
 * A nev a kepernyon: minden szo elso betuje nagy, a tobbi kicsi, magyar
 * betukkel is ("ANdris" -> "Andris", "kiss-NAGY éva" -> "Kiss-Nagy Éva").
 * Csak a megjelenites; a tarolt nev nem valtozik.
 */
export function nevFormazas(nev: string): string {
  return nev
    .trim()
    .split(/(\s+|-)/)
    .map((resz) =>
      /^(\s+|-)$/.test(resz) || resz === ''
        ? resz
        : resz.charAt(0).toLocaleUpperCase('hu-HU') + resz.slice(1).toLocaleLowerCase('hu-HU'),
    )
    .join('')
}

type Props = {
  bevaltas: AktivBevaltas
  onBezar: () => void
}

/**
 * A pultnal felmutatott kepernyo. A pultosnak 2 mp alatt latnia kell: mi a
 * kedvezmeny, hogy a kepernyo el (nem kepernyokep), es hogy meg ervenyes.
 *
 *   felul vekony fotos fejlec (a kartya cimkejevel es a hely nevevel)
 *   a krem reszen: a kedvezmeny nagyban (az ajanlat adataibol), alatta a
 *   hely feltetele (ha van), a nev, az elo ora "ELŐ" jelzessel, a
 *   visszaszamlalas, az azonosito, "1 kód / foglalás", "Mutasd meg a pultnál."
 *
 * Kepernyokep ellen: az ora masodpercre jar, mellette lukteto pont, es a krem
 * reszen lassan athalado fenycsik (csokkentett mozgasnal lassu fenyvaltas).
 * A pont csokkentett mozgasnal is jar: a mozgas itt a vedelem.
 *
 * Az orat a szerver idejehez igazitjuk. 5 perc utan "LEJÁRT": szurke, minden
 * megall, piros pecset, az azonosito athuzva.
 */
export default function BevaltasKepernyo({ bevaltas, onBezar }: Props) {
  const [most, setMost] = useState(() => Date.now() + bevaltas.eltolas)
  const kinalat = useKinalat()
  const [kepHiba, setKepHiba] = useState(false)

  useEffect(() => {
    const ido = window.setInterval(() => setMost(Date.now() + bevaltas.eltolas), 250)
    return () => window.clearInterval(ido)
  }, [bevaltas.eltolas])

  // Amig nyitva van, a kepernyo ne aludjon el a pénztár elott
  useEffect(() => {
    let zar: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    nav.wakeLock?.request('screen').then((z) => (zar = z)).catch(() => {})
    return () => {
      void zar?.release().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBezar()
    }
    window.addEventListener('keydown', billentyu)
    // iOS-on is biztos zar, lasd gorgetesZar.ts
    const feloldas = gorgetesZarolasa()
    return () => {
      window.removeEventListener('keydown', billentyu)
      feloldas()
    }
  }, [onBezar])

  const maradek = Math.max(0, bevaltas.lejarat - most)
  const lejart = maradek <= 0
  const mp = Math.ceil(maradek / 1000)

  const kodReszek = bevaltas.rovidKod.match(/^([A-Z]{2,3})-(\d{3,})$/)

  // A hely adatai a nevbol (a szerver a hely nevet kuldi)
  const partner = partnerek.find((p) => p.name === bevaltas.partner)
  const kep = partner?.venue && !kepHiba ? `/venues/${partner.venue}` : null
  const { fo, maiQuest, extra } = szovegReszek(bevaltas.szoveg)
  // A kedvezmeny az ajanlatbol (a szerver kuldi): "−25%"; jelveny nelkul a szoveg
  const kedvezmeny = bevaltas.jelveny ? matricaSzoveg(bevaltas.jelveny) : fo
  // Mai Questnel athuzva a sima kedvezmeny, mint a kiemelt helyen
  const sima = partner ? (alapAjanlat(kinalat, partner.slug)?.jelveny ?? partner.discount) : null
  const athuzott = maiQuest && sima && bevaltas.jelveny && sima !== bevaltas.jelveny ? matricaSzoveg(sima) : null
  // Egy rovid feltetel a hely adataibol; ha nincs, semmi
  const feltetel = partner?.conditions?.trim() || null
  const nev = bevaltas.keresztnev ? nevFormazas(bevaltas.keresztnev) : 'Vendég'

  return createPortal(
    <div className={`bk-kepernyo${lejart ? ' bk-lejart' : ''}`} role="dialog" aria-modal="true" aria-label="Kedvezmény beváltása">
      <button type="button" className="fiok-zaro bk-zaro" onClick={onBezar} aria-label="Bezárás">
        <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </button>

      <div className="hk-kartya bk-lap">
        {/* Vekony fejlec: a hely fotoja, cimkeje es neve (matrica nincs rajta) */}
        <div className="hk-lap bk-foto-resz">
          {kep ? <img className="hk-foto bk-foto" src={kep} alt="" decoding="async" onError={() => setKepHiba(true)} /> : null}
          <div className="hk-arnyek" />
          {partner ? <span className="hk-kategoria">{partner.category}</span> : null}
          <div className="hk-also">
            <h2 className="hk-nev bk-nev">{bevaltas.partner}</h2>
          </div>
        </div>

        <div className="bk-alja">
          {/* Lassan athalado fenycsik: kepernyokepen all, elo kepernyon mozog */}
          <span className="bk-fenycsik" aria-hidden="true" />

          <div className="bk-tartalom">
            {/* 1. A kedvezmeny, a legnagyobb elem */}
            <div className="bk-csoport">
              {athuzott ? <s className="bk-kedvezmeny-regi">{athuzott}</s> : null}
              <p className={`bk-kedvezmeny${bevaltas.jelveny ? '' : ' bk-kedvezmeny-szoveg'}`}>{kedvezmeny}</p>
              {maiQuest ? <p className="bk-mq-sor">{extra ? `Mai Quest · ${extra} · csak ma` : 'Mai Quest · csak ma'}</p> : null}
              {feltetel ? <p className="bk-feltetel">{feltetel}</p> : null}
            </div>

            {/* 2. Nev, elo ora, visszaszamlalas */}
            <div className="bk-csoport">
              <p className="kh-pecset bk-datum">{napPecset(lejart ? bevaltas.lejarat : most)}</p>
              <p className="bk-keresztnev">{nev}</p>
              <div className="bk-ora-sor">
                {/* Lejarat utan az ora megall a lejarat pillanatan */}
                <p className="bk-ora" role="timer" aria-live="off">
                  {ORA_FORMA.format(lejart ? bevaltas.lejarat : most)}
                </p>
                {!lejart ? (
                  <span className="bk-elo">
                    <span className="bk-elo-pont" aria-hidden="true" />
                    Élő
                  </span>
                ) : null}
              </div>
              <p className={`bk-ervenyes${lejart || mp <= 60 ? ' bk-ervenyes-vege' : ''}`}>
                {lejart ? 'Lejárt' : `Még ${Math.floor(mp / 60)}:${ket(mp % 60)} érvényes`}
              </p>
            </div>

            {/* 3. Azonosito */}
            <div className="bk-csoport">
              <p className="bk-kod-cimke">Azonosító</p>
              {/* "SB-047": az elotag rozsaszin, a szam sotetkek. A regi, 4 betus kod valtozatlanul. */}
              {kodReszek ? (
                <p className="bk-kod bk-kod-uj">
                  <span className="bk-kod-elotag">{kodReszek[1]}</span>-{kodReszek[2]}
                </p>
              ) : (
                <p className="bk-kod">{bevaltas.rovidKod}</p>
              )}
              <p className="bk-egy-kod">
                <TagIcon className="bk-egy-kod-ikon" />1 kód / foglalás
              </p>
            </div>
          </div>

          <p className="bk-tipp">Mutasd meg a pultnál.</p>
          {bevaltas.anonim ? (
            <p className="bk-anonim-sor">
              {ajandekMax(kinalat) !== null
                ? `Regisztrálj, és válassz egy ajándékot: akár ${ajandekMax(kinalat)}%`
                : 'Regisztrálj, és válassz egy ajándékot'}
            </p>
          ) : null}
        </div>

        {/* Lejart: nagy piros pecset a szurke kartyan (a szurkeseg nem eri) */}
        {lejart ? (
          <p className="bk-lejart-pecset" role="status">
            Lejárt
          </p>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}
