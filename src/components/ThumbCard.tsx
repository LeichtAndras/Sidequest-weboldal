import { memo, useState } from 'react'
import type { Partner } from '../types'
import { ujPartner } from '../partner'
import kategoriaSzo from '../data/kategoriak.json'
import ThumbDetails from './ThumbDetails'
import KedvezmenyJelveny from './KedvezmenyJelveny'
import { useUjRendszer } from '../fiok/kapcsolo'
import { QrIcon, SpeechIcon, TagIcon } from './Icons'
import { useFomo } from '../fiok/fomo'
import { KartyaFomo } from './fiok/KartyaFomo'
import FizetettCimke from './FizetettCimke'
import { partnerAjandek, useKinalat } from '../fiok/kinalat'
import { FomoPecset } from './fiok/Fomo'

type Props = {
  partner: Partner
  open: boolean
  onToggle: () => void
}

/** A bevaltas modja: harom lehetoseg, mindig ugyanazokkal a szavakkal. */
function bevaltasMod(partner: Partner, uj = false) {
  // Csak regisztracios ajandek (2026-12-11, Magic Rooms): alap kedvezmeny nincs
  if (partner.csakAjandek) return { szoveg: partner.ajandekCimke ?? 'Regisztrációs ajándék', Ikon: TagIcon }
  // Szunetelo ajanlat (pl. Magic Rooms): nincs beváltás
  if (partner.ajanlatSzunetel) return { szoveg: 'Új ajánlat hamarosan', Ikon: TagIcon }
  // Csak dropos hely (pl. Padel King): alap kedvezmeny nincs, a drop a lenyeg
  if (uj && partner.csakDrop) return { szoveg: 'Limitált drop', Ikon: TagIcon }
  // Kozlemenyes hely (Magic Rooms): a regi rendszerben a kod az utalas
  // kozlemenyebe kerul; az uj rendszerben pultnal is beváltós (lent)
  if (partner.kozlemenyKod && !(uj && partner.ujBevaltas === true)) return { szoveg: 'Kód a közleménybe', Ikon: TagIcon }
  // Az uj, fiokos rendszerben ket mod van: pult vagy online kod (a Pixity
  // kodja kozos, nem szemelyes)
  // Elonezetben (?uj=1) a meg ki nem kapcsolt hely a sajat (regi) lepeseit
  // mutatja, ezert a cimkeje is a regi marad
  if (uj && partner.ujBevaltas === true) {
    return partner.redemptionMode === 'online_kod'
      ? { szoveg: 'Online kód', Ikon: TagIcon }
      : { szoveg: 'Beváltás a pultnál', Ikon: TagIcon }
  }
  if (partner.code) return { szoveg: 'Online kuponkód', Ikon: TagIcon }
  if (partner.redeem.includes('QR')) return { szoveg: 'QR a helyszínen', Ikon: QrIcon }
  return { szoveg: 'Mondd: SideQuest', Ikon: SpeechIcon }
}

function vanReszlet(partner: Partner) {
  return Boolean(
    partner.tagline?.trim() ||
      partner.miertJo?.length ||
      partner.description?.trim() ||
      partner.address?.trim() ||
      partner.conditions?.trim() ||
      partner.steps?.some((lepes) => lepes.trim() !== ''),
  )
}

/**
 * Pl. "Sugár Bowling, bowlingpálya Budapesten". Ugyanezt a szoveget hasznalja
 * az og:image:alt is, lasd scripts/generate-partner-pages.mjs.
 */
function kepLeiras(partner: Partner) {
  if (partner.kepAlt) return partner.kepAlt
  const szo = (kategoriaSzo as Record<string, string>)[partner.category] ?? partner.category.toLowerCase()
  return `${partner.name}, ${szo} Budapesten`
}

/** A kisebb valtozat fajlneve: "base-bar.webp" -> "base-bar-640.webp". */
function kisebbKep(fajl: string) {
  return fajl.replace(/\.webp$/, '-640.webp')
}

/**
 * Helyszinkartya. Minden helyre ugyanez a felepites: eles foto a teljes
 * kartyan, alul sotetedo gradient, bal felul kategoria, jobb felul
 * kedvezmeny, alul a nev es egy sorban a bevaltas chip meg a Tobb gomb.
 */
