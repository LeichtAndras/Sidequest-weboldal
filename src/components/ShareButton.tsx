import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Partner } from '../types'
import { partnerUrl } from '../site'
import { CheckIcon, ShareIcon } from './Icons'
import { useUjRendszer } from '../fiok/kapcsolo'
import { alapAjanlat, kinalatMost } from '../fiok/kinalat'

type Props = {
  partner: Partner
  className?: string
  /** Az ikon osztalya, ha a gomb sajat meretet hasznal. */
  ikonOsztaly?: string
  /** A felirat becsomagolasa, pl. a kartya stilusu Felirat elembe. */
  felirat?: (szoveg: string) => ReactNode
}

const ALAP_STILUS =
  'mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-accent/60 px-4 py-3 font-semibold text-accent transition active:scale-[0.98]'

export default function ShareButton({ partner, className, ikonOsztaly, felirat }: Props) {
  const [copied, setCopied] = useState(false)
  // Az uj rendszerben a mai kedvezmeny az adatbazisbol (pl. akcioban 25%).
  // Csak a mar betoltott kinalatot olvassuk: a gomb maga nem hiv Supabase-t.
  const uj = useUjRendszer(partner)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function jelezMasolas() {
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 2000)
  }

  function vagolapra(url: string) {
    const mezo = document.createElement('textarea')
    mezo.value = url
    mezo.setAttribute('readonly', '')
    mezo.style.position = 'fixed'
    mezo.style.opacity = '0'
    document.body.appendChild(mezo)
    mezo.select()
    document.execCommand('copy')
    document.body.removeChild(mezo)
  }

  async function megoszt() {
    const url = partnerUrl(partner.slug)
    const most = uj ? kinalatMost() : null
    // A statikus szam (partners.json) az uj rendszerben rossz lehet: ha meg
    // nincs betoltve az adat, % nelkul
    const kedvezmeny = (most ? alapAjanlat(most, partner.slug)?.jelveny : null) ?? (uj ? null : partner.discount)

    if (navigator.share) {
      try {
        await navigator.share({
          title: partner.name,
          text: kedvezmeny ? `${partner.name}: ${kedvezmeny} kedvezmény SideQuest-tel` : `${partner.name}: kedvezmény SideQuest-tel`,
          url,
        })
        return
      } catch (hiba) {
        // A felhasznalo megszakitotta a megosztast, ilyenkor nincs tovabbi teendo.
        if (hiba instanceof Error && hiba.name === 'AbortError') return
      }
    }

    try {
      await navigator.clipboard.writeText(url)
    } catch {
      vagolapra(url)
    }
    jelezMasolas()
  }

  return (
    <button
      type="button"
      onClick={megoszt}
      aria-live="polite"
      className={className ?? ALAP_STILUS}
    >
      {copied ? (
        <CheckIcon className={ikonOsztaly ?? 'h-4 w-4'} />
      ) : (
        <ShareIcon className={ikonOsztaly ?? 'h-4 w-4'} />
      )}
      {felirat ? felirat(copied ? 'Link másolva' : 'Megosztás') : copied ? 'Link másolva' : 'Megosztás'}
    </button>
  )
}
