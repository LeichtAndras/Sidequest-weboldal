import { useState } from 'react'
import { FiokHiba, dropErtesitesBeallitasa, useFiok } from '../../fiok/fiok'

/**
 * "Szólj e-mailben, ha új drop indul" kapcsolo (profiles.drop_notify).
 * Alapbol KI: marketing e-mail, csak kifejezett bekapcsolassal (opt-in).
 * Az /ajandek/ "Most nem kérek ajándékot" megerositesen es a Fiókomban.
 */
export default function DropErtesites({ cimmel = false }: { cimmel?: boolean }) {
  const fiok = useFiok()
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)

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

  const be = fiok.dropErtesites === true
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
