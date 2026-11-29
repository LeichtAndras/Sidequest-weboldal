import type { CSSProperties, ReactNode } from 'react'
import Pecset, { type PecsetFajta } from './Pecset'
import KedvezmenyMatrica from './KedvezmenyMatrica'

/**
 * Letepheto jegy, vizszintesen: felul a hely neve es a kedvezmeny (a kozos
 * matrica stilusban), a sarokban pecset; alatta perforacio, ket oldalt
 * felkor bevagassal; lent a tusko (kod, egy sor feltetel / lejarat, muveletek).
 *
 *   vilagos:  a Kódjaim jegyei
 *   zsakmany: az udvozlo ajandek, sotet, a hely fotojaval a felso reszen
 */
export default function KodJegy({
  valtozat = 'vilagos',
  halvany,
  kep,
  hely,
  alcim,
  kedvezmeny,
  kedvezmenyFelette,
  pecset,
  cimId,
  CimElem = 'h3',
  id,
  children,
}: {
  valtozat?: 'vilagos' | 'zsakmany'
  halvany?: boolean
  kep?: string | null
  hely: ReactNode
  alcim?: string | null
  kedvezmeny?: ReactNode | null
  kedvezmenyFelette?: string
  pecset?: PecsetFajta | null
  cimId?: string
  CimElem?: 'h2' | 'h3'
  /** A jegy horgonya, pl. "kod-<igenyles>" (az emlekezteto e-mail linkje ide visz) */
  id?: string
  children?: ReactNode
}) {
  const hatter: CSSProperties | undefined = kep ? { backgroundImage: `url(${kep})` } : undefined
  return (
    <article id={id} className={`kj kj-${valtozat}${halvany ? ' kj-halvany' : ''}`}>
      <div className={`kj-fej${kep ? ' kj-fej-kep' : ''}`} style={hatter}>
        {pecset ? <Pecset fajta={pecset} className="kj-pecset" /> : null}
        <div className="kj-fej-szoveg">
          <CimElem id={cimId} className="kj-hely">
            {hely}
          </CimElem>
          {alcim ? <p className="kj-alcim">{alcim}</p> : null}
        </div>
        {kedvezmeny ? (
          <div className="kj-kedvezmeny">
            <KedvezmenyMatrica felette={kedvezmenyFelette}>{kedvezmeny}</KedvezmenyMatrica>
          </div>
        ) : null}
      </div>
      {children ? <div className="kj-tusko">{children}</div> : null}
    </article>
  )
}
