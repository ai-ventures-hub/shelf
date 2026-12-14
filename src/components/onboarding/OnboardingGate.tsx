import { lazy, Suspense, useState, type ReactNode } from 'react'
import { usePrefs } from '../../hooks/usePrefs'
import type { Completion } from './OnboardingFlow'

const OnboardingFlow = lazy(() =>
  import('./OnboardingFlow').then((module) => ({ default: module.OnboardingFlow })),
)

export function OnboardingGate({ children }: { children: ReactNode }) {
  const { prefs, loading, error, refresh, updatePrefs } = usePrefs()
  const [completion, setCompletion] = useState<Completion | null>(null)
  if (typeof window !== 'undefined' && !window.shelf) return <>{children}</>
  if (loading) return <p role="status">Loading preferences…</p>
  if (prefs.onboardingCompletedVersion) return <>{children}</>
  // Retry the local write without submitting the survey a second time.
  if (error) return (
    <div className="empty-state">
      <div>
        <p role="alert">{error}</p>
        <button className="btn" onClick={() => void (completion ? updatePrefs(completion) : refresh())}>
          {completion ? 'Retry saving preferences' : 'Retry preferences'}
        </button>
      </div>
    </div>
  )
  return (
    <Suspense fallback={<p role="status">Loading welcome…</p>}>
      <OnboardingFlow onComplete={next => {
        setCompletion(next)
        void updatePrefs(next)
      }} />
    </Suspense>
  )
}
