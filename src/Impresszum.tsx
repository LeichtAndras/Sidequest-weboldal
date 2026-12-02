/**
 * Impresszum (Ektv. 4. §): a szolgaltato adatai. Ugyanaz a keret, mint az
 * /adatkezeles/ oldale.
 */
export default function Impresszum() {
  return (
    <div className="relative min-h-dvh">
      <div className="oldal-hatter" />

      <div className="tartalom-szakasz">
        <div className="tartalom-arnyek" />

        <div className="relative z-10 mx-auto w-full max-w-[480px] px-5 pt-10 pb-12 md:max-w-[640px]">
          <a href="/" className="mozi-vissza">
            Vissza a SideQuest oldalára
          </a>

          <h1 className="mozi-cim">Impresszum</h1>

          <div className="mozi-oldal-panel">
            <div className="tn-panel-belso mozi-panel adat-szoveg">
              <ul className="adat-lista impresszum-lista">
                <li>
                  <strong>Szolgáltató:</strong> Leicht András egyéni vállalkozó (SideQuest Budapest)
                </li>
                <li>
                  <strong>Székhely:</strong> 1119 Budapest, Rátz László utca 25/B
                </li>
                <li>
                  <strong>E-mail:</strong> <a href="mailto:sidequestbp@gmail.com">sidequestbp@gmail.com</a>
                </li>
                <li>
                  <strong>Egyéni vállalkozói nyilvántartási szám:</strong> 62593018
                </li>
                <li>
                  <strong>Adószám:</strong> 92230037-1-43
                </li>
                <li>
                  <strong>Tárhelyszolgáltató:</strong> GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA
                  94107, USA – <a href="https://support.github.com" target="_blank" rel="noopener noreferrer">https://support.github.com</a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
