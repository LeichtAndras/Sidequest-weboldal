import { useEffect, useState } from 'react'
import BelepesAblak from './components/fiok/BelepesAblak'
import { FUNNEL_LEPESEK, FiokHiba, belepesNyitasa, funnelOsszesito, useFiok, type FunnelOsszesito } from './fiok/fiok'

const NEV: Record<(typeof FUNNEL_LEPESEK)[number], { cim: string; leiras: string }> = {
  popup_shown: { cim: 'Regisztrációs ablak', leiras: 'Megjelent a popup vagy a regisztrációs lap' },
  registration_started: { cim: 'Regisztráció elkezdve', leiras: 'Megadta az e-mail-címét, ment a kód' },
  registration_completed: { cim: 'Regisztráció kész', leiras: 'Kitöltötte a profilt' },
  gift_chosen: { cim: 'Ajándék kiválasztva', leiras: 'Üdvözlő ajándékot választott' },
  first_redemption: { cim: 'Első beváltás', leiras: 'Először váltott be kedvezményt' },
}

const HET = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })

/** "2026-11-09" -> "2026. november 9." */
const hetNeve = (het: string) => HET.format(new Date(`${het}T00:00:00Z`))

const szazalek = (resz: number, egesz: number) => (egesz > 0 ? `${Math.round((resz / egesz) * 100)}%` : '0%')

/**
 * Admin: a regisztracios funnel lepesei, darabszammal es atvaltassal az
 * elozo lepeshez kepest, hetre szurve. Az adat a funnel_osszesito()
 * RPC-bol jon, ami csak adminnak valaszol (adminok tabla, e-mail szerint).
 * Az esemenyekben nincs szemelyes adat, csak az esemeny es az ido.
 */
export default function Admin() {
  const fiok = useFiok()
  const [het, setHet] = useState<string>('')
  const [adat, setAdat] = useState<FunnelOsszesito | null>(null)
  const [hiba, setHiba] = useState<string | null>(null)
  const [tolt, setTolt] = useState(false)
  const belepve = fiok.allapot === 'bent' && fiok.email !== null

  const betoltes = async (h: string) => {
    setTolt(true)
    setHiba(null)
    try {
      setAdat(await funnelOsszesito(h || null))
    } catch (e) {
      setHiba(e instanceof FiokHiba ? e.message : 'Nem sikerült betölteni. Próbáld újra.')
    } finally {
      setTolt(false)
    }
  }

  useEffect(() => {
    if (belepve) void betoltes(het)
  }, [belepve, het]) // eslint-disable-line react-hooks/exhaustive-deps

  const ok = adat?.statusz === 'ok' ? adat : null
  const elso = ok ? ok.lepesek.popup_shown : 0

  return (
    <div className="relative min-h-dvh fk-oldal">
      <div className="oldal-hatter" />
      <div className="fk-felso-sotet" aria-hidden="true" />

      <div className="tartalom-szakasz">
        <div className="tartalom-arnyek" />

        <main className="fk-tartalom" aria-busy={tolt}>
          <a href="/" className="fk-vissza">
            <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
              <path d="M19 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Vissza a SideQuest oldalára
          </a>
          <h1 className="fk-oldalcim">Admin</h1>
          <p className="fk-nev">Regisztrációs funnel</p>

          {fiok.allapot === 'ismeretlen' || (fiok.allapot === 'bent' && fiok.email === null) ? (
            <div className="fk-kartya fk-vaz-kartya" aria-hidden="true">
              <span className="fk-vaz fk-vaz-cim" />
              <span className="fk-vaz fk-vaz-doboz fk-vaz-doboz-magas" />
            </div>
          ) : null}

          {fiok.allapot === 'kint' ? (
            <section className="fk-kartya">
              <h2 className="fk-szakasz-cim">Lépj be</h2>
              <p className="fk-szoveg">Ez az oldal csak adminnak érhető el.</p>
              <button type="button" className="tn-kapszula mozi-gomb ap-cta fk-fo-gomb" onClick={belepesNyitasa}>
                <span className="tn-gomb-felirat tn-gomb-felirat-sotet">Belépés</span>
              </button>
            </section>
          ) : null}

          {belepve && adat?.statusz === 'nem_admin' ? (
            <section className="fk-kartya">
              <h2 className="fk-szakasz-cim">Nincs jogosultságod</h2>
              <p className="fk-szoveg">Ezzel a fiókkal ({fiok.email}) nem látod az admin adatokat.</p>
            </section>
          ) : null}

          {belepve && hiba ? (
            <section className="fk-kartya fk-hiba-kartya" role="alert">
              <h2 className="fk-szakasz-cim">Ez most nem jött össze</h2>
              <p className="fk-szoveg">{hiba}</p>
              <button type="button" className="fk-gomb-masod" onClick={() => void betoltes(het)}>
                Újrapróbálom
              </button>
            </section>
          ) : null}

          {belepve && !adat && !hiba ? (
            <div className="fk-kartya fk-vaz-kartya" aria-hidden="true">
              <span className="fk-vaz fk-vaz-cim" />
              <span className="fk-vaz fk-vaz-doboz fk-vaz-doboz-magas" />
            </div>
          ) : null}

          {ok ? (
            <section className="fk-kartya" aria-labelledby="funnel-cim">
              <div className="fk-szakasz-fej">
                <h2 id="funnel-cim" className="fk-szakasz-cim">
                  Lépések
                </h2>
                <label className="ad-het">
                  <span className="sr-only">Hét</span>
                  <select value={het} onChange={(e) => setHet(e.target.value)} disabled={tolt}>
                    <option value="">Összes</option>
                    {ok.hetek.map((h) => (
                      <option key={h} value={h}>
                        {hetNeve(h)} hete
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <ol className="ad-lepesek">
                {FUNNEL_LEPESEK.map((l, i) => {
                  const db = ok.lepesek[l] ?? 0
                  const elozo = i > 0 ? (ok.lepesek[FUNNEL_LEPESEK[i - 1]] ?? 0) : null
                  const arany = elso > 0 ? Math.min(1, db / elso) : 0
                  return (
                    <li key={l} className="ad-lepes">
                      <div className="ad-lepes-fej">
                        <span className="ad-lepes-szam" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div className="ad-lepes-nev">
                          <h3>{NEV[l].cim}</h3>
                          <p>{NEV[l].leiras}</p>
                        </div>
                        <strong className="ad-darab">{db}</strong>
                      </div>
                      <div className="ad-sav" aria-hidden="true">
                        <span style={{ width: `${Math.max(arany * 100, db > 0 ? 2 : 0)}%` }} />
                      </div>
                      {elozo !== null ? (
                        <p className="ad-atvaltas">
                          Az előző lépésből: <strong>{szazalek(db, elozo)}</strong>
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ol>

              <p className="ad-osszesen">
                Popuptól az első beváltásig: <strong>{szazalek(ok.lepesek.first_redemption ?? 0, elso)}</strong>
              </p>
              <p className="fk-halvany-szoveg">
                Darabszámok, név és azonosító nélkül. A hét hétfőtől vasárnapig tart, budapesti idő szerint. Az
                &quot;elkezdve&quot; lépésbe a meglévő fiókkal belépők is beleszámítanak.
              </p>
            </section>
          ) : null}
        </main>
      </div>

      <BelepesAblak />
    </div>
  )
}
