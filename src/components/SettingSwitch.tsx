import type { ReactNode } from 'react'

/** A native keyboard control with a full-row click target. */
export function SettingSwitch({ label, hint, checked, disabled, onChange, icon }: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  icon?: ReactNode
}) {
  return (
    <label className="setting-switch">
      {icon}
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled}
        onChange={(event) => onChange(event.target.checked)} />
    </label>
  )
}
