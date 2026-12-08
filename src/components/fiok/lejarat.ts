const NAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' })
const HETNAP = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', weekday: 'long' })
const ORA = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' })

/** "dec. 5., péntek 23:59" (budapesti ido) */
export function lejaratSzoveg(iso: string): string {
  const d = new Date(iso)
  return `${NAP.format(d)}, ${HETNAP.format(d)} ${ORA.format(d)}`
}
