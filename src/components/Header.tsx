
type Fotó = {
  src: string
  /** Mit abrazol a kep. Kepolvasonak es kereso motornak is ez szol. */
  alt: string
  bal: string
  teto: string
  szeles: string
  dolt: number
  reteg: number
  szalagDolt: number
}

/** Kiragasztott fotok a falon. Szandekosan szabalytalan elrendezes. */
const fotok: Fotó[] = [
  { src: '/images/fal/szelfimuzeum.jpg', alt: 'Szelfimúzeum, színes fotóháttér Budapesten', bal: '1%', teto: '6px', szeles: '33%', dolt: -7, reteg: 1, szalagDolt: -12 },
  { src: '/images/fal/sugar-bowling.jpg', alt: 'Sugár Bowling, bowlingpálya Budapesten', bal: '30%', teto: '0px', szeles: '34%', dolt: 4, reteg: 2, szalagDolt: 8 },
  { src: '/images/fal/timeheist.jpg', alt: 'TimeHeist, szabadulószoba Budapesten', bal: '63%', teto: '14px', szeles: '32%', dolt: -5, reteg: 1, szalagDolt: 14 },
  { src: '/images/fal/baltadobalas.jpg', alt: 'Baltadobálás, élményhely Budapesten', bal: '4%', teto: '128px', szeles: '31%', dolt: 6, reteg: 2, szalagDolt: -8 },
  { src: '/images/fal/leonoria-uj.jpg', alt: 'Leonoria Kvízbox, kvízjáték Budapesten', bal: '36%', teto: '150px', szeles: '30%', dolt: -4, reteg: 1, szalagDolt: 10 },
  { src: '/images/fal/basebar.jpg', alt: 'Base Bar, bár Budapesten', bal: '66%', teto: '136px', szeles: '30%', dolt: 8, reteg: 2, szalagDolt: -14 },
]

export default function Header() {
  return (
    <header className="hero pt-5">
      <div className="hero-fatyol" />
      <div className="hero-doboz relative mx-auto w-full max-w-[480px] px-4">
        {/* Fotokollazs */}
        <div className="hero-kollazs relative">
          {fotok.map((foto) => (
            <div
              key={foto.src}
              className="absolute"
              style={{
                left: foto.bal,
                top: foto.teto,
                width: foto.szeles,
                zIndex: foto.reteg,
                transform: `rotate(${foto.dolt}deg)`,
              }}
            >
              <div className="relative bg-cream p-1.5 shadow-[0_6px_14px_rgba(5,32,46,0.35)]">
                <img
                  src={foto.src}
                  alt={foto.alt}
                  // Az uj (feher) hatteren a kollazs rejtett (display:none): lustan
                  // le sem toltodik. A regi hatteren (?bg=off) legfelul van, azonnal jon.
                  loading="lazy"
                  className="aspect-[3/4] w-full object-cover"
                />
                <span
                  className="szalag"
                  style={{
                    left: '50%',
                    top: '-10px',
                    transform: `translateX(-50%) rotate(${foto.szalagDolt}deg)`,
                  }}
                />
              </div>
            </div>
          ))}

          {/*
            A logo a kollazs kozepen. Fekete hattere van, azt a screen
            keverés tunteti el. A keveres vilagos alapon kimosna a kepet,
            ezert alatta egy lagy sotet glória all, azon ervenyesul a neon.
          */}
          <span className="hero-logo-halo" aria-hidden="true" />
          {/* A regi (neon) logo: CSS hatterkep, csak a regi hatteren (?bg=off) toltodik le.
              Az uj hatteren lathatatlan, de a helye kell (a fejlec sav ebbol tudja,
              mikor mutassa a kis logot). */}
          <span
            role="img"
            aria-label="SideQuest logó"
            className="hero-logo absolute top-1/2 left-1/2 z-10 h-[260px] w-[260px] -translate-x-1/2 -translate-y-1/2"
          />
          {/* Az uj, atlatszo hatteru logo (alapbol ez latszik, data-bg="feher"), keveres es
              sotet folt nelkul. CSS hatterkep, igy ?bg=off eseten (rejtve) le sem toltodik. */}
          <span
            aria-hidden="true"
            className="hero-logo-uj absolute top-1/2 left-1/2 z-10 w-[260px] -translate-x-1/2 -translate-y-1/2"
          />
        </div>

        <p className="hero-szlogen relative z-10 mt-7 text-center text-[1.05rem] leading-tight text-ink"
          style={{ fontFamily: 'var(--font-hero)' }}>
          Budapest legjobb helyei, olcsóbban.
        </p>
      </div>

    </header>
  )
}
