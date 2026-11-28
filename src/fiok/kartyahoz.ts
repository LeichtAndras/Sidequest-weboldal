/**
 * A Mai Drop (es mas) gombjarol a partner kartyajahoz: a fooldalon a
 * listaban levo kartyahoz gorget, kinyitja es roviden kiemeli (az App
 * figyeli az esemenyt). Ha a partnernek nincs kartyaja az oldalon, a
 * /drop/ oldalra visz, a drop kartyajahoz.
 */
export const KARTYA_NYITAS = 'sq-kartya-nyit'

export function kartyahozGorget(slug: string, tartalek: string) {
  if (document.getElementById(`partner-${slug}`)) {
    window.dispatchEvent(new CustomEvent(KARTYA_NYITAS, { detail: slug }))
  } else {
    window.location.assign(tartalek)
  }
}
