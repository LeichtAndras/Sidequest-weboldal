import { useEffect, useRef, useState } from 'react'
import { hatarido, idoSzalag, keszletSzint, keszletSzoveg, maIgenyeltSzoveg, useKeszletFrissites } from '../../fiok/fomo'
import type { Ajanlat } from '../../fiok/kinalat'

/**
 * Kozos FOMO elemek, mindenhol ugyanazok (Mai Drop, lista kartya, partner
 * oldal, /drop/, /ajandek/, Fiókom). Csak valodi adatbol: a keszlet a szerver
 * szabad darabszama, az ido a valodi hatarido. Mozgas csak akkor, ha a
 * latogato nem kerte a csokkentett mozgast (lasd az index.css fomo- reszet).
 */

/**
 * Keszlet szalag: "MÁR CSAK 20 DB", 10 alatt piros es pulzal ("MÁR CSAK 7
 * DB!"), 3-tol "UTOLSÓ 3!". Ha a szam csokken, a szam lepereg, es a szalag
 * pirosan felvillan. 30 mp-enkent frissul, amig az oldalon van.
 */
export function KeszletSzalag({ n, egyseg = 'db', className }: { n: number; egyseg?: 'db' | 'maradt'; className?: string }) {
  useKeszletFrissites(n > 0)
  const elozo = useRef(n)
  const [villanas, setVillanas] = useState(0)
  useEffect(() => {
    if (n < elozo.current) setVillanas((v) => v + 1)
    elozo.current = n
  }, [n])
  const szint = keszletSzint(n)
  if (szint === 'elfogyott') return null
  const szoveg = keszletSzoveg(n, egyseg)
  // A szam kulon elem, hogy csokkeneskor (uj kulcs) leperegjen
  const [eleje, vege] = szoveg.split(String(n))
  return (
    <span
      className={`fomo-szalag fomo-keszlet fomo-${szint}${className ? ` ${className}` : ''}`}
      role="status"
      aria-live="polite"
    >
      {/* Piros villanas csokkeneskor: uj kulcs, igy az animacio ujraindul */}
      {villanas > 0 ? <span className="fomo-villanas" key={villanas} aria-hidden="true" /> : null}
      {eleje}
      <span className={`fomo-szam${villanas > 0 ? ' fomo-pereg' : ''}`} key={n}>
        {n}
      </span>
      {vege}
    </span>
  )
}

/**
 * Ido szalag a hataridoig: 72 ora felett "CSAK MÉG 9 NAPIG", alatta ora:perc:mp
 * pirosan, az utolso 24 oraban "MA LEJÁR!" pulzalva. Egy honapnal messzebbi
 * hataridonel semmi.
 */
export function IdoSzalagElem({ ig, most, className }: { ig: number | null; most: number; className?: string }) {
  const sz = idoSzalag(ig, most)
  if (!sz) return null
  return (
    <span
      className={`fomo-szalag fomo-ido${sz.ora ? ' fomo-ido-ora' : ''}${sz.surgos ? ' fomo-surgos' : ''}${className ? ` ${className}` : ''}`}
      role="timer"
      aria-live="off"
    >
      {sz.szoveg}
      {sz.ora ? <span className="fomo-ora">{sz.ora}</span> : null}
    </span>
  )
}

/** "LIMITÁLT" jelveny minden drop es ajandek kartyan. */
export function LimitaltJelveny({ className }: { className?: string }) {
  return <span className={`fomo-limitalt${className ? ` ${className}` : ''}`}>Limitált</span>
}

/** ELFOGYOTT / LEJÁRT pecset a kep folott (a kepet a szulo szurkiti: fomo-szurke). */
export function FomoPecset({ fajta }: { fajta: 'elfogyott' | 'lejart' }) {
  return (
    <span className="fomo-pecset" aria-hidden="true">
      {fajta === 'elfogyott' ? 'Elfogyott' : 'Lejárt'}
    </span>
  )
}

/** "Ma már 4-en igényelték" sor, csak 3-tol. */
export function MaIgenyelt({ ajanlat, className }: { ajanlat: Ajanlat; className?: string }) {
  const sz = maIgenyeltSzoveg(ajanlat)
  return sz ? <p className={`fomo-ma${className ? ` ${className}` : ''}`}>{sz}</p> : null
}

/**
 * A kozos szalagok egy ajanlathoz: keszlet (ha van keret) es ido (ha a
 * hatarido egy honapon belul van). Akcios alap kedvezmenynel (Balta 25%)
 * nincs keszlet, csak ido.
 */
export function FomoSzalagok({ ajanlat, most, className }: { ajanlat: Ajanlat; most: number; className?: string }) {
  const keszlet = ajanlat.tipus !== 'alap' && !ajanlat.korlatlan
  return (
    <span className={`fomo-szalagok${className ? ` ${className}` : ''}`}>
      {keszlet ? <KeszletSzalag n={ajanlat.szabad} /> : null}
      <IdoSzalagElem ig={hatarido(ajanlat)} most={most} />
    </span>
  )
}
