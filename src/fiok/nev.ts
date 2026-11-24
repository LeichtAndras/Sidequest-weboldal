/**
 * A nev a kepernyon: minden szo elso betuje nagy, a tobbi kicsi, magyar
 * betukkel is ("ANdris" -> "Andris", "kiss-NAGY éva" -> "Kiss-Nagy Éva").
 * Csak a megjelenites; a tarolt nev nem valtozik.
 */
export function nevFormazas(nev: string): string {
  return nev
    .trim()
    .split(/(\s+|-)/)
    .map((resz) =>
      /^(\s+|-)$/.test(resz) || resz === ''
        ? resz
        : resz.charAt(0).toLocaleUpperCase('hu-HU') + resz.slice(1).toLocaleLowerCase('hu-HU'),
    )
    .join('')
}
