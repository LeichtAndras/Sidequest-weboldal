/**
 * Gumibelyegzo (a kasszai kepernyo LEJÁRT pecsetjenek stilusaban): dupla
 * keret, nagybetu, enyhen elforditva. Allapotjelzes a Fiókom oldalon a
 * pirulak helyett.
 */
export type PecsetFajta = 'aktiv' | 'bevaltott' | 'lejart' | 'visszaadva'

const SZOVEG: Record<PecsetFajta, string> = {
  aktiv: 'Aktív',
  bevaltott: 'Beváltva',
  lejart: 'Lejárt',
  visszaadva: 'Visszaadva',
}

export default function Pecset({ fajta, className }: { fajta: PecsetFajta; className?: string }) {
  return <span className={`fk-pecset fk-pecset-${fajta}${className ? ` ${className}` : ''}`}>{SZOVEG[fajta]}</span>
}
