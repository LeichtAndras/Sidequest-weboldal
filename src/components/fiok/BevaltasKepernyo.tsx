import { useEffect, useId, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import type { AktivBevaltas } from '../../fiok/fiok'

const ORA_FORMA = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

const ORA_PERC = new Intl.DateTimeFormat('hu-HU', {
  timeZone: 'Europe/Budapest',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const ket = (n: number) => String(n).padStart(2, '0')

/** A helyszini kepernyo ennyi ideig el; a lejaratbol visszaszamolva kapjuk a beváltás idejet. */
const KEPERNYO_IDO = 5 * 60 * 1000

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

/** Sotetkek -> rozsa az utolso percben (a szoveg szine, a kremen is olvashato). */
function szin(mpHatra: number): string | undefined {
  if (mpHatra > 60) return undefined
  const t = Math.min(1, Math.max(0, (60 - mpHatra) / 60))
  const ab = (a: number, b: number) => Math.round(a + (b - a) * t)
  return `rgb(${ab(11, 200)}, ${ab(27, 18)}, ${ab(58, 79)})`
}

type Props = {
  bevaltas: AktivBevaltas
  onBezar: () => void
}

/**
 * A kasszanal felmutatott kepernyo: SideQuest jegy. A logika valtozatlan
 * (ugyanaz az adat, ora, azonosito, ervenyesseg, a szerver %-a); csak a
 * kinezet es a mozgas uj.
 *
 * Egy kepernyokep ellen ket dolog ved: az ora masodpercre pontosan jar, es
 * a jegyen atfuto szalag ("SIDEQUEST · ÉLŐ") folyamatosan halad. Egy kepen
 * mindketto megall. Megnyitaskor egyszer rakerul a pecset ("ÉRVÉNYES" a
 * beváltás idejevel), es ott marad.
 *
 * Az orat a szerver idejehez igazitjuk, igy akkor is pontos, ha a telefon
 * oraja el van allitva. 5 perc utan "Lejárt" allapotba valt.
 */
export default function BevaltasKepernyo({ bevaltas, onBezar }: Props) {
  const azon = useId()
  const [most, setMost] = useState(() => Date.now() + bevaltas.eltolas)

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
  const { fo, maiQuest, extra } = szovegReszek(bevaltas.szoveg)
  const tipus = bevaltas.tipus === 'welcome' ? 'Üdvözlő ajándék' : bevaltas.tipus === 'drop' ? 'Drop' : maiQuest ? 'Mai Quest' : 'Kedvezmény'
  // A pecseten a beváltás ideje: a lejaratbol 5 percet visszaszamolva, igy
  // ujranyitaskor is ugyanaz
  const pecsetIdo = ORA_PERC.format(bevaltas.lejarat - KEPERNYO_IDO)
  // A szalag szovege elegszer, hogy a ket masolat egymas utan folyamatos legyen
  const szalag = Array.from({ length: 6 }, () => (lejart ? 'SIDEQUEST · LEJÁRT · ' : 'SIDEQUEST · ÉLŐ · ')).join('')

  return createPortal(
    <div
      className={`jegy-kepernyo${lejart ? ' jegy-lejart' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${azon}-partner`}
    >
      {/* Pecset tinta: egyenetlen, foltos szelek, elmosas nelkul */}
      <svg className="jegy-defs" aria-hidden="true" focusable="false">
        <filter id="jegy-tinta" x="-5%" y="-5%" width="110%" height="110%">
          {/* Ritka, apro kihagyasok: a betuk olvashatok maradnak, de nem egyenletes a tinta */}
          <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="7" result="zaj" />
          <feColorMatrix in="zaj" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -6 4.1" result="lyukak" />
          <feComposite in="SourceGraphic" in2="lyukak" operator="in" />
        </filter>
      </svg>

      <button type="button" className="fiok-zaro jegy-zaro" onClick={onBezar} aria-label="Bezárás">
        <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </button>

      <div className="jegy">
        <div className="jegy-fo">
          <p className="jegy-cimke">
            SideQuest <span aria-hidden="true">·</span> {tipus}
          </p>
          <h2 id={`${azon}-partner`} className="jegy-partner">
            {bevaltas.partner}
          </h2>

          {/* Egyetlen nagy szam: a szerver %-a (Mai Quest extraval egyutt). Jelveny nelkul a szoveg. */}
          {bevaltas.jelveny ? (
            <p className="jegy-szam">
              <span aria-hidden="true">{bevaltas.jelveny}</span>
              <span className="sr-only">{fo}</span>
            </p>
          ) : (
            <p className="jegy-szam jegy-szam-szoveg">{fo}</p>
          )}
          {maiQuest ? (
            <p className="jegy-extra">
              Csak ma{extra ? <> · {extra}</> : null}
            </p>
          ) : null}

          <div className="jegy-elo">
            <div>
              <p className="jegy-nev">{bevaltas.keresztnev}</p>
              <p className="jegy-ora" role="timer" aria-live="off">
                {ORA_FORMA.format(most)}
              </p>
            </div>
            <span className="jegy-pecset">
              {lejart ? 'Lejárt' : 'Érvényes'}
              <small>{pecsetIdo}</small>
            </span>
          </div>

          <p className="jegy-ervenyes" style={lejart ? undefined : { color: szin(mp) }}>
            {lejart ? 'Lejárt, fel van használva' : `Még ${Math.floor(mp / 60)}:${ket(mp % 60)} érvényes`}
          </p>
        </div>

        {/* Mozgo szalag: az elo kepernyo jele. A szam, nev, ora es azonosito koze esik. */}
        <div className="jegy-szalag" aria-hidden="true">
          <div className="jegy-szalag-sav">
            <span>{szalag}</span>
            <span>{szalag}</span>
          </div>
        </div>

        <div className="jegy-perforacio" aria-hidden="true" />

        <div className="jegy-csonk">
          <p className="jegy-kod-cimke">Azonosító</p>
          <p className="jegy-kod">{bevaltas.rovidKod}</p>
          <p className="jegy-egy-kod">1 kód / foglalás</p>
        </div>
      </div>

      <p className="jegy-tipp">
        {lejart ? 'Ez a beváltás lejárt.' : 'Mutasd meg a pultnál. A ketyegő óra és a mozgó szalag jelzi, hogy élő a képernyő.'}
      </p>
    </div>,
    document.body,
  )
}
