/**
 * A marka hatteren (lasd index.css, MARKA HATTER) az also lap folotti ures
 * hely: kozepen a teljes logo, ha legalabb 140px a hely. Az ablak elso
 * gyereke legyen; a kattintas atmegy rajta (a hatterre koppintas zar).
 */
export default function MarkaLogo() {
  return (
    <div className="marka-logo-hely" aria-hidden="true">
      <span className="marka-logo" />
    </div>
  )
}
