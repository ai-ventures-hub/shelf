import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { ChoiceStep } from './steps'

interface OnboardingStepProps {
  step: ChoiceStep
  selected: string[]
  isLast: boolean
  busy: boolean
  onChange: (values: string[]) => void
  onNext: (values: string[]) => void
  onBack: () => void
}

export function OnboardingStep({ step, selected, isLast, busy, onChange, onNext, onBack }: OnboardingStepProps) {
  function toggle(option: string) {
    if (step.kind === 'single') {
      onChange([option])
      return
    }
    if (option === step.noneOption) {
      onChange(selected.includes(option) ? [] : [option])
      return
    }
    const without = selected.filter(v => v !== option && v !== step.noneOption)
    onChange(selected.includes(option) ? without : [...without, option])
  }

  return (
    <form className="onboarding-step" onSubmit={event => {
      event.preventDefault()
      if (!busy && selected.length) onNext(selected)
    }}>
      <p className="onboarding-sub">{step.kind === 'single' ? 'Choose one answer.' : 'Select all that apply.'}</p>
      <div className="onboarding-options" role={step.kind === 'single' ? 'radiogroup' : 'group'} aria-label={step.title}>
        {step.options.map(option => (
          <label key={option} className="onboarding-option">
            <input type={step.kind === 'single' ? 'radio' : 'checkbox'} name={step.id}
              value={option} checked={selected.includes(option)} disabled={busy} onChange={() => toggle(option)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
      {isLast && <p className="welcome-privacy">Finishing sends your survey to shelfmcp.com. Choose Skip survey above to discard all responses.</p>}
      <div className="onboarding-actions">
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={onBack}><ArrowLeft size={15} aria-hidden /> Back</button>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => onNext([])}>
          {isLast ? 'Skip and finish' : 'Skip'}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !selected.length}>
          {busy ? 'Saving…' : isLast ? 'Finish survey' : 'Continue'} <ArrowRight size={15} aria-hidden />
        </button>
      </div>
    </form>
  )
}
