import type { ReactNode } from 'react'

/**
 * Az egyetlen kedvezmeny stilus (a kasszai kepernyo "−10%"-a): rozsaszin
 * betu sotetkek korvonallal, enyhen elforditva. Felette egy kis felirat
 * lehet (pl. "akár").
 */
export default function KedvezmenyMatrica({ children, felette }: { children: ReactNode; felette?: string }) {
  return (
    <span className="kedv-matrica">
      {felette ? <small>{felette}</small> : null}
      {children}
    </span>
  )
}
