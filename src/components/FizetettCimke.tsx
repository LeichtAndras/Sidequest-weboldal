/**
 * "Fizetett partnerség" jelolés (Fttv. melléklet 11.): ahol a partner fizet
 * nekunk (partners.json fizetoPartner), illetve fizetett kampanynal
 * (fizetettKampany) a drop oldalon es a Mai Quest helyen is.
 */
export default function FizetettCimke({ className }: { className?: string }) {
  return <span className={`fizetett-cimke${className ? ` ${className}` : ''}`}>Fizetett partnerség</span>
}
