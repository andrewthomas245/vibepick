export default function LoadingCard() {
  return (
    <div className="results-loading">
      <div className="loading-card">
        <div className="orbit" aria-hidden="true">
          <span className="orbit-ring" />
          <span className="orbit-core">✦</span>
        </div>
        <h2 data-screen-title>Finding your five…</h2>
        <p>Reading the vibe, trimming the list, checking every title.</p>
        <ul className="load-steps" aria-hidden="true">
          <li>Reading the vibe</li>
          <li>Choosing five candidates</li>
          <li>Verifying with TMDB, Open Library &amp; more</li>
        </ul>
      </div>
    </div>
  )
}