function ThumbCard({ partner, open, onToggle }: Props) {
  const [kepHiba, setKepHiba] = useState(false)

  const lenyithato = vanReszlet(partner)
  const panelId = `reszletek-${partner.slug}`
  const cimke = ujPartner(partner) ? `ÚJ · ${partner.category}` : partner.category
  const uj = useUjRendszer(partner)
  const fomo = useFomo()
  const bevaltas = bevaltasMod(partner, uj)
  const kep = partner.venue && !kepHiba ? `/venues/${partner.venue}` : null

  return (
    <article id={`partner-${partner.slug}`} className="hk-kartya scroll-mt-6">
      <div className="hk-lap">
        {kep ? (
          <img
            className="hk-foto"
            src={kep}
            srcSet={`/venues/${kisebbKep(partner.venue!)} 640w, ${kep} 960w`}
            sizes="(min-width: 768px) 440px, 92vw"
            alt={kepLeiras(partner)}
            width={960}
            height={720}
            // A partner oldalon nyitott kartyahoz gorgetunk: a kepe LCP jelolt, nem lusta
            loading={open ? 'eager' : 'lazy'}
            fetchPriority={open ? 'high' : undefined}
            decoding="async"
            onError={() => setKepHiba(true)}
          />
        ) : null}

        <div className="hk-arnyek" />

        {partner.fizetoPartner ? (
          // Fizeto partner: a kategoria mellett "Fizetett partnerség" (Fttv. melléklet 11.)
          <span className="hk-felso-sor">
            <span className="hk-kategoria">{cimke}</span>
            <FizetettCimke className="hk-fizetett" />
          </span>
        ) : (
          <span className="hk-kategoria">{cimke}</span>
        )}

        <KedvezmenyJelveny partner={partner} />

        {/* FOMO (elonezetben): LIMITÁLT, szalag a kep aljan, ELFOGYOTT pecset */}
        {fomo && uj ? <KartyaFomo partner={partner} /> : null}
        {/* Ajandekos hely (Magic Rooms): elfogyott pecset, de a kartya marad */}
        {partner.csakAjandek ? <AjandekPecset slug={partner.slug} /> : null}

        <div className="hk-also">
          <h3 className="hk-nev">{partner.name}</h3>

          <div className="hk-sor">
            {partner.csakAjandek ? (
              // Ajandekos hely: a cimke es a szabad helyek, az /ajandek/ oldalra visz
              <a className="hk-chip-oszlop hk-ajandek-link" href="/ajandek/">
                <span className="hk-chip">
                  <bevaltas.Ikon className="hk-chip-ikon" />
                  {bevaltas.szoveg}
                </span>
                <AjandekHelyek slug={partner.slug} />
              </a>
            ) : uj && partner.perPersonNote?.trim() ? (
              // A chip alatt a fejenkenti ar (pl. Padel King: "2 500 Ft/főtől")
              <span className="hk-chip-oszlop">
                <span className="hk-chip">
                  <bevaltas.Ikon className="hk-chip-ikon" />
                  {bevaltas.szoveg}
                </span>
                <span className="hk-ar">{partner.perPersonNote.trim()}</span>
              </span>
            ) : (
              <span className="hk-chip">
                <bevaltas.Ikon className="hk-chip-ikon" />
                {bevaltas.szoveg}
              </span>
            )}

            {lenyithato ? (
              <button
                type="button"
                className="tn-kapszula hk-tobb"
                onClick={onToggle}
                aria-expanded={open}
                aria-controls={panelId}
              >
                <span className="tn-gomb-felirat tn-gomb-felirat-sotet" style={{ fontSize: '4cqw' }}>
                  {open ? 'Vissza' : 'Több'}
                </span>
                <svg
                  viewBox="0 0 24 24"
                  width="1em"
                  height="1em"
                  aria-hidden="true"
                  style={{
                    fontSize: '4.4cqw',
                    transform: open ? 'rotate(180deg)' : 'none',
                    transition: 'transform 200ms ease',
                  }}
                >
                  <path
                    d="M12 4v13m0 0 6-6m-6 6-6-6"
                    fill="none"
                    stroke="#0B1B3A"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {lenyithato ? (
        <div id={panelId} inert={!open} className={`tn-panel ${open ? 'tn-panel-nyitva' : ''}`}>
          <div>
            <ThumbDetails partner={partner} />
          </div>
        </div>
      ) : null}
    </article>
  )
}

/** "még 7 hely" / "Elfogyott" (csak a szabad darab, az osszes soha). */
function AjandekHelyek({ slug }: { slug: string }) {
  const a = partnerAjandek(useKinalat(), slug)
  if (!a) return null
  return <span className="hk-ar">{a.szabad > 0 ? `még ${a.szabad} hely` : 'Elfogyott'}</span>
}

function AjandekPecset({ slug }: { slug: string }) {
  const a = partnerAjandek(useKinalat(), slug)
  return a && a.szabad < 1 ? <FomoPecset fajta="elfogyott" /> : null
}

export default memo(ThumbCard)
