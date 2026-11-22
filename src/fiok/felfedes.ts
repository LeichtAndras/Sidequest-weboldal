import { useSyncExternalStore } from 'react'

/**
 * Mely helyeknel fedte fel a latogato a kozos kodot (pl. Pixity SIDEQUEST10)
 * ezen az oldalbetoltesen. A kartya reszletei ebbol tudjak, hogy az also
 * "Időpontfoglalás" gomb mar felesleges: a kod alatt ott a nagy foglalasi gomb.
 */
const felfedett = new Set<string>()
const figyelok = new Set<() => void>()

export function felfedveBeallit(slug: string) {
  if (felfedett.has(slug)) return
  felfedett.add(slug)
  figyelok.forEach((f) => f())
}

export function useFelfedve(slug: string): boolean {
  return useSyncExternalStore(
    (f) => {
      figyelok.add(f)
      return () => figyelok.delete(f)
    },
    () => felfedett.has(slug),
    () => false,
  )
}
