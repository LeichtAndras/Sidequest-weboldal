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
          src="/sidequest-logo-uj-540.webp"
          alt="SideQuest"
          width={540}
          height={530}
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
