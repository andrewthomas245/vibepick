export default function LoadingCard() {
  return (
    <div className="results-loading">
      <div className="loading-card">
        <div className="orbit" aria-hidden="true">
          <span className="orbit-ring" />
          <span className="orbit-core">✦</span>
        </div>
        <h2 data-screen-title>Finding your five…</h2>
      </div>
    </div>
  )
}
