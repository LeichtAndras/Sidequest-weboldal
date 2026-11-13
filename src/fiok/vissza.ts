/**
 * Visszaut a regisztracio utan: ha a user egy hely "Beváltom" gombjarol
 * jott, az /ajandek/ oldal utan oda visz vissza, a beváltás ablakkal.
 * A sessionStorage-ben el, csak ezen a fulon, amig a bongeszo nyitva van.
 */
const KULCS = 'sq-vissza'

/** A hely, ahonnan a regisztracio indult (partner slug). */
export function visszaMentese(slug: string) {
  try {
    sessionStorage.setItem(KULCS, slug)
  } catch {
    // Tarolo nelkul nincs visszaut, a user a Fiókom oldalra jut
  }
}

export function visszaOlvasasa(): string | null {
  try {
    return sessionStorage.getItem(KULCS)
  } catch {
    return null
  }
}

export function visszaTorlese() {
  try {
    sessionStorage.removeItem(KULCS)
  } catch {
    // nincs mit torolni
  }
}

/** A hely oldala, nyitott beváltás ablakkal. */
export const visszaCim = (slug: string) => `/${slug}/?bevaltas=1`
