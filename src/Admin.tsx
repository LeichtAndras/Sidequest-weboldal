import ESEMENY from './data/esemeny-outfitverseny.json'
import { esemenyJelentkezok, type EsemenyJelentkezok as EsemenyJelentkezokAdat } from './fiok/esemeny'
import { useEffect, useState } from 'react'
import { nevFormazas } from './fiok/nev'
import partnersData from './data/partners.json'
import type { Partner } from './types'
import BelepesAblak from './components/fiok/BelepesAblak'
import {
  FUNNEL_LEPESEK,
  FiokHiba,
  adminBevaltasok,
  adminMeres,
  belepesNyitasa,
  funnelOsszesito,
  dropTolcserOsszesito,
  DROP_LEPESEK,
  type DropTolcserOsszesito,
  useFiok,
  type AdminBevaltas,
  type AdminMeres,
  type FunnelOsszesito,
} from './fiok/fiok'
import { useKinalat } from './fiok/kinalat'

type ListaHely = { slug: string; name: string }

const PARTNEREK: ListaHely[] = [...(partnersData as Partner[])].sort((a, b) => a.name.localeCompare(b.name, 'hu'))
const HONAP_NEV = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long', timeZone: 'UTC' })

/** Az aktualis es az elozo 11 honap elso napja, "2026-11-01" alakban (budapesti ido). */
function honapok(): string[] {
  const [ev, ho] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit' })
    .format(Date.now())
    .split('-')
    .map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(ev, ho - 1 - i, 1))
    return d.toISOString().slice(0, 10)
  })
}

/**
 * CSV a partnernek: pontosvesszo (a magyar Excel ezt varja), UTF-8 BOM-mal.
 * Nev nelkul (kod, datum, ido, kedvezmeny): az adatkezelesi tajekoztato
 * szerint a partner nem kap szemelyes adatot. A nev csak az admin tablaban
 * latszik.
 */
/** A beváltáskor megadott letszam / vegosszeg (partners.json extraField), ha van. */
const pluszAdat = (r: AdminBevaltas) =>
  r.letszam ? `${r.letszam} fő` : r.vegosszeg ? `${new Intl.NumberFormat('hu-HU').format(r.vegosszeg)} Ft` : ''

