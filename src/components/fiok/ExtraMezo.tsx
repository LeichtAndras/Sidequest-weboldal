import { useEffect, useRef, useState } from 'react'
import type { Partner } from '../../types'
import type { BevaltasExtra } from '../../fiok/fiok'
import { AR_MAX, LETSZAM_ALAP, LETSZAM_MAX, LETSZAM_MIN, ezresek } from '../../fiok/extraMezo'

/**
 * A "pultnál vagyok" megerosites plusz mezoje (partners.json extraField),
 * a gomb folott. Nem kulon kepernyo: Beváltom -> megerosites (+ mezo) -> kod.
 *
 *   letszam: nagy -/+ lepteto, 1-30, alapbol 2, igy egy koppintassal tovabb
 *   ar:      vegosszeg Ft-ban, numerikus billentyuzet azonnal, ezres tagolas;
 *            amig ures, a gomb nem aktiv
 *
 * Visszaadja a mezot, az aktualis erteket (null, ha nincs mezo vagy meg
 * nincs kitoltve) es hogy mehet-e tovabb.
 */
export function useExtraMezo(partner: Partner | undefined, nyitva: boolean) {
  const tipus = partner?.extraField ?? null
  const [letszam, setLetszam] = useState(LETSZAM_ALAP)
  const [ar, setAr] = useState('')

  // Minden uj megerositesnel az alapertek
  useEffect(() => {
    if (!nyitva) return
    setLetszam(LETSZAM_ALAP)
    setAr('')
  }, [nyitva])

  const arSzam = ar ? Number(ar) : 0
  const extra: BevaltasExtra | null =
    tipus === 'letszam' ? { tipus, ertek: letszam } : tipus === 'ar' && arSzam > 0 ? { tipus, ertek: arSzam } : null
  const mehet = tipus !== 'ar' || arSzam > 0

  const mezo =
    tipus === 'letszam' ? (
      <Lepteto ertek={letszam} onValtozas={setLetszam} />
    ) : tipus === 'ar' ? (
      <ArMezo ertek={ar} onValtozas={setAr} />
    ) : null

  return { mezo, extra, mehet }
}

function Lepteto({ ertek, onValtozas }: { ertek: number; onValtozas: (n: number) => void }) {
  return (
    <div className="ex-mezo">
      <p className="ex-cim" id="ex-letszam-cim">
        Hányan vagytok?
      </p>
      <div className="ex-lepteto" role="group" aria-labelledby="ex-letszam-cim">
        <button
          type="button"
          className="ex-lepes"
          onClick={() => onValtozas(Math.max(LETSZAM_MIN, ertek - 1))}
          disabled={ertek <= LETSZAM_MIN}
          aria-label="Eggyel kevesebb"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        </button>
        <output className="ex-ertek" aria-live="polite">
          {ertek} <span>fő</span>
        </output>
        <button
          type="button"
          className="ex-lepes"
          onClick={() => onValtozas(Math.min(LETSZAM_MAX, ertek + 1))}
          disabled={ertek >= LETSZAM_MAX}
          aria-label="Eggyel több"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M12 5v14" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  )
}

function ArMezo({ ertek, onValtozas }: { ertek: string; onValtozas: (s: string) => void }) {
  const mezo = useRef<HTMLInputElement>(null)
  // A billentyuzet rogton nyiljon (iOS-en csak a koppintashoz kozeli fokusz nyitja)
  useEffect(() => {
    mezo.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div className="ex-mezo">
      <label className="ex-cim" htmlFor="ex-ar">
        A kasszánál kapott végösszeg, kedvezmény előtt (Ft)
      </label>
      <div className="ex-ar-sor">
        <input
          ref={mezo}
          id="ex-ar"
          className="ex-ar"
          type="text"
          inputMode="numeric"
          pattern="[0-9 ]*"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="0"
          value={ertek ? ezresek(Number(ertek)) : ''}
          onChange={(e) => {
            const szamjegyek = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7)
            onValtozas(szamjegyek && Number(szamjegyek) <= AR_MAX ? szamjegyek : szamjegyek.slice(0, 6))
          }}
        />
        <span className="ex-ar-egyseg" aria-hidden="true">
          Ft
        </span>
      </div>
    </div>
  )
}
