import FooldalEsemeny, { EsemenyCsik, EsemenyFejlec } from './components/FooldalEsemeny'
import { useEsemenyAtvetel } from './fiok/esemeny'
import { Fragment, useEffect, useMemo, useState } from 'react'
import partnersData from './data/partners.json'
import ThumbCard from './components/ThumbCard'
import MoziKartya from './components/MoziKartya'
import MaiAjanlat from './components/MaiAjanlat'
import BelepesAblak from './components/fiok/BelepesAblak'
import AjandekPopup from './components/fiok/AjandekPopup'
import FejlecSav from './components/fiok/FejlecSav'
import KiemeltHely from './components/fiok/KiemeltHely'
import TesztKepernyo from './components/fiok/TesztKepernyo'
import { useElonezet, useUjRendszer } from './fiok/kapcsolo'
import { beallitas } from './mozi/beallitas'
import CategoryFilter, { ALL } from './components/CategoryFilter'
import Reveal from './components/Reveal'
import RegisztracioCta from './components/fiok/RegisztracioCta'
import Header from './components/Header'
import Milestone from './components/Milestone'
import { InstagramIcon, TikTokIcon } from './components/Icons'
import type { Partner } from './types'
import { slugFromPath } from './site'
import { sorrendSzerint } from './partner'
import { KARTYA_NYITAS } from './fiok/kartyahoz'

const mindenPartner = partnersData as Partner[]
/**
 * A rejtett partner (partners.json "rejtett", pl. Padel King az elesites
 * elott) csak elonezetben (?uj=1 / tesztelo) kerul a listaba. A szuro
 * gombok es a partnerszam a nyilvanos listabol szamol.
 */
const nyersPartnerek = mindenPartner.filter((p) => p.rejtett !== true && p.ajanlatSzunetel !== true)
/**
 * Szunetelo ajanlatu partner (partners.json "ajanlatSzunetel", pl. Magic
 * Rooms): a listakban nincs benne, csak a sajat cimen (/magic-rooms/) kerul
 * a listaba, kinyitva.
 */
const szunetelok = mindenPartner.filter((p) => p.rejtett !== true && p.ajanlatSzunetel === true)

/**
 * A fooldali lista sorrendje fix: a partners.json "sorrend" szama szerint
 * (egy szam atirasaval valtoztathato). Az uj helyek "ÚJ" cimkeje marad, de
 * mar nem ugranak elore.
 */
const partners = [...nyersPartnerek].sort(sorrendSzerint)
const elonezetPartnerek = [...mindenPartner].sort(sorrendSzerint)
const elonezetKategoriak = [...new Set(mindenPartner.map((partner) => partner.category))]

// A szuro gombok sorrendje az eredeti listat koveti, nem az uj partnereket.
const categories = [...new Set(nyersPartnerek.map((partner) => partner.category))]

/**
 * Harom merfoldko, minden harmadik kartya utan. A partnerek szamat nem
 * irjuk be kezzel, mert uj hely felvetelekor konnyu elfelejteni: a
 * listabol olvassuk.
 */
const merfoldkovek = [
  { szam: String(nyersPartnerek.length), szoveg: 'partner Budapesten' },
  {
    szam: 'közel 10 ezer',
    szoveg: 'követő',
    link: 'https://instagram.com/side_quest.bp',
  },
  { szam: '4', szoveg: 'hónap alatt' },
]

/**
 * A cimsorbol indulunk: /magic-rooms/ eseten ez a kartya nyilik ki.
 * Elorenderelesnel nincs bongeszo, ott az utvonalat kivulrol kapjuk, igy a
 * statikus HTML ugyanazt mutatja, amit a bongeszo is kirajzolna.
 */
function partnerACimbol(utvonal?: string) {
  const ut = utvonal ?? (typeof window === 'undefined' ? null : window.location.pathname)
  if (ut === null) return null
  const slug = slugFromPath(ut)
  return partners.find((partner) => partner.slug === slug) ?? szunetelok.find((partner) => partner.slug === slug) ?? null
}

