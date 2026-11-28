import { useEffect, useState } from 'react'
import { gorgetesZarolasa } from '../../fiok/gorgetesZar'
import { createPortal } from 'react-dom'
import type { Partner } from '../../types'
import { foglalos } from '../../partner'
import {
  FiokHiba,
  aktivWelcome,
  alapBevaltasa,
  bevaltasKerese,
  useFiok,
  igenylesBevaltasa,
  alapBevaltasaAnonim,
  anonimKerese,
  bevaltasAdatMentese,
  bevaltasElerheto,
  belepesNyitasa,
  type AktivBevaltas,
  type BevaltasExtra,
} from '../../fiok/fiok'
import { extraMentese } from '../../fiok/extraMezo'
import { useExtraMezo } from './ExtraMezo'
import { budapestiNap } from '../../ajanlat/valasztas'
import { alapAjanlat, hataridoNap, keretSzoveg, useKinalat } from '../../fiok/kinalat'
import {
  anonimKepernyo,
  anonimKepernyoMentese,
  belepesNelkulMehet,
  kartyaMutatasa,
  regisztracioBevaltashoz,
  useBevaltasCimbol,
} from '../../fiok/bevaltasKeres'
import { maiQuestSzoveg, useKiemeles } from '../../fiok/kiemeles'
import { tesztKiemeles } from '../../fiok/teszt'
import BevaltasKepernyo from './BevaltasKepernyo'
import RegisztracioSor from './RegisztracioSor'
import { bevalthatoMost, korlatMondat, vanKorlat } from '../../fiok/napkorlat'

import MarkaLogo from './MarkaLogo'
/** 1 = hetfo ... 7 = vasarnap, budapesti ido szerint. */
function maiNap(): number {
  const nap = new Date(`${budapestiNap()}T12:00:00Z`).getUTCDay()
  return nap === 0 ? 7 : nap
}

/**
 * Az alap kedvezmeny gombja a kartya lenyilo reszen, helyszini partnernel.
 * Az igenyles es a beváltás egy lepes: "Beváltom" -> megerosites ->
 * teljes kepernyo. Amint megnyomja, beváltottnak szamit, es levonodik a
 * keretbol.
 *
 *   kijelentkezve: a regisztracios lapot nyitja (az ajandekkal kezd), es
 *                  utana ide jon vissza, nyitott megerosito ablakkal
 *   itt aktiv a welcome ajandeka: azt valtja be (ugyanaz a kepernyo)
 *   5 percen belul: az aktiv beváltás ujranyithato (nem von le ujra)
 *   ma mar bevaltotta (napi limit), ma nem ervenyes, elfogyott: tiltva
 *
 * A gomb csak kenyelmi: hogy mi valthato be, azt a szerver donti el.
 */
