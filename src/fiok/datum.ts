/**
 * Datum pecset szovege, a kiemelt hely es a kasszai kepernyo kozos
 * formaja: "nov. 15. · vasárnap" (a CSS nagybetusit). Budapesti ido.
 */
const HONAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'short' })
const NAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', day: 'numeric' })
const HET_NAPJA = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', weekday: 'long' })

/** "nov. 15." (a honap roviditese ponttal, a nap ponttal). */
export const honapNap = (ido: number) =>
  `${HONAP.format(ido).replace(/\.?$/, '.')} ${NAP.format(ido).replace(/\.?$/, '.')}`

/** "nov. 15. · vasárnap" */
export const napPecset = (ido: number) => `${honapNap(ido)} · ${HET_NAPJA.format(ido)}`

/** A nap szama ponttal, pl. "22." (tobbnapos tartomanyhoz). */
export const napSzam = (ido: number) => NAP.format(ido).replace(/\.?$/, '.')
