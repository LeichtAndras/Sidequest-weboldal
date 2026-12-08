import { useState } from 'react'
import type { Igenyles } from '../../fiok/fiok'
import type { Ajanlat } from '../../fiok/kinalat'
import { kattintasNaplo } from '../../fiok/kattintas'
import { kozosKodSzoveg } from '../../fiok/kozosKod'
import { megosztas } from '../../fiok/megosztas'
import { partnerek } from './BevaltasFolyamat'
import { dropSzazalek, fejenkentiAr } from './AjandekKartya'
import { lejaratSzoveg } from './lejarat'
import { kodHatraSzoveg } from '../../fiok/kodIdo'
import { dropLepes } from '../../fiok/dropTolcser'

/**
 * Egy igenyles lejart helye visszakerul-e a keretbe (a szerver
 * ajanlat_felhasznalt szabalya, supabase/pixity_keszlet_emlekezteto.sql):
 * welcome: amig nincs beváltva es (online kodnal) nincs megnezve; drop:
 * csak ismetelheto helyszini dropnal. Csak ahol igaz, ott irjuk ki, hogy
 * "a helyét más kapja".
 */
export function helyVisszakerul(a: Pick<Ajanlat, 'tipus' | 'mod' | 'varakozas_ora'> | null | undefined, kodMegnezve = false): boolean {
  if (!a) return false
  if (a.tipus === 'welcome') return !(a.mod === 'online_kod' && kodMegnezve)
  if (a.tipus === 'drop') return a.mod === 'helyszini' && a.varakozas_ora != null
  return false
}

/** Az ajanlat rovid neve a megosztashoz: "50%", Padelnel "2 500 Ft/főtől"; elfogyottnal semmi. */
function megosztasAjanlat(a: Ajanlat | null | undefined, slug: string): string | null {
  if (!a || a.szabad < 1) return null
  const sz = dropSzazalek(a)
  if (sz !== null) return `${sz}%`
  return fejenkentiAr(slug)
}

/**
 * Az igenyelt kod foglalasi blokkja, mindenhol, ahol igenyelt kod latszik
 * (Fiókom, Kódjaim, /ajandek/, drop kartya, partner oldal):
 *
 *   1. Nagy "Foglalj most ↗" a partner foglalasi oldalara (a drop sajat
 *      foglalasi linkje, kulonben a partner bookingUrl). Kattintas: 'foglalas'.
 *      Ha nincs online foglalas: telefon (foglalasTelefon), kulonben a
 *      partner mondata (foglalasSzoveg, pl. "Nem kell foglalni..."). A
 *      partner foglalasi tudnivaloja (bookingNote) a gomb alatt.
 *   2. A lejarat, es ahol igaz, hogy fel nem hasznalva a helye masé lesz.
 *   3. Pultos beváltásnal a Beváltom sor (partner bevaltasLepes).
 *   4. "A foglalás a partnernél történik, az ő feltételeivel és áraival."
 *   5. "Küldd el a haverodnak": a partner oldala, kod nelkul.
 *
 * A kod maga a hivonal van (CouponCode / KodMasolo / KodNagy), kozvetlenul
 * folotte.
 */
export default function FoglalasBlokk({
  ajanlat,
  igenyles,
  pult = false,
  kompakt = false,
}: {
  ajanlat: Ajanlat | null | undefined
  igenyles: Igenyles
  /** Pultos beváltás (nincs kod): a Beváltom sor is latszik. */
  pult?: boolean
  /** Kisebb (Fiókom jegyei): a gomb nem teljes szelessegu. */
  kompakt?: boolean
}) {
  const [uzenet, setUzenet] = useState<string | null>(null)
  const slug = igenyles.partner_slug
  const partner = partnerek.get(slug)
  const nev = ajanlat?.partner ?? partner?.name ?? slug
  const nincsFoglalas = partner?.booking === 'nincs'
  const url = nincsFoglalas
    ? null
    : (ajanlat?.foglalas?.mod === 'kod' && ajanlat.foglalas.url) || partner?.bookingUrl || null
  const telefon = !url ? partner?.foglalasTelefon?.trim() || null : null
  const szoveg = !url && !telefon ? partner?.foglalasSzoveg?.trim() || null : null

  // Lejarat: kozos kodnal (Pixity) a partner hatarideje, kulonben az igenyles lejarata
  const megnezve = Boolean(igenyles.kod && igenyles.felfedve)
  const kozos = igenyles.kod ? kozosKodSzoveg(ajanlat, megnezve) : null
  // Drop foglalas felfedes utan (2026-12-08): "Még 5 napod van · Érvényes: dec. 15-ig", 48 oran belul kiemelve
  const foglalasos = igenyles.kod_foglalva === true && megnezve
  const hatra = foglalasos ? kodHatraSzoveg(igenyles.lejarat, Date.now()) : null
  const lejarat = hatra
    ? hatra.szoveg
    : kozos
    ? kozos
    : `Érvényes: ${lejaratSzoveg(igenyles.lejarat)}-ig.${
        helyVisszakerul(ajanlat, megnezve) ? ' Ha nem használod fel, lejár, és a helyét más kapja.' : ' Utána lejár.'
      }`
  const pultSor = pult
    ? partner?.bevaltasLepes?.trim() || 'A helyszínen, fizetés előtt nyomd meg a Beváltom gombot, és mutasd meg a képernyőt.'
    : null
  // Online kodnal a foglalasi oldal sajat lepese (pl. Playtomic: hova ird be a kodot)
  const kodLepes = igenyles.kod && ajanlat?.foglalas?.mod === 'kod' ? ajanlat.foglalas.lepes?.trim() || null : null

  const kuld = async () => {
    const e = await megosztas(slug, nev, megosztasAjanlat(ajanlat, slug))
    if ((e === 'megosztva' || e === 'masolva') && ajanlat?.tipus === 'drop') dropLepes('megosztas', ajanlat.id)
    setUzenet(e === 'masolva' ? 'Link kimásolva, küldd el neki.' : e === 'hiba' ? 'Nem sikerült, próbáld újra.' : null)
  }

  return (
    <div className={`fb${kompakt ? ' fb-kompakt' : ''}`}>
      {url ? (
        <a
          className="tn-kapszula bev-gomb fb-foglalj"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            kattintasNaplo(slug, 'foglalas')
            if (ajanlat?.tipus === 'drop') dropLepes('foglalj_most', ajanlat.id)
          }}
        >
          <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">Foglalj most ↗</span>
        </a>
      ) : telefon ? (
        <p className="fb-telefon">
          Foglalj telefonon: <a href={`tel:${telefon.replace(/[^\d+]/g, '')}`}>{telefon}</a>
        </p>
      ) : szoveg ? (
        <p className="fb-szoveg">{szoveg}</p>
      ) : null}
      {url && partner?.bookingNote ? <p className="fb-sor">{partner.bookingNote}</p> : null}
      {kodLepes ? <p className="fb-sor">{kodLepes}</p> : null}
      <p className={`fb-sor fb-lejarat${hatra?.surgos ? ' fb-lejarat-surgos' : ''}`}>{lejarat}</p>
      {pultSor ? <p className="fb-sor">{pultSor}</p> : null}
      <p className="fb-kicsi">A foglalás a partnernél történik, az ő feltételeivel és áraival.</p>
      <button type="button" className="fk-gomb-masod fb-megosztas" onClick={() => void kuld()}>
        <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
          <path
            d="M12 15V3m0 0-4 4m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Küldd el a haverodnak
      </button>
      {uzenet ? (
        <p className="fb-uzenet" role="status">
          {uzenet}
        </p>
      ) : null}
    </div>
  )
}