function csvLetoltes(partner: ListaHely, honap: string, sorok: AdminBevaltas[]) {
  const mezo = (x: string) => `"${x.replace(/"/g, '""')}"`
  const plusz = sorok.some((r) => r.letszam || r.vegosszeg)
  const fej = ['Kód', 'Dátum', 'Idő', 'Kedvezmény', 'Beváltó', ...(plusz ? ['Létszám / végösszeg'] : [])]
  const tartalom = [
    fej,
    ...sorok.map((r) => [
      r.kod,
      r.datum,
      r.ido,
      r.szoveg,
      r.anonim ? 'anonim (nem ellenőrzött)' : 'regisztrált',
      ...(plusz ? [pluszAdat(r)] : []),
    ]),
  ]
    .map((sor) => sor.map(mezo).join(';'))
    .join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF' + tartalom], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `sidequest-${partner.slug}-${honap.slice(0, 7)}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Egy hely havi beváltásai (kod, datum, ido, kedvezmeny, keresztnev), CSV
 * exporttal, hogy a partnernek el lehessen kuldeni osszevetesre.
 */
function HaviLista() {
  // A valodi helyek mellett a teszt helyek (pl. PROBA) is, a kinalatbol, "(teszt)" jelzessel
  const kinalat = useKinalat()
  const tesztHelyek: ListaHely[] = [
    ...new Map(
      (kinalat?.ajanlatok ?? [])
        .filter((a) => !PARTNEREK.some((p) => p.slug === a.partner_slug))
        .map((a) => [a.partner_slug, { slug: a.partner_slug, name: `${a.partner} (teszt)` }]),
    ).values(),
  ]
  const helyek = [...PARTNEREK, ...tesztHelyek]
  const [slug, setSlug] = useState(PARTNEREK[0]?.slug ?? '')
  const [honap, setHonap] = useState(() => honapok()[0])
  const [sorok, setSorok] = useState<AdminBevaltas[] | null>(null)
  const [hiba, setHiba] = useState<string | null>(null)
  const partner = helyek.find((p) => p.slug === slug)

  useEffect(() => {
    let el = true
    setSorok(null)
    setHiba(null)
    adminBevaltasok(slug, honap)
      .then((v) => {
        if (!el) return
        if (v.statusz === 'ok') setSorok(v.sorok)
        else setHiba('Ehhez nincs jogosultságod.')
      })
      .catch((e) => el && setHiba(e instanceof FiokHiba ? e.message : 'Nem sikerült betölteni. Próbáld újra.'))
    return () => {
      el = false
    }
  }, [slug, honap])

  return (
    <section className="fk-kartya" aria-labelledby="havi-cim">
      <h2 id="havi-cim" className="fk-szakasz-cim">
        Beváltások helyenként
      </h2>
      <div className="ad-szurok">
        <label className="ad-het">
          <span className="ad-cimke">Hely</span>
          <select value={slug} onChange={(e) => setSlug(e.target.value)}>
            {helyek.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="ad-het">
          <span className="ad-cimke">Hónap</span>
          <select value={honap} onChange={(e) => setHonap(e.target.value)}>
            {honapok().map((h) => (
              <option key={h} value={h}>
                {HONAP_NEV.format(new Date(`${h}T00:00:00Z`))}
              </option>
            ))}
          </select>
        </label>
      </div>

      {hiba ? (
        <p className="mozi-hiba" role="alert">
          {hiba}
        </p>
      ) : null}
      {!hiba && sorok === null ? <p className="fk-halvany-szoveg">Betöltés...</p> : null}
      {sorok && sorok.length === 0 ? <p className="fk-halvany-szoveg">Ebben a hónapban nincs beváltás ennél a helynél.</p> : null}

      {sorok && sorok.length > 0 ? (
        <>
          <p className="ad-osszesen">
            Összesen: <strong>{sorok.length} beváltás</strong> (regisztrált: {sorok.filter((r) => !r.anonim).length},
            anonim, nem ellenőrzött: {sorok.filter((r) => r.anonim).length})
          </p>
          <p className="fk-halvany-szoveg">
            Az anonim beváltás nem ellenőrzött: belépés nélkül bárki elindíthatja, és nincs spamvédelem, ezért a
            száma felfelé torzulhat. A regisztrált beváltás fiókhoz kötött.
          </p>
          <NapiBontas sorok={sorok} />
          <div className="ad-tabla-doboz">
            <table className="ad-tabla">
              <thead>
                <tr>
                  <th>Kód</th>
                  <th>Dátum</th>
                  <th>Idő</th>
                  <th>Kedvezmény</th>
                  <th>Név</th>
                  {sorok.some((r) => r.letszam || r.vegosszeg) ? <th>Létszám / végösszeg</th> : null}
                </tr>
              </thead>
              <tbody>
                {sorok.map((r, i) => (
                  <tr key={`${r.kod}-${i}`}>
                    <td className="ad-kod">{r.kod}</td>
                    <td>{r.datum.slice(5).replace('-', '.')}.</td>
                    <td>{r.ido}</td>
                    <td>{r.szoveg}</td>
                    <td>{r.anonim ? 'Anonim, nem ellenőrzött' : r.keresztnev ? nevFormazas(r.keresztnev) : '(törölt fiók)'}</td>
                    {sorok.some((x) => x.letszam || x.vegosszeg) ? <td>{pluszAdat(r)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {partner ? (
            <button type="button" className="fk-gomb-masod ad-csv" onClick={() => csvLetoltes(partner, honap, sorok)}>
              CSV letöltése (név nélkül)
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

/**
 * Naponkenti bontas: regisztralt es anonim (belepes nelkuli) beváltások.
 * Az anonim beváltásnal nincs szemelyes adat, csak a hely, a nap es az ido.
 */
function NapiBontas({ sorok }: { sorok: AdminBevaltas[] }) {
  const napok = new Map<string, { reg: number; anonim: number }>()
  for (const r of sorok) {
    const n = napok.get(r.datum) ?? { reg: 0, anonim: 0 }
    if (r.anonim) n.anonim++
    else n.reg++
    napok.set(r.datum, n)
  }
  return (
    <div className="ad-tabla-doboz">
      <table className="ad-tabla">
        <thead>
          <tr>
            <th>Nap</th>
            <th>Regisztrált</th>
            <th>Anonim (nem ellenőrzött)</th>
            <th>Összesen</th>
          </tr>
        </thead>
        <tbody>
          {[...napok.entries()].map(([nap, n]) => (
            <tr key={nap}>
              <td>{nap.slice(5).replace('-', '.')}.</td>
              <td>{n.reg}</td>
              <td>{n.anonim}</td>
              <td>{n.reg + n.anonim}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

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

          {ok ? <EsemenyJelentkezok /> : null}
          {ok ? <DropTolcser /> : null}
          {ok ? <Meres /> : null}
          {ok ? <HaviLista /> : null}
        </main>
      </div>

      <BelepesAblak />
    </div>
  )
}

const DROP_NEV: Record<(typeof DROP_LEPESEK)[number], string> = {
  kartya_latta: 'Kártya látta (oldalbetöltésenként egyszer)',
  igenylem: 'Igénylem koppintás',
  belepes_indult: 'Belépés elkezdve (dropból)',
  belepes_kesz: 'Belépés kész (dropból)',
  igenyles_kesz: 'Igénylés kész',
  felfedve: 'Kód felfedve',
  foglalj_most: 'Foglalj most koppintás',
  megosztas: 'Megosztás',
}

/**
 * Drop tolcser (drop_tolcser_osszesito): lepesenkent az utolso 7 nap es az
 * osszes. Szemelyes adat nelkul; tesztelo es automata bongeszo nem szamit.
 */
function DropTolcser() {
  const [adat, setAdat] = useState<DropTolcserOsszesito | null>(null)
  const [hiba, setHiba] = useState<string | null>(null)
  useEffect(() => {
    dropTolcserOsszesito()
      .then(setAdat)
      .catch((e) => setHiba(e instanceof FiokHiba ? e.message : 'Nem sikerült betölteni.'))
  }, [])
  if (hiba) return <p className="fk-halvany-szoveg">Drop tölcsér: {hiba}</p>
  if (!adat || adat.statusz !== 'ok') return null
  return (
    <section className="fk-kartya" aria-labelledby="drop-tolcser-cim">
      <h2 id="drop-tolcser-cim" className="fk-szakasz-cim">
        Drop tölcsér
      </h2>
      <table className="ad-tabla ad-drop-tabla">
        <thead>
          <tr>
            <th scope="col">Lépés</th>
            <th scope="col">Utolsó 7 nap</th>
            <th scope="col">Összes</th>
          </tr>
        </thead>
        <tbody>
          {adat.lepesek.map((l) => (
            <tr key={l.lepes}>
              <th scope="row">{DROP_NEV[l.lepes] ?? l.lepes}</th>
              <td>{l.het}</td>
              <td>{l.ossz}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fk-halvany-szoveg">Csak az élő oldalról, tesztelő fiók és automata böngésző nélkül.</p>
    </section>
  )
}

const ESEMENY_IDO = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
const esemenyIdo = (iso: string | null) => (iso ? ESEMENY_IDO.format(new Date(iso)) : '')
const csvMezo = (v: string | null | undefined) => {
  const s = String(v ?? '')
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * Esemeny elojelentkezesek (2026-12-10, esemeny_jelentkezok): darabszam,
 * lista (keresztnev, e-mail, ido, forras, lemondva), CSV, es nyomtathato
 * belepteto lista pipalos oszloppal (csak az aktiv, nem tesztelo
 * jelentkezok, ABC szerint).
 */
function EsemenyJelentkezok() {
  const [adat, setAdat] = useState<EsemenyJelentkezokAdat | null>(null)
  const [hiba, setHiba] = useState<string | null>(null)
  useEffect(() => {
    esemenyJelentkezok(ESEMENY.slug)
      .then(setAdat)
      .catch((e) => setHiba(e instanceof FiokHiba ? e.message : 'Nem sikerült betölteni.'))
  }, [])
  if (hiba) return <p className="fk-halvany-szoveg">Esemény: {hiba}</p>
  if (!adat || adat.statusz !== 'ok') return null
  const aktivak = adat.lista.filter((j) => !j.lemondva && !j.tesztelo)
  const lemondott = adat.lista.filter((j) => j.lemondva).length
  const tesztelo = adat.lista.filter((j) => j.tesztelo && !j.lemondva).length

  const csv = () => {
    const fej = ['Keresztnév', 'E-mail', 'Jelentkezett', 'Újra jelentkezett', 'Lemondva', 'Tesztelő', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'Hivatkozó']
    const sorok = adat.lista.map((j) =>
      [j.keresztnev, j.email, esemenyIdo(j.letrehozva), esemenyIdo(j.ujra), esemenyIdo(j.lemondva), j.tesztelo ? 'igen' : '',
        j.utm_source, j.utm_medium, j.utm_campaign, j.utm_content, j.utm_term, j.hivatkozo].map(csvMezo).join(';'),
    )
    const url = URL.createObjectURL(new Blob(['\uFEFF' + [fej.join(';'), ...sorok].join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `sidequest-${ESEMENY.slug}-jelentkezok.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  // Belepteto lista: kulon ablakban, nyomtatasra (keresztnev ABC, e-mail, pipa)
  const belepteto = () => {
    const sorok = [...aktivak].sort((a, b) => (a.keresztnev ?? '').localeCompare(b.keresztnev ?? '', 'hu'))
    const esc = (s: string | null) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
    const html = `<!doctype html><html lang="hu"><head><meta charset="utf-8"><title>Beléptető lista: ${esc(ESEMENY.nev)}</title>
<style>body{font-family:Arial,sans-serif;margin:24px}h1{font-size:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px 8px;font-size:14px;text-align:left}td.p{width:32px}</style></head>
<body><h1>${esc(ESEMENY.nev)}: beléptető lista (${sorok.length} fő)</h1><table><thead><tr><th></th><th>#</th><th>Keresztnév</th><th>E-mail</th></tr></thead><tbody>
${sorok.map((j, i) => `<tr><td class="p">☐</td><td>${i + 1}</td><td>${esc(j.keresztnev)}</td><td>${esc(j.email)}</td></tr>`).join('')}
</tbody></table><script>window.onload=()=>window.print()</script></body></html>`
    const ablak = window.open('', '_blank')
    if (!ablak) return
    ablak.document.write(html)
    ablak.document.close()
  }

  return (
    <section className="fk-kartya" aria-labelledby="esemeny-cim">
      <h2 id="esemeny-cim" className="fk-szakasz-cim">
        {ESEMENY.rovidNev}: előjelentkezők
      </h2>
      <p className="fk-szoveg">
        <strong>{aktivak.length}</strong> aktív jelentkező{lemondott ? `, ${lemondott} lemondta` : ''}
        {tesztelo ? `, ${tesztelo} tesztelő (nem számít)` : ''}. A számláló küszöbe: {adat.esemeny?.szamlalo_kuszob ?? 30}.
      </p>
      <div className="ad-gombok">
        <button type="button" className="fk-gomb-masod ad-csv" onClick={csv} disabled={adat.lista.length === 0}>
          CSV letöltése
        </button>
        <button type="button" className="fk-gomb-masod" onClick={belepteto} disabled={aktivak.length === 0}>
          Beléptető lista (nyomtatás)
        </button>
      </div>
      <div className="ad-tabla-doboz">
        <table className="ad-tabla">
          <thead>
            <tr>
              <th>Keresztnév</th>
              <th>E-mail</th>
              <th>Jelentkezett</th>
              <th>Forrás</th>
              <th>Állapot</th>
            </tr>
          </thead>
          <tbody>
            {adat.lista.map((j) => (
              <tr key={`${j.email}-${j.letrehozva}`} className={j.lemondva ? 'ad-halvany' : undefined}>
                <td>{j.keresztnev}</td>
                <td>{j.email}</td>
                <td>{esemenyIdo(j.letrehozva)}</td>
                <td>{[j.utm_source, j.utm_campaign].filter(Boolean).join(' / ') || j.hivatkozo || ''}</td>
                <td>{j.lemondva ? 'lemondva' : j.tesztelo ? 'tesztelő' : 'aktív'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Az oszlopok: beváltás (alap / ajandek / drop), igenyles (ajandek / drop), kattintas (foglalas / masolas). */
const MERES_OSZLOPOK: { cim: string; esemeny: string; tipus: string }[] = [
  { cim: 'Beváltás alap', esemeny: 'bevaltas', tipus: 'alap' },
  { cim: 'Beváltás ajándék', esemeny: 'bevaltas', tipus: 'ajandek' },
  { cim: 'Beváltás drop', esemeny: 'bevaltas', tipus: 'drop' },
  { cim: 'Igénylés ajándék', esemeny: 'igenyles', tipus: 'ajandek' },
  { cim: 'Igénylés drop', esemeny: 'igenyles', tipus: 'drop' },
  { cim: 'Foglalás katt.', esemeny: 'foglalas', tipus: 'kattintas' },
  { cim: 'Kód másolás', esemeny: 'masolas', tipus: 'kattintas' },
]

/**
 * Meres: a honap minden beváltása, igenylese es kattintasa (admin_meres),
 * napi es partnerenkenti osszesitessel, es CSV-vel (e-mail es nev nelkul).
 */
function Meres() {
  const [honap, setHonap] = useState(() => honapok()[0])
  const [adat, setAdat] = useState<AdminMeres | null>(null)
  const [hiba, setHiba] = useState<string | null>(null)
  useEffect(() => {
    setAdat(null)
    setHiba(null)
    adminMeres(honap)
      .then(setAdat)
      .catch((e) => setHiba(e instanceof FiokHiba ? e.message : 'Nem sikerült betölteni.'))
  }, [honap])
  const ok = adat?.statusz === 'ok' ? adat : null
  const tabla = (kulcsok: string[], db: (k: string, o: (typeof MERES_OSZLOPOK)[number]) => number, cim: (k: string) => string) => (
    <div className="ad-tabla-doboz">
      <table className="ad-tabla">
        <thead>
          <tr>
            <th />
            {MERES_OSZLOPOK.map((o) => (
              <th key={o.cim}>{o.cim}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {kulcsok.map((k) => (
            <tr key={k}>
              <td>{cim(k)}</td>
              {MERES_OSZLOPOK.map((o) => (
                <td key={o.cim}>{db(k, o) || ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  const csv = () => {
    if (!ok) return
    const fej = ['Idő', 'Partner', 'Típus', 'Esemény', 'Kód', 'Létszám', 'Végösszeg (Ft)', 'Belépve']
    const sorok = ok.sorok.map((r) =>
      [r.ido, r.partner, r.tipus, r.esemeny, r.kod ?? '', r.letszam ?? '', r.vegosszeg ?? '', r.belepve === null ? '' : r.belepve ? 'igen' : 'nem'].join(';'),
    )
    const url = URL.createObjectURL(new Blob(['\uFEFF' + [fej.join(';'), ...sorok].join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `sidequest-meres-${honap.slice(0, 7)}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="fk-kartya ad-meres">
      <h2 className="fk-szakasz-cim">Mérés: minden beváltás és kattintás</h2>
      <label className="ad-valaszto">
        Hónap:{' '}
        <select value={honap} onChange={(e) => setHonap(e.target.value)}>
          {honapok().map((h) => (
            <option key={h} value={h}>
              {HONAP_NEV.format(new Date(`${h}T00:00:00Z`))}
            </option>
          ))}
        </select>
      </label>
      {hiba ? <p className="fk-szoveg">{hiba}</p> : null}
      {!adat && !hiba ? <p className="fk-szoveg">Betöltés...</p> : null}
      {ok ? (
        <>
          <h3 className="pb-szekcio-cim">Naponta</h3>
          {tabla(
            [...new Set(ok.napok.map((n) => n.nap))],
            (k, o) => ok.napok.find((n) => n.nap === k && n.esemeny === o.esemeny && n.tipus === o.tipus)?.db ?? 0,
            (k) => `${k.slice(5).replace('-', '.')}.`,
          )}
          <h3 className="pb-szekcio-cim">Partnerenként</h3>
          {tabla(
            [...new Set(ok.partnerek.map((n) => n.partner))],
            (k, o) => ok.partnerek.find((n) => n.partner === k && n.esemeny === o.esemeny && n.tipus === o.tipus)?.db ?? 0,
            (k) => PARTNEREK.find((p) => p.slug === k)?.name ?? k,
          )}
          <button type="button" className="fk-gomb-masod ad-csv" onClick={csv} disabled={ok.sorok.length === 0}>
            CSV letöltése (e-mail és név nélkül)
          </button>
        </>
      ) : null}
    </section>
  )
}
