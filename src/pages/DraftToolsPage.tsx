import { History } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { DraftReviewList } from '../components/DraftReviewList'
import { useToolDrafts } from '../hooks/useToolDrafts'

export function DraftToolsPage() {
  const { drafts, loading, error, refresh } = useToolDrafts()
  const [params] = useSearchParams()
  const selected = params.get('draft')
  const shown = selected ? drafts.filter((draft) => draft.id === selected) : drafts

  return (
    <div className="review-page">
      <header className="page-header page-header-compact">
        <div className="page-header-copy">
          <h1 className="page-title">Waiting for you</h1>
          <p className="page-meta">Review what an agent wants to add to your library.</p>
        </div>
        {selected ? <Link className="btn btn-quiet" to="/drafts">All drafts ({drafts.length})</Link> :
          <Link className="btn btn-quiet" to="/activity"><History size={16} aria-hidden /> Activity</Link>}
      </header>
      {error && <div className="warning-card" role="alert">{error} <button className="btn btn-sm" onClick={() => void refresh()}>Retry</button></div>}
      {loading ? <p role="status">Loading drafts…</p> : shown.length ? (
        <section>
          <h2 className="sr-only">Tool drafts</h2>
          <DraftReviewList drafts={shown} disabled={!!error} />
        </section>
      ) : !error && (
        <div className="empty-state" role="status">
          <div>
            <h2>{selected ? 'This draft is no longer pending' : 'No drafts waiting'}</h2>
            <p>New tools proposed by agents will appear here for review.</p>
            <Link className="btn btn-quiet" to={drafts.length ? '/drafts' : '/needs-you'}>
              {drafts.length ? 'Review other drafts' : 'Needs you'}
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
