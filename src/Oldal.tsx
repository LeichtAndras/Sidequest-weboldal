import App from './App'
import Mozi from './Mozi'
import Fiokom from './Fiokom'
import Adatkezeles from './Adatkezeles'
import Ajandek from './Ajandek'
import Drop from './Drop'
import Admin from './Admin'
import Osztalyprogram from './Osztalyprogram'
import Impresszum from './Impresszum'
import Outfitverseny, { OutfitSzabalyzat } from './Outfitverseny'
import JogiLablec from './components/JogiLablec'
import { useUjRendszer } from './fiok/kapcsolo'
import { beallitas } from './mozi/beallitas'
import { slugFromPath } from './site'

type Props = {
  /** Csak elorenderelesnel adjuk at, a bongeszoben a cimsorbol jon. */
  utvonal?: string
}

/**
 * A cim alapjan valaszt oldalt. A /mozi sajat oldal, minden mas a fooldal.
 * Ha a vetites nincs bekapcsolva, a /mozi sem letezik: akkor sem keszul el
 * a statikus oldala, igy a 404.html jon be, az pedig a fooldalt mutatja.
 */
export default function Oldal({ utvonal }: Props) {
  // Minden oldal aljan az Impresszum es Adatkezelés link (Ektv. 4. §)
  return (
    <>
      <Tartalom utvonal={utvonal} />
      <JogiLablec />
    </>
  )
}

function Tartalom({ utvonal }: Props) {
  const ut = utvonal ?? (typeof window === 'undefined' ? '/' : window.location.pathname)
  const slug = slugFromPath(ut)
  if (slug === 'fiokom') return <Fiokom />
  if (slug === 'impresszum') return <Impresszum />
  if (slug === 'adatkezeles') return <Adatkezeles />
  // Kulon zona (osztalyfonokoknek): sehonnan nem linkeljuk, sajat fejlec
  if (slug === 'osztalyprogram') return <Osztalyprogram />
  // Esemeny oldal (2026-12-10): hirdetesbol erkezok, sajat fejlec
  if (slug === 'outfitverseny') return <Outfitverseny />
  if (slug === 'outfitverseny/szabalyzat') return <OutfitSzabalyzat />
  // Az uj oldalak csak az uj rendszerben leteznek; kulonben a fooldal jon
  if (slug === 'ajandek') return <CsakUj><Ajandek /></CsakUj>
  if (slug === 'drop') return <CsakUj><Drop /></CsakUj>
  if (slug === 'admin') return <CsakUj><Admin /></CsakUj>
  const mozi = beallitas.aktiv && slug === 'mozi'
  return mozi ? <Mozi /> : <App utvonal={utvonal} />
}

/**
 * Az uj rendszer oldalai (/ajandek/, /drop/, /admin/). Ha az uj rendszer nincs
 * bekapcsolva, a sima fooldalt kapja a latogato: semmi uj nem latszik, es
 * nem megy Supabase keres. Sajat, elorenderelt fajljuk van
 * (scripts/generate-partner-pages.mjs), igy 200-zal jonnek.
 */
function CsakUj({ children }: { children: React.ReactNode }) {
  const uj = useUjRendszer()
  return uj ? <>{children}</> : <App />
}
