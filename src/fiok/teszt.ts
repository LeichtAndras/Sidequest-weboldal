import type { Kiemeles } from './kiemeles'
import partnersData from '../data/partners.json'
import type { Partner } from '../types'
import { ajanlatRa, budapestiNap } from '../ajanlat/valasztas'
import type { Ajanlat, Kinalat } from './kinalat'

/**
 * CSAK a fejlesztoi szerveren (npm run dev): kitalalt adat, hogy a fejlec
 * sav es a kiemelt hely minden allapota kiprobalhato legyen adatbazis
 * nelkul. Az eles buildbol kimarad (import.meta.env.DEV).
 *
 *   ?drop=elo | ma | kozelgo | nincs   egy kitalalt PROBA drop allapota
 *   ?kiemel=1                          a kitalalt drop kiemelve (teaser)
 *   ?extra=1 | szazalek | 0            Mai Quest extra harom helynel / csak %-os extra egy helynel / sehol
 *   ?mqhely=rage-room-budapest         ez a hely legyen a mai Mai Quest
 *     &mqextra=szoveg | szazalek | mind   ... ezzel az extraval (kulonben extra nelkul)
 */
const param = (nev: string) =>
  typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(nev)

const TESZT_DROP_ID = -1

export function tesztKinalat(k: Kinalat | null): Kinalat | null {
  if (!import.meta.env.DEV || !k) return k
  const mod = param('drop')
  if (mod !== 'elo' && mod !== 'kozelgo' && mod !== 'ma' && mod !== 'nincs') return k
  const most = Date.now()
  const kezd =
    mod === 'elo' ? most - 10 * 60e3 : mod === 'ma' ? most + 5 * 3600e3 + 12 * 60e3 : most + 3 * 86400e3 + 2 * 3600e3
  const drop: Ajanlat = {
    id: TESZT_DROP_ID,
    tipus: 'drop',
    partner_slug: 'sugar-bowling',
    partner: 'Sugár Bowling',
    szoveg: '2 óra bowling 1 áráért',
    jelveny: '2=1',
    mod: 'helyszini',
    keret: 15,
    szabad: mod === 'elo' ? 8 : 15,
    napi_limit: null,
    napok: null,
    ervenyes_nap: 7,
    drop_kezdes: new Date(kezd).toISOString(),
    drop_vege: new Date(kezd + 2 * 3600e3).toISOString(),
    utolso_igenyles: null,
  }
  const tobbi = k.ajanlatok.filter((a) => a.tipus !== 'drop')
  return { ...k, ajanlatok: mod === 'nincs' ? tobbi : [...tobbi, drop] }
}

export function tesztKiemeles(k: Kiemeles | null): Kiemeles | null {
  if (!import.meta.env.DEV || !k) return k
  let uj = k
  if (param('kiemel') === '1') {
    const most = Date.now()
    uj = {
      ...uj,
      dropok: [
        { id: TESZT_DROP_ID, featured_from: new Date(most - 3600e3).toISOString(), featured_until: new Date(most + 5 * 86400e3).toISOString() },
      ],
    }
  }
  const extra = param('extra')
  if (extra === '1') {
    uj = {
      ...uj,
      extrak: [
        { slug: 'sugar-bowling', szazalek: 15, szoveg: null },
        { slug: 'timeheist', szazalek: null, szoveg: '+1 ingyen ital' },
        { slug: 'baltadobalas', szazalek: 30, szoveg: '+1 ingyen dobás' },
      ],
    }
  } else if (extra === 'szazalek') {
    uj = { ...uj, extrak: [{ slug: 'sugar-bowling', szazalek: 15, szoveg: null }] }
  } else if (extra === '0') {
    uj = { ...uj, extrak: [] }
  }
  // A szerver valasztasat utanozzuk: a mai a kitalalt extrasok kozul
  if (extra === '1' || extra === 'szazalek' || extra === '0') {
    const jeloltek = (partnersData as Partner[]).filter((p) => uj.extrak.some((e) => e.slug === p.slug))
    const mai = jeloltek.length > 0 ? ajanlatRa(jeloltek, budapestiNap()) : null
    uj = { ...uj, mai_quest: mai ? (uj.extrak.find((e) => e.slug === mai.slug) ?? null) : null }
  }
  // Egy adott hely legyen a mai Mai Quest (hosszu nev, kep nelkuli hely probaja)
  const mqhely = param('mqhely')
  if (mqhely) {
    const mx = param('mqextra')
    uj = {
      ...uj,
      mai_quest: {
        slug: mqhely,
        szazalek: mx === 'szazalek' || mx === 'mind' ? 15 : null,
        szoveg: mx === 'szoveg' || mx === 'mind' ? '+ ingyen kitűző' : null,
      },
    }
  }
  return uj
}

/** Csak fejlesztoi szerveren: ?mqkep=nincs, a kiemelt hely kep nelkul (a tartalek hatter probaja). */
export const tesztKepNelkul = () => import.meta.env.DEV && param('mqkep') === 'nincs'

/** A kiemelt hely valtozata: ?mq=a (plakat) | ?mq=b (matrica). Ures: a mostani. */
export function kiemeltValtozat(): 'a' | 'b' | null {
  const v = param('mq')
  return v === 'a' || v === 'b' ? v : null
}
