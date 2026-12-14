import { ArrowRight, AudioLines, FileText, Image, Layers, Palette, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAppUpdate } from '../../hooks/useAppUpdate'
import type { OnboardingSubmissionInput, UiPrefs } from '../../types'
import { ShelfMark } from '../ShelfMark'
import { OnboardingStep } from './OnboardingStep'
import { CHOICE_STEPS, TOTAL_STEPS, type ChoiceAnswerKey } from './steps'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
type Answers = Record<ChoiceAnswerKey, string[]>
export type Completion = Pick<UiPrefs, 'onboardingCompletedVersion' | 'uiMode'>

function WelcomeArt() {
  return (
    <div className="welcome-art">
      <div className="welcome-brand"><ShelfMark className="onboarding-mark" />Shelf</div>
      <div className="welcome-shelves" aria-hidden>
        <div><span><SquareTerminal /></span><span><Image /></span><span><AudioLines /></span></div>
        <div><span><Layers /></span><span><Palette /></span><span><FileText /></span></div>
      </div>
      <div>
        <strong>Your local tool library</strong>
        <p>Organize your apps and scripts, launch them together and choose what your agents can use.</p>
      </div>
    </div>
  )
}

export function OnboardingFlow({ onComplete }: { onComplete: (completion: Completion) => void }) {
  const { state } = useAppUpdate()
  const [stepIndex, setStepIndex] = useState(0)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState(false)
  const [answers, setAnswers] = useState<Answers>({ firstShelve: [], persona: [], heardFrom: [], agents: [] })
  const [finishing, setFinishing] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const choiceStep = CHOICE_STEPS[stepIndex - 1]
  const isLast = stepIndex === TOTAL_STEPS - 1

  useEffect(() => {
    document.title = 'Welcome to Shelf'
    headingRef.current?.focus()
  }, [stepIndex])

  async function finish(finalAnswers?: Answers) {
    if (finishing) return
    setFinishing(true)
    let version = state?.currentVersion || 'unknown'
    // Skip survey is local. Only a completed questionnaire goes to the relay.
    if (finalAnswers) {
      const input: OnboardingSubmissionInput = {
        name: name.trim() || undefined,
        email: email.trim().toLowerCase() || undefined,
        answers: {
          firstShelve: finalAnswers.firstShelve[0],
          persona: finalAnswers.persona[0],
          heardFrom: finalAnswers.heardFrom[0],
          agents: finalAnswers.agents,
        },
        skippedContact: !name.trim() && !email.trim(),
      }
      try {
        version = (await window.shelf.submitOnboarding(input)).appVersion
      } catch {
        // Delivery is best-effort and must not prevent local use.
      }
    }
    const simple = finalAnswers?.persona[0] === 'AI-powered builder' ||
      (!finalAnswers?.persona[0] && finalAnswers?.agents.includes('I’m just getting started'))
    onComplete({ onboardingCompletedVersion: version, uiMode: simple ? 'simple' : 'developer' })
  }

  function submitContact(event: FormEvent) {
    event.preventDefault()
    if (email.trim() && !EMAIL_RE.test(email.trim())) {
      setEmailError(true)
      emailRef.current?.focus()
      return
    }
    setStepIndex(1)
  }

  function advance(values: string[]) {
    const next = { ...answers, [choiceStep.answerKey]: values }
    setAnswers(next)
    if (isLast) void finish(next)
    else setStepIndex(stepIndex + 1)
  }

  return (
    <main className="onboarding" aria-label="Welcome to Shelf">
      <div className="onboarding-card">
        <WelcomeArt />
        <section className="welcome-content">
          <div className="onboarding-progress">
            <span aria-live="polite">Step {stepIndex + 1} of {TOTAL_STEPS}</span>
            <button type="button" disabled={finishing} onClick={() => void finish()}
              title="Open Shelf without sending survey responses">Skip survey</button>
          </div>
          <div className="welcome-meter" aria-hidden>
            {Array.from({ length: TOTAL_STEPS }, (_, i) => <span key={i} data-active={i <= stepIndex} />)}
          </div>
          <h1 tabIndex={-1} ref={headingRef}>{choiceStep?.title ?? 'Welcome to Shelf'}</h1>
          {choiceStep ? (
            <OnboardingStep
              step={choiceStep}
              selected={answers[choiceStep.answerKey]}
              isLast={isLast}
              busy={finishing}
              onChange={values => setAnswers({ ...answers, [choiceStep.answerKey]: values })}
              onNext={advance}
              onBack={() => setStepIndex(stepIndex - 1)}
            />
          ) : (
            <form className="onboarding-step" noValidate onSubmit={submitContact}>
              <p className="onboarding-sub">No account required. Answer a few optional questions to set up your workspace, or skip the survey to go straight to your library.</p>
              <label className="field">
                <span className="field-label">Your name <small>Optional</small></span>
                <input className="field-input" autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Email for release notes <small>Optional</small></span>
                <input ref={emailRef} className="field-input" type="email" autoComplete="email" value={email}
                  onChange={e => { setEmail(e.target.value); setEmailError(false) }}
                  aria-invalid={emailError} aria-describedby={emailError ? 'email-error' : undefined} />
                {emailError && <span id="email-error" className="form-error" role="alert">Enter a valid email address or leave it blank.</span>}
              </label>
              <p className="welcome-privacy">Finishing sends your answers, any contact details you include, app version, platform and submission time to shelfmcp.com. Skipping the survey sends nothing.</p>
              <div className="onboarding-actions">
                <button type="button" className="btn btn-quiet" disabled={finishing} onClick={() => {
                  setName('')
                  setEmail('')
                  setEmailError(false)
                  setStepIndex(1)
                }}>Skip contact</button>
                <button type="submit" className="btn btn-primary" disabled={finishing}>Continue <ArrowRight size={16} aria-hidden /></button>
              </div>
            </form>
          )}
        </section>
      </div>
    </main>
  )
}
