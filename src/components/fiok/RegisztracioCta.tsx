import { regisztracioNyitasa, useFiok } from '../../fiok/fiok'
import { useFomo } from '../../fiok/fomo'
import { regPopupNyitasa } from '../../fiok/regPopup'
import { visszaTorlese } from '../../fiok/vissza'

/**
 * A fooldal aljan a regi Tally feliratkozas helyen: regisztracios felhivas.
 * A gomb ugyanazt a regisztracios popupot nyitja, mint a fejlec Regisztráció
 * gombja. Belepve nem latszik (ott a Fiókomban vannak a kapcsolok).
 *
 * Az e-mail kulon, kifejezett hozzajarulas (heti tippek, drop ertesito), ezert
 * a szoveg nem igeri, hogy a regisztracio maga feliratkozas.
 */
export default function RegisztracioCta() {
  const fiok = useFiok()
  const fomo = useFomo()
  if (fiok.allapot === 'bent' && fiok.keresztnev !== null) return null

  return (
    <section className="kartya mt-6 p-5 reg-cta" aria-labelledby="reg-cta-cim">
      <h2 id="reg-cta-cim" className="font-display text-[1.5rem] leading-tight text-cream">
        Ne maradj le az új helyekről
      </h2>
      <p className="mt-2.5 text-[0.92rem] leading-relaxed text-cream/70">
        Regisztrálj, és tiéd az üdvözlő ajándék. Ha kéred, szólunk az új helyekről is.
      </p>
      <button
        type="button"
        className="tn-kapszula reg-cta-gomb"
        onClick={() => {
          // Nem egy helyrol jon: regisztracio utan nincs visszaut (mint a fejlecbol)
          visszaTorlese()
          if (fomo) regPopupNyitasa()
          else regisztracioNyitasa(null)
        }}
      >
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Regisztrálok</span>
      </button>
    </section>
  )
}
