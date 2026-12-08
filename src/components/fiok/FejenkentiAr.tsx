import { fejenkentiAlap, fejenkentiAr, fejenkentiRendesAr } from './AjandekKartya'

/**
 * A fejenkenti ar az igenylesi lepesen (drop kartya, partner oldal): athuzva a
 * partner rendes ara (perPersonRegular), aztan a kedvezmenyes "-tól" ar
 * (perPersonNote), alatta az alapja (perPersonAlap). Mind a partners.json-bol.
 * A szoveg betujevel, mert a display betuben nincs "ő".
 */
export default function FejenkentiAr({ slug, className }: { slug: string; className?: string }) {
  const ar = fejenkentiAr(slug)
  if (!ar) return null
  const regi = fejenkentiRendesAr(slug)
  const alap = fejenkentiAlap(slug)
  return (
    <div className={`fa${className ? ` ${className}` : ''}`}>
      <p className="fa-sor">
        {regi ? (
          <>
            <s className="fa-regi">
              <span className="sr-only">Rendes ár: </span>
              {regi}
            </s>
            <span className="fa-nyil" aria-hidden="true">
              →
            </span>
          </>
        ) : null}
        <strong className="fa-uj">{ar}</strong>
      </p>
      {alap ? <p className="fa-alap">{alap}</p> : null}
    </div>
  )
}
