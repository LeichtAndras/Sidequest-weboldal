import E from '../data/esemeny-outfitverseny.json'
import EsemenyBlokk from './EsemenyBlokk'

/**
 * A fooldal teteje, amig az esemeny atveszi (2026-12-12, useEsemenyAtvetel):
 * a nagy logo es a szlogen helyett kis logo (a rogzitett DROP es fiok sav
 * marad), alatta az esemeny teljes tartalma, utana a megszokott fooldal.
 * Dec. 19. 18:00 utan magatol a rendes fejlec jon vissza.
 *
 * Kapcsolo: src/data/esemeny-outfitverseny.json "fooldalBlokk" (alapbol ki,
 * akkor csak elonezetben, ?uj=1 / tesztelo).
 */
export function EsemenyFejlec() {
  return (
    <header className="hero ev-atvetel ev-atvetel-fej">
      <div className="mx-auto flex w-full max-w-[480px] justify-center px-5">
        <img
          className="ev-kis-logo"
          src="/sidequest-logo-uj-260.webp"
          alt="SideQuest"
          width={260}
          height={255}
          fetchPriority="high"
        />
      </div>
    </header>
  )
}

export default function FooldalEsemeny() {
  return (
    <div className="ev-atvetel ev-fooldal-keret">
      <EsemenyBlokk fooldal />
    </div>
  )
}

/**
 * Partner oldalon (pl. /sugar-bowling/) az esemeny tete helyett egy vekony,
 * kep nelkuli csik a rogzitett felso sav alatt (2026-12-11): a plakat itt nem
 * toltodik le. A kartyahoz gorgeteskor a csik magassagaval lejjebb allunk meg
 * (App.tsx), hogy ne takarja. A vege utan magatol eltunik (ev-atvetel: a <head>
 * szkriptje is elrejti, ha az elorenderelt oldal mar lejart).
 */
export function EsemenyCsik() {
  return (
    <a className="ev-csik ev-atvetel" href="/">
      {E.rovidNev} · {E.datumSzoveg.split(',')[0]} · {E.helyszin} →
    </a>
  )
}
