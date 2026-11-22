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

type Props = {
  bevaltas: AktivBevaltas
  onBezar: () => void
}

/**
 * A kasszanal felmutatott kepernyo, a hely kartyajabol epitve: felul a hely
 * fotoja (ugyanaz a sotetites, kategoria cimke, kedvezmeny matrica es nev,
 * mint a kartyan), alatta a krem reszen nagyban a nev, az elo ora, az
 * ervenyesseg, az azonosito es az "1 kód / foglalás" chip.
 *
 * Kepernyokep ellen: az ora masodpercre pontosan jar (ez a fo jel), es a
 * foto lassan, folyamatosan mozog. Egy kepen mindketto megall.
 *
 * Az orat a szerver idejehez igazitjuk, igy akkor is pontos, ha a telefon
 * oraja el van allitva. 5 perc utan "Lejárt" allapotba valt.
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
  // Mai Questnel athuzva a sima kedvezmeny, mint a kiemelt helyen
  const sima = partner ? (alapAjanlat(kinalat, partner.slug)?.jelveny ?? partner.discount) : null
  const athuzott = maiQuest && sima && bevaltas.jelveny && sima !== bevaltas.jelveny ? matricaSzoveg(sima) : null

  return createPortal(
    <div className={`bk-kepernyo${lejart ? ' bk-lejart' : ''}`} role="dialog" aria-modal="true" aria-label="Kedvezmény beváltása">
      <button type="button" className="fiok-zaro bk-zaro" onClick={onBezar} aria-label="Bezárás">
        <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </button>

      <div className="hk-kartya bk-lap">
        <div className="hk-lap bk-foto-resz">
          {kep ? <img className="hk-foto bk-foto" src={kep} alt="" decoding="async" onError={() => setKepHiba(true)} /> : null}
          <div className="hk-arnyek" />

          {partner ? <span className="hk-kategoria">{partner.category}</span> : null}

          {maiQuest ? (
            <span className="kh-matrica kh-matrica-harsany bk-mq-matrica">
              {athuzott ? <s className="kh-matrica-regi">{athuzott}</s> : null}
              <span className="kh-matrica-szam">{bevaltas.jelveny ? matricaSzoveg(bevaltas.jelveny) : fo}</span>
              <span className="kh-matrica-alatta">{extra ? `${extra} · csak ma` : 'Csak ma'}</span>
            </span>
          ) : bevaltas.jelveny ? (
            <span className="hk-matrica bk-matrica">{matricaSzoveg(bevaltas.jelveny)}</span>
          ) : null}

          <div className="hk-also">
            <h2 className="hk-nev bk-nev">{bevaltas.partner}</h2>
            {/* Jelveny nelkul (pl. drop "2 fő 1 áráért") a szoveg a nev alatt */}
            {!bevaltas.jelveny ? <p className="bk-ajanlat">{fo}</p> : null}
          </div>
        </div>

        <div className="bk-alja">
          {/* Harom csoport egyenletes kozzel: nev + ora, ervenyesseg, azonosito */}
          <div className="bk-tartalom">
            <div className="bk-csoport">
              {/* A mai datum, a kiemelt hely pecsetjenek stilusaban (a szerver ideje szerint) */}
              <p className="kh-pecset bk-datum">{napPecset(lejart ? bevaltas.lejarat : most)}</p>
              {/* Belepes nelkul nincs nev: "Vendég" all a helyen, hogy a kepernyo ugyanaz maradjon */}
              <p className="bk-keresztnev">{bevaltas.keresztnev || 'Vendég'}</p>
              {/* Lejarat utan az ora megall a lejarat pillanatan */}
              <p className="bk-ora" role="timer" aria-live="off">
                {ORA_FORMA.format(lejart ? bevaltas.lejarat : most)}
              </p>
            </div>

            <p className={`bk-ervenyes${lejart || mp <= 60 ? ' bk-ervenyes-vege' : ''}`}>
              {lejart ? 'Lejárt' : `Még ${Math.floor(mp / 60)}:${ket(mp % 60)} érvényes`}
            </p>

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
      </div>
    </div>,
    document.body,
  )
}
