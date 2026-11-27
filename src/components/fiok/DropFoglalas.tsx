import type { FoglalasBeallitas } from '../../fiok/kinalat'
import { kattintasNaplo } from '../../fiok/kattintas'
import KulsoGomb from '../KulsoGomb'

/**
 * A drop foglalasi modja egy beallitasbol (az ajanlat adata az adatbazisban,
 * offers.foglalas), igy a telefonos foglalasrol a kodos (pl. Playtomic) valtas
 * adatvaltozas, nem uj build:
 *   telefon: "Foglalj telefonon: +36 ..." es Hívás gomb (tel:), alatta kicsiben
 *            mit mondjon; folotte kiemelt megjegyzes es figyelmeztetes
 *   kod:     a foglalasi oldal linkje (url, felirat)
 */

/** Kiemelt megjegyzes a lepesek folott (pl. "Ideiglenesen csak telefonon..."). */
export function FoglalasMegjegyzes({ f }: { f: FoglalasBeallitas | null | undefined }) {
  if (!f || (!f.megjegyzes && !f.figyelmeztetes)) return null
  return (
    <div className="df-megjegyzes">
      {f.megjegyzes ? <p className="df-megjegyzes-fo">{f.megjegyzes}</p> : null}
      {f.figyelmeztetes ? <p className="df-figyelmeztetes">{f.figyelmeztetes}</p> : null}
    </div>
  )
}

/** Az 1. lepes: telefonos vagy kodos foglalas. */
export function FoglalasLepes({ f, partner }: { f: FoglalasBeallitas; partner: string }) {
  if (f.mod === 'telefon' && f.telefon) {
    const tel = f.tel ?? f.telefon.replace(/[^\d+]/g, '')
    return (
      <li className="pb-lepes">
        <p className="pb-lepes-szoveg">Foglalj telefonon: {f.telefon}</p>
        <a className="pb-masodlagos" href={`tel:${tel}`} onClick={() => kattintasNaplo(partner, 'foglalas')}>
          <span>Hívás</span>
          <svg className="pb-masodlagos-ikon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
        {f.mondd ? <p className="pb-lepes-megj">{f.mondd}</p> : null}
      </li>
    )
  }
  if (f.mod === 'kod' && f.url) {
    return (
      <li className="pb-lepes">
        <p className="pb-lepes-szoveg">{f.lepes ?? 'Foglalj időpontot'}</p>
        <KulsoGomb href={f.url} felirat={f.felirat ?? 'Időpontfoglalás'} partner={partner} />
      </li>
    )
  }
  return null
}
