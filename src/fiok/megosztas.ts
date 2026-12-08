import { kattintasNaplo } from './kattintas'

/**
 * "Küldd el a haverodnak": a partner oldala (sima link, kod, user ID es
 * kovetoparameter nelkul). Telefonon a rendszer megosztasa, mashol a link
 * vagolapra. Csak a sikeres megosztas naplozodik (kattintas_naplo
 * 'megosztas': partner, gomb, ido, szemelyes adat nelkul).
 *
 * Visszaad: 'megosztva' | 'masolva' | 'megse' | 'hiba'.
 */
export const OLDAL = 'https://sidequestbp.hu'

export function partnerLink(slug: string): string {
  return `${OLDAL}/${encodeURIComponent(slug)}/`
}

/** "Gyere velem: 50% Baltadobálás a SideQuesttel!" (ajanlat nelkul: "Gyere velem: Baltadobálás a SideQuesttel!") */
export function megosztasSzoveg(partner: string, ajanlat: string | null): string {
  return `Gyere velem: ${ajanlat ? `${ajanlat} ` : ''}${partner} a SideQuesttel!`
}

export type MegosztasEredmeny = 'megosztva' | 'masolva' | 'megse' | 'hiba'

function mobil(): boolean {
  return typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

export async function megosztas(slug: string, partner: string, ajanlat: string | null): Promise<MegosztasEredmeny> {
  const url = partnerLink(slug)
  const szoveg = megosztasSzoveg(partner, ajanlat)
  if (mobil() && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: `${partner} a SideQuesttel`, text: szoveg, url })
      kattintasNaplo(slug, 'megosztas')
      return 'megosztva'
    } catch (h) {
      // A user bezarta a megosztast: nem hiba, nem naplozzuk
      if (h instanceof DOMException && h.name === 'AbortError') return 'megse'
      // Mas hiba: tovabb a vagolapra
    }
  }
  try {
    await navigator.clipboard.writeText(`${szoveg} ${url}`)
    kattintasNaplo(slug, 'megosztas')
    return 'masolva'
  } catch {
    return 'hiba'
  }
}
