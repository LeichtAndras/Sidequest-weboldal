/**
 * Minden oldal aljan (src/Oldal.tsx): Impresszum es Adatkezelés link
 * (Ektv. 4. §). Kicsi, a tartalom utan, minden oldalon ugyanott.
 */
export default function JogiLablec() {
  return (
    <footer className="jogi-lablec">
      <a href="/impresszum/">Impresszum</a>
      <span aria-hidden="true">·</span>
      <a href="/adatkezeles/">Adatkezelés</a>
    </footer>
  )
}
