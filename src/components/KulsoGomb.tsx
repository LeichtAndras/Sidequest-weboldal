/** Masodlagos, korvonalas gomb kulso oldalra (uj lapon), nyillal. */
export default function KulsoGomb({ href, felirat, onClick }: { href: string; felirat: string; onClick?: () => void }) {
  return (
    <a className="pb-masodlagos" href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      <span>{felirat}</span>
      <svg className="pb-masodlagos-ikon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M7 17 17 7M9 7h8v8"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="sr-only"> (új lapon)</span>
    </a>
  )
}