type Props = {
  /** Csak elorenderelesnel adjuk at. A bongeszoben a cimsorbol jon. */
  utvonal?: string
}

export default function App({ utvonal }: Props = {}) {
  const uj = useUjRendszer()
  const [kezdoUt] = useState(() => (typeof window === 'undefined' ? '' : window.location.pathname))
  // Amig az esemeny atveszi a fooldal tetejet (kapcsolo + dec. 19. 18:00-ig).
  // 2026-12-11: csak a fooldalon (/); partner oldalon csak a kep nelkuli csik,
  // igy ott a plakat nem toltodik le.
  const esemenyIdo = useEsemenyAtvetel()
  const fooldalon = slugFromPath(utvonal ?? kezdoUt) === ''
  const atvetel = esemenyIdo && fooldalon
  const esemenyCsik = esemenyIdo && !fooldalon && partnerACimbol(utvonal) !== null
  const elonezet = useElonezet()
  // A betolteskori cim: a cimsor effekt kozben atirhatja ("/"), ezert egyszer megjegyezzuk
  // Szunetelo ajanlatu partner a sajat cimen: a kartyaja bekerul a listaba (sorrend szerint)
  const szunetelo = szunetelok.find((p) => p.slug === slugFromPath(utvonal ?? kezdoUt)) ?? null
  const alapLista = elonezet ? elonezetPartnerek : partners
  const lista = useMemo(
    () => (szunetelo && !alapLista.includes(szunetelo) ? [...alapLista, szunetelo].sort(sorrendSzerint) : alapLista),
    [szunetelo, alapLista],
  )
  const kategoriak = elonezet ? elonezetKategoriak : categories
  const [openPartner, setOpenPartner] = useState<string | null>(
    () => partnerACimbol(utvonal)?.name ?? null,
  )
  const [category, setCategory] = useState(ALL)
  // Megosztott linkrol erkezve odagorgetunk a kartyara.
  useEffect(() => {
    const partner = partnerACimbol()
    if (!partner) return

    // A bongeszo sajat gorgetes visszaallitasa felulirna a mienket.
    const eredetiVisszaallitas = window.history.scrollRestoration
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'

    let megszakit = false
    const megall = () => {
      megszakit = true
    }

    const oda = () => {
      if (megszakit) return
      const elem = document.getElementById(`partner-${partner.slug}`)
      if (!elem) return
      // Nem offsetTop: a beuszo animacio eltolasa miatt az a kartyara nezve nulla lenne.
      // A partner oldali esemeny csik (ha van, rogzitett) ne takarja a kartyat: alatta allunk meg
      const csik = document.querySelector('.ev-csik')?.getBoundingClientRect().bottom ?? null
      const cel = elem.getBoundingClientRect().top + window.scrollY - (csik !== null ? csik + 8 : 16)
      window.scrollTo({ top: Math.max(cel, 0) })
    }

    // Ha a latogato maga gorget vagy erint, tobbet nem mozgatjuk alola az oldalt.
    window.addEventListener('wheel', megall, { passive: true, once: true })
    window.addEventListener('touchstart', megall, { passive: true, once: true })
    window.addEventListener('keydown', megall, { once: true })

    oda()
    window.addEventListener('load', oda)
    // A kepek es a betuk elhelyezkedese utan meg egyszer.
    const idozitok = [window.setTimeout(oda, 120), window.setTimeout(oda, 600)]

    return () => {
      window.removeEventListener('load', oda)
      window.removeEventListener('wheel', megall)
      window.removeEventListener('touchstart', megall)
      window.removeEventListener('keydown', megall)
      idozitok.forEach(window.clearTimeout)
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = eredetiVisszaallitas
      }
    }
  }, [])

  // Rejtett partner cimen (pl. /padel-king-savoya/) elonezetben a kartyaja
  // nyilik ki, amint kiderult, hogy elonezet van (az eles oldalon a tesztelo
  // ellenorzese utan)
  useEffect(() => {
    if (!elonezet) return
    const slug = slugFromPath(kezdoUt)
    const rejtett = elonezetPartnerek.find((p) => p.slug === slug && p.rejtett === true)
    if (!rejtett) return
    setOpenPartner(rejtett.name)
    // Mint a megosztott linknel: tobbszor odagorgetunk (a kepek betoltese utan
    // is), amig a latogato maga nem gorget
    let megszakit = false
    const megall = () => {
      megszakit = true
    }
    const oda = () => {
      if (megszakit) return
      const elem = document.getElementById(`partner-${rejtett.slug}`)
      if (elem) window.scrollTo({ top: Math.max(elem.getBoundingClientRect().top + window.scrollY - 16, 0) })
    }
    window.addEventListener('wheel', megall, { passive: true, once: true })
    window.addEventListener('touchstart', megall, { passive: true, once: true })
    const idozitok = [150, 600, 1200].map((ms) => window.setTimeout(oda, ms))
    return () => {
      idozitok.forEach(window.clearTimeout)
      window.removeEventListener('wheel', megall)
      window.removeEventListener('touchstart', megall)
    }
  }, [elonezet, kezdoUt])

  // A Mai Drop gombjarol: a partner kartyaja kinyilik, odagorgetunk, es roviden kiemeljuk
  useEffect(() => {
    const nyit = (e: Event) => {
      const slug = (e as CustomEvent<string>).detail
      const partner = lista.find((p) => p.slug === slug)
      if (!partner) return
      setCategory(ALL)
      setOpenPartner(partner.name)
      window.setTimeout(() => {
        const elem = document.getElementById(`partner-${slug}`)
        if (!elem) return
        const keves = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        // A rogzitett fejlec sav ala
        window.scrollTo({ top: Math.max(elem.getBoundingClientRect().top + window.scrollY - 64, 0), behavior: keves ? 'auto' : 'smooth' })
        elem.classList.remove('hk-kiemelve')
        void elem.offsetWidth
        elem.classList.add('hk-kiemelve')
        window.setTimeout(() => elem.classList.remove('hk-kiemelve'), 2200)
      }, 80)
    }
    window.addEventListener(KARTYA_NYITAS, nyit)
    return () => window.removeEventListener(KARTYA_NYITAS, nyit)
  }, [lista])

  // A cimsor koveti a nyitott kartyat. replaceState, igy nem ugrik az oldal.
  useEffect(() => {
    const partner = lista.find((item) => item.name === openPartner)
    const utvonal = partner ? `/${partner.slug}/` : '/'
    if (window.location.pathname !== utvonal) {
      window.history.replaceState(null, '', utvonal)
    }
  }, [openPartner, lista])

  const visible = useMemo(
    () => (category === ALL ? lista : lista.filter((partner) => partner.category === category)),
    [category, lista],
  )

  // Kartyankent egy allando fuggveny, kulonben minden allapotvaltozas utan
  // ujrarajzolodna az osszes kartya.
  const valtok = useMemo(
    () =>
      new Map(
        elonezetPartnerek.map((partner) => [
          partner.name,
          () => setOpenPartner((jelenlegi) => (jelenlegi === partner.name ? null : partner.name)),
        ]),
      ),
    [],
  )

  function selectCategory(next: string) {
    setCategory(next)
    setOpenPartner(null)
  }

  return (
    <div className="relative min-h-dvh">
      <div className="oldal-hatter" />
      {/* Drop es fiok sav a hero folott, rogzitve (csak az uj rendszerben) */}
      {/* A sav a kis logo helyet figyeli: valtaskor ujraindul */}
      {uj ? <FejlecSav key={atvetel ? 'esemeny' : 'alap'} /> : null}
      {atvetel ? <EsemenyFejlec /> : <Header />}
      {esemenyCsik ? <EsemenyCsik /> : null}

      {/* A kartyas resz. Nincs sajat z-index, hogy a hero csoppjei rala loghassanak. */}
      <div className="tartalom-szakasz">
        <div className="tartalom-arnyek" />
        <div className="tartalom-belso relative z-10 mx-auto w-full max-w-[480px] px-5 pb-12 md:max-w-[1120px]">
          {/* A vetites a movie-vote.json "aktiv" kapcsolojan mulik */}
          {beallitas.aktiv ? <MoziKartya /> : null}

          {/* Az uj rendszerben kiemelt hely (kiemelt drop, elo drop vagy Mai Quest extraval),
              a regiben a Mai Quest kartya */}
          {/* Az esemeny atveszi a tetejet (kapcsolo: src/data/esemeny-outfitverseny.json fooldalBlokk) */}
          {atvetel ? <FooldalEsemeny /> : null}
          {uj ? <KiemeltHely /> : <MaiAjanlat />}

          <nav aria-label="Kategóriák" className="relative z-20 mt-10">
            <CategoryFilter categories={kategoriak} active={category} onSelect={selectCategory} />
          </nav>

          {/* Asztalon harom oszlop: a harom kartyas blokkok igy egy-egy teljes sort adnak */}
          <main key={category} className="mt-4 flex flex-col gap-6 md:grid md:grid-cols-3 md:gap-7">
            {visible.map((partner, index) => {
              const merfoldko =
                category === ALL && (index + 1) % 3 === 0 ? merfoldkovek[(index + 1) / 3 - 1] : null

              return (
                <Fragment key={partner.name}>
                  <Reveal>
                      <ThumbCard
                        partner={partner}
                        open={openPartner === partner.name}
                        onToggle={valtok.get(partner.name)!}
                      />
                    </Reveal>

                  {merfoldko ? (
                    <div className="md:col-span-3">
                      <Milestone szam={merfoldko.szam} szoveg={merfoldko.szoveg} link={merfoldko.link} />
                    </div>
                  ) : null}
                </Fragment>
              )
            })}
          </main>

          <section className="kartya mt-12 p-5">
            <h2 className="font-display text-[1.5rem] leading-tight text-cream">Kik vagyunk?</h2>
            <p className="mt-2.5 text-[0.92rem] leading-relaxed text-cream/70">
              Budapesti diákok vagyunk. Nekünk is az volt, hogy "menjünk valahova", aztán "jó, de
              mennyibe kerül", aztán "akkor inkább nem". Most már nem így megy: végigjárjuk a várost,
              és kedvezményt szerzünk oda, ahova amúgy is mennél.
            </p>
          </section>

          {/* A regi Tally feliratkozas (components/Subscribe.tsx) helyett */}
          <RegisztracioCta />

          <footer className="mt-12 text-center">
            <p className="falon-szoveg text-[0.95rem] leading-snug text-cream/80">
              Új helyek folyamatosan. Kövess minket, hogy elsőként tudd.
            </p>

            <div className="mt-5 flex gap-3">
              <a
                href="https://instagram.com/side_quest.bp"
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A]/80 px-4 py-3 text-[0.85rem] font-semibold text-cream transition active:scale-[0.98]"
              >
                <InstagramIcon className="h-5 w-5" />
                Instagram
              </a>
              <a
                href="https://tiktok.com/@side_quest.bp"
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A]/80 px-4 py-3 text-[0.85rem] font-semibold text-cream transition active:scale-[0.98]"
              >
                <TikTokIcon className="h-5 w-5" />
                TikTok
              </a>
            </div>

            <p className="falon-szoveg mt-9 text-[0.75rem] text-cream/70">Frissítve: 2026. szeptember</p>
          </footer>
        </div>
      </div>
      {uj ? <BelepesAblak /> : null}
      {uj ? <AjandekPopup /> : null}
      {/* Csak a fejlesztoi szerveren: a kasszai kepernyo kitalalt adattal (?kepernyo=...) */}
      {import.meta.env.DEV && uj ? <TesztKepernyo /> : null}
    </div>
  )
}
