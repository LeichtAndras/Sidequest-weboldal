import { useEffect, useRef, useState } from 'react'
import { FiokHiba, dropErtesitesBeallitasa, useFiok } from '../../fiok/fiok'

/**
 * "Szólj e-mailben, ha új drop indul" kapcsolo (profiles.drop_notify).
 * alapbolBe: ha a user meg nem dontott, a kapcsolo bekapcsolva jelenik meg,
 * es ez azonnal el is mentodik (az /ajandek/ "Most nem kérek ajándékot"
 * megerositesen). A Fiókomban csak a mentett allapot latszik.
 */
export default function DropErtesites({ alapbolBe = false, cimmel = false }: { alapbolBe?: boolean; cimmel?: boolean }) {
  const fiok = useFiok()
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const mentve = useRef(false)

  const valtas = async (be: boolean) => {
    setDolgozik(true)
    setHiba(null)
    try {
      await dropErtesitesBeallitasa(be)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült menteni. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  // Alapbol bekapcsolva: ha meg nem dontott, egyszer elmentjuk
  useEffect(() => {
    if (!alapbolBe || mentve.current || fiok.allapot !== 'bent' || fiok.dropErtesites !== null) return
    mentve.current = true
    void valtas(true)
  }, [alapbolBe, fiok.allapot, fiok.dropErtesites])

  const be = fiok.dropErtesites ?? alapbolBe
  return (
    <div className="fk-beallitas-sor" aria-labelledby={cimmel ? 'drop-ertesites-cim' : undefined}>
      {cimmel ? (
        <h2 id="drop-ertesites-cim" className="fk-beallitas-cim">
          Új dropok
        </h2>
      ) : null}
      <label className="fk-kapcsolo">
        <span className="fk-kapcsolo-szoveg">
          Szólj e-mailben, ha új drop indul
          <small>Csak az új dropokról. Bármikor kikapcsolhatod.</small>
        </span>
        <input type="checkbox" role="switch" checked={be} onChange={(e) => void valtas(e.target.checked)} disabled={dolgozik} />
        <span className="fk-kapcsolo-sin" aria-hidden="true" />
      </label>
      {hiba ? (
        <p className="mozi-hiba" role="alert">
          {hiba}
        </p>
      ) : null}
    </div>
  )
}