export default function BevaltasBlokk({ partner, lepes }: { partner: Partner; lepes?: React.ReactNode }) {
  const fiok = useFiok()
  const kinalat = useKinalat()
  const kiemeles = tesztKiemeles(useKiemeles())
  // 'anonim': az alap kedvezmeny belepes nelkul (ugyanaz a megerosites es kepernyo)
  const [kerdes, setKerdes] = useState<'alap' | 'welcome' | 'anonim' | null>(null)
  const [aktiv, setAktiv] = useState<AktivBevaltas | null>(null)
  const [dolgozik, setDolgozik] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const [, setUtem] = useState(0)
  // Plusz mezo a megerositesben (partners.json extraField: letszam / ar)
  const ex = useExtraMezo(partner, kerdes !== null)

  const alap = alapAjanlat(kinalat, partner.slug)
  const sajat = (fiok.igenylesek ?? []).filter((c) => c.partner_slug === partner.slug && c.tipus === 'alap')
  const welcome = aktivWelcome(fiok.igenylesek, partner.slug)
  // Napkorlatos ajandek (Baltadobalas 50%: csak hetfotol csutortokig, nov. 30.
  // es dec. 3. kozott). Amikor ma nem valthato be, nem foglalja el a gombot:
  // ma a sima kedvezmeny jar, az ajandekrol csak egy megjegyzes szol.
  const wAjanlat = welcome ? (kinalat?.ajanlatok.find((a) => a.id === welcome.offer_id) ?? null) : null
  const wKorlat = wAjanlat && vanKorlat(wAjanlat) ? wAjanlat : null
  const welcomeMa = welcome && (!wKorlat || bevalthatoMost(wKorlat, welcome.lejarat, Date.now()) === 'ok') ? welcome : null
  // Az 5 percen belul megnyitott kepernye ujranyithato: alapnal a kepernyo
  // lejaratig, welcome-nal a beváltás utan 5 percig
  const aktivSor =
    (alap ? sajat.find((c) => c.offer_id === alap.id && Date.parse(c.lejarat) > Date.now()) : undefined) ??
    (fiok.igenylesek ?? []).find(
      (c) =>
        c.tipus === 'welcome' &&
        c.partner_slug === partner.slug &&
        c.bevaltva !== null &&
        Date.parse(c.bevaltva) + 5 * 60 * 1000 > Date.now(),
    )
  const maiDarab = sajat.filter((c) => budapestiNap(Date.parse(c.igenyelve)) === budapestiNap()).length

  // Amig van aktiv beváltás, figyeljuk a lejaratat, hogy a gomb idoben visszavaltson
  useEffect(() => {
    if (!aktivSor) return
    const ido = window.setInterval(() => setUtem((n) => n + 1), 5000)
    return () => window.clearInterval(ido)
  }, [aktivSor])

  // A megerosito ablak alatt ne goroghessen a lap
  useEffect(() => {
    if (!kerdes) return
    // iOS-on is biztos zar, lasd gorgetesZar.ts
    const feloldas = gorgetesZarolasa()
    return () => {
      feloldas()
    }
  }, [kerdes])

  useBevaltasCimbol(partner.slug)

  const belepve = fiok.allapot === 'bent' && fiok.keresztnev !== null
  const betolt =
    !kinalat || (fiok.allapot === 'bent' && (fiok.email === null || (fiok.keresztnev !== null && fiok.igenylesek === null)))
  // Ha ez a hely a mai Mai Quest, a mai kedvezmeny (a szerver is ezt rogziti)
  const szoveg = maiQuestSzoveg(kiemeles, partner.slug, alap?.szoveg ?? partner.discount) ?? alap?.szoveg ?? partner.discount
  const elfogyott = alap !== null && alap.szabad < 1
  const maNem = Boolean(alap?.napok && !alap.napok.includes(maiNap()))
  const napiLimit = Boolean(alap?.napi_limit && maiDarab >= alap.napi_limit)

  // Regisztracio vagy belepes utan (vagy a ?bevaltas=1 cimrol): kinyilik a
  // megerosito ablak. Elobb a welcome ajandek, ha itt van; kulonben az alap,
  // ha ma beváltható. Semmi nem valtodik be, amig a pultnal meg nem nyomja.
  const keres = fiok.bevaltasKeres === partner.slug
  useEffect(() => {
    if (!keres) return
    if (fiok.allapot === 'kint') {
      // Kijelentkezve (pl. a Mai Questrol, regisztracio nelkul): belepes nelkuli beváltás
      bevaltasKerese(null)
      if (kinalat && belepesNelkulMehet(partner.slug, kinalat) && !anonimKepernyo(partner.slug)) {
        if (fiok.bevaltasGorget) kartyaMutatasa(partner.slug)
        setKerdes('anonim')
      }
      return
    }
    if (betolt || !belepve) return
    bevaltasKerese(null)
    if (fiok.bevaltasGorget) kartyaMutatasa(partner.slug)
    if (aktivSor) return
    if (welcomeMa) setKerdes('welcome')
    else if (alap && !elfogyott && !maNem && !napiLimit) setKerdes('alap')
  }, [keres, betolt, belepve, fiok.allapot]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Regisztráció nélkül folytatom" a regisztracios laprol (vagy mar elutasitotta)
  const anonimKeres = fiok.anonimKeres === partner.slug
  useEffect(() => {
    if (!anonimKeres) return
    anonimKerese(null)
    const korabbi = anonimKepernyo(partner.slug)
    if (korabbi) setAktiv(korabbi)
    else {
      setHiba(null)
      setKerdes('anonim')
    }
  }, [anonimKeres]) // eslint-disable-line react-hooks/exhaustive-deps

  if (kinalat && !alap && !welcome && !aktivSor) return null

  // Ahol a szerver nem engedne (a hely nincs bekapcsolva, es nem tesztelo
  // lepett be), ott a Beváltom gomb meg sem jelenik. A fejlesztoi szerveren
  // egy rovid jelzes mutatja, miert.
  // A bemutato "Hogyan" listajanak lepese (a szamot a lista adja)
  const lepesSzoveg =
    partner.bevaltasLepes?.trim() ||
    (foglalos(partner)
      ? 'A helyszínen, fizetés előtt nyomd meg, és mutasd meg a pultnál.'
      : 'A pultnál, fizetés előtt nyomd meg, és mutasd meg a képernyőt.')

  if (!bevaltasElerheto(partner.ujBevaltas, fiok)) {
    if (!import.meta.env.DEV || fiok.allapot === 'ismeretlen') return null
    return (
      <li className="pb-lepes bev-blokk">
        <p className="pb-lepes-szoveg">{lepes ?? lepesSzoveg}</p>
        <p className="bev-elonezet">
          Előnézet: itt a beváltás még nincs élesítve, csak tesztelő fiókkal működik.{' '}
          {fiok.allapot === 'kint' ? (
            <button type="button" className="fiok-szoveggomb" onClick={belepesNyitasa}>
              Belépés
            </button>
          ) : null}
        </p>
      </li>
    )
  }

  /** extra: a megerositesben megadott letszam / vegosszeg (ujranyitasnal nincs). */
  const indit = async (mit: 'alap' | 'welcome' | 'anonim', igenyles?: string, extra?: BevaltasExtra | null) => {
    setDolgozik(true)
    setHiba(null)
    try {
      let kepernyo: AktivBevaltas | null = null
      if (mit === 'welcome' && igenyles) kepernyo = await igenylesBevaltasa(igenyles)
      else if (mit === 'anonim' && alap) kepernyo = (await alapBevaltasaAnonim(alap.id)).kepernyo
      else if (alap) kepernyo = (await alapBevaltasa(alap.id)).kepernyo
      // A plusz adat a kodkepernyon nagyban, es a beváltással egyutt mentodik
      if (kepernyo && extra) {
        kepernyo = { ...kepernyo, extra }
        extraMentese(kepernyo.id, extra)
        void bevaltasAdatMentese(kepernyo.id, extra)
      }
      // Belepes nelkul 5 percig ujranyithato
      if (mit === 'anonim' && kepernyo) anonimKepernyoMentese(partner.slug, kepernyo)
      setKerdes(null)
      setAktiv(kepernyo)
    } catch (h) {
      setHiba(h instanceof FiokHiba ? h.message : 'Nem sikerült a beváltás. Próbáld újra.')
    } finally {
      setDolgozik(false)
    }
  }

  let felirat: string
  let kattintas: () => void = () => {}
  let tiltva = false
  let megjegyzes: string | null = null
  // Kijelentkezve: a koppinthato "Regisztrálj 30 mp alatt..." sor
  let regSor = false
  if (betolt) {
    felirat = 'Betöltés...'
    tiltva = true
  } else if (!belepve && anonimKepernyo(partner.slug)) {
    // Belepes nelkul mar beváltotta, a kepernyo meg el (5 perc)
    felirat = 'Aktív beváltás megnyitása'
    kattintas = () => setAktiv(anonimKepernyo(partner.slug))
  } else if (!belepve) {
    // Ugyanaz a gomb, mint belepve; a regisztracios lap az ajandekkal kezd, de
    // "Regisztráció nélkül folytatom" is van (az alap kedvezmeny mindenkie)
    felirat = 'Beváltom'
    kattintas = () => regisztracioBevaltashoz(partner.slug, kinalat)
    // Alatta a koppinthato regisztracios sor (RegisztracioSor)
    regSor = true
  } else if (aktivSor) {
    felirat = 'Aktív beváltás megnyitása'
    kattintas = () => void indit(aktivSor.tipus === 'welcome' ? 'welcome' : 'alap', aktivSor.id)
  } else if (welcomeMa) {
    // Az ajandek % nem latszik a gomb folott, ezert itt marad
    felirat = `Ajándék beváltása: ${welcomeMa.szoveg}`
    megjegyzes = wKorlat
      ? korlatMondat(wKorlat)
      : `Az üdvözlő ajándékod ${hataridoNap(welcomeMa.lejarat)}-ig váltható be.`
    kattintas = () => {
      setHiba(null)
      setKerdes('welcome')
    }
  } else if (napiLimit) {
    felirat = 'Beváltom'
    tiltva = true
    megjegyzes = 'Ma már beváltottad itt. Holnap újra beválthatod.'
  } else if (maNem) {
    felirat = 'Beváltom'
    tiltva = true
    megjegyzes = 'Ez a kedvezmény ma nem érvényes. Nézd meg a feltételeket.'
  } else {
    felirat = 'Beváltom'
    tiltva = elfogyott
    kattintas = () => {
      setHiba(null)
      setKerdes('alap')
    }
  }

  // Az ajandek ma nem valthato be: a sima kedvezmeny gombja all, ez alatta
  if (belepve && !betolt && !aktivSor && welcome && !welcomeMa && wKorlat) {
    megjegyzes = `Az üdvözlő ajándékod (${welcome.szoveg}) ${korlatMondat(wKorlat, 'csak')} Ma a sima kedvezmény jár.`
  }

  return (
    <li className="pb-lepes bev-blokk">
      <p className="pb-lepes-szoveg">{lepes ?? lepesSzoveg}</p>
      <button type="button" className="tn-kapszula bev-gomb" onClick={kattintas} disabled={tiltva || dolgozik}>
        <span className="tn-gomb-felirat tn-gomb-felirat-sotet bev-gomb-felirat">{felirat}</span>
      </button>

      {alap && kinalat && !welcomeMa && keretSzoveg(alap, kinalat) ? (
        <p className={`bev-keret${elfogyott ? ' bev-keret-elfogyott' : ''}`}>{keretSzoveg(alap, kinalat)}</p>
      ) : null}
      {megjegyzes ? <p className="bev-hatarido">{megjegyzes}</p> : null}
      {regSor ? <RegisztracioSor kinalat={kinalat} /> : null}
      {hiba && !kerdes ? <p className="mozi-hiba">{hiba}</p> : null}

      {kerdes
        ? createPortal(
            <div
              className="fiok-retes"
              role="dialog"
              aria-modal="true"
              aria-label="Beváltás megerősítése"
              onClick={(e) => {
                if (e.target === e.currentTarget && !dolgozik) setKerdes(null)
              }}
            >
              <MarkaLogo />
              <div className="fiok-lap mozi-oldal-panel">
                <div className="tn-panel-belso mozi-panel fiok-lap-belso">
                  <p className="bev-megerosites-cim">Csak a pultnál nyisd meg, 5 percig érvényes.</p>
                  <p className="bev-megerosites-sor">
                    {`${partner.name}: ${kerdes === 'welcome' && welcome ? welcome.szoveg : szoveg} · 1 kód / foglalás`}
                  </p>
                  {ex.mezo}
                  {hiba ? <p className="mozi-hiba">{hiba}</p> : null}
                  <button
                    type="button"
                    className="tn-kapszula mozi-gomb"
                    onClick={() => void indit(kerdes, welcome?.id, ex.extra)}
                    disabled={dolgozik || !ex.mehet}
                  >
                    <span className="tn-gomb-felirat tn-gomb-felirat-sotet">
                      {dolgozik ? 'Pillanat...' : 'A pultnál vagyok, mutasd'}
                    </span>
                  </button>
                  <div className="fiok-masodlagos">
                    <button type="button" className="fiok-szoveggomb" onClick={() => setKerdes(null)} disabled={dolgozik}>
                      Mégsem
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {aktiv ? <BevaltasKepernyo bevaltas={aktiv} onBezar={() => setAktiv(null)} /> : null}
    </li>
  )
}
