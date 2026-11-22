import type { Ajanlat } from '../../fiok/kinalat'
import { foglalasMondat, vanKorlat } from '../../fiok/napkorlat'
import { partnerek } from './BevaltasFolyamat'

/**
 * Napkorlatos udvozlo ajandeknal (Baltadobalas 50%) a foglalasi tanacs a
 * hely foglalasi oldalaval es a hely foglalasi tudnivalojaval: "Hétfőtől
 * csütörtökig foglalj időpontot, nov. 30. és dec. 3. között. Online legalább
 * 24 órával előtte foglalj, aznapra telefonon. Időpontfoglalás". Mas
 * ajandeknal semmi.
 */
export default function AjandekFoglalas({ ajanlat, className }: { ajanlat: Ajanlat | null | undefined; className?: string }) {
  if (!ajanlat || !vanKorlat(ajanlat)) return null
  const partner = partnerek.get(ajanlat.partner_slug)
  const url = partner?.bookingUrl
  return (
    <p className={`aj-foglalas${className ? ` ${className}` : ''}`}>
      {foglalasMondat(ajanlat)}
      {partner?.bookingNote ? ` ${partner.bookingNote}` : ''}
      {url ? (
        <>
          {' '}
          <a href={url} target="_blank" rel="noopener noreferrer">
            Időpontfoglalás
          </a>
        </>
      ) : null}
    </p>
  )
}
