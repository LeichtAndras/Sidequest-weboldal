import { regisztracioNyitasa } from '../../fiok/fiok'
import { ajandekMax } from '../../fiok/bevaltasKeres'
import type { Kinalat } from '../../fiok/kinalat'
import { visszaTorlese } from '../../fiok/vissza'

/**
 * Kijelentkezve a Beváltom / Kódot kérek gomb alatt: "Regisztrálj 30 mp alatt,
 * és válassz egy ajándékot: akár 50%". Koppinthato, ugyanazt a regisztracios
 * lapot nyitja, mint a fejlec Regisztráció gombja. Belepve nem latszik (a
 * hivo csak kijelentkezve rajzolja ki).
 */
export default function RegisztracioSor({ kinalat }: { kinalat: Kinalat | null }) {
  const max = ajandekMax(kinalat)
  return (
    <button
      type="button"
      className="bev-hatarido bev-reg-sor"
      onClick={() => {
        // Nem egy helyrol jon: regisztracio utan nincs visszaut (mint a fejlecbol)
        visszaTorlese()
        regisztracioNyitasa(max)
      }}
    >
      {max !== null ? `Regisztrálj 30 mp alatt, és válassz egy ajándékot: akár ${max}%` : 'Regisztrálj 30 mp alatt, és már válthatod is.'}
    </button>
  )
}
