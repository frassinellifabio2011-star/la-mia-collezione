/** La forma della pagina mentre i dati arrivano: niente schermo vuoto */
export function PageSkeleton({ kind = 'list' }: { kind?: 'list' | 'hero' | 'grid' }) {
  return (
    <div className="page-pad narrow-page skel-page" aria-busy="true" aria-label="Carico…">
      <div className="skel skel-h1" />
      <div className="skel skel-meta" />
      {kind === 'hero' && <div className="skel skel-hero" />}
      {kind === 'grid' ? (
        <div className="skel-grid">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="skel skel-card" style={{ animationDelay: `${i * 60}ms` }} />
          ))}
        </div>
      ) : (
        <div className="skel-rows">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="skel skel-row" style={{ animationDelay: `${i * 80}ms` }} />
          ))}
        </div>
      )}
    </div>
  )
}
