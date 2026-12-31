import { ChevronDown, ChevronUp, Search } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { parseEnvKeyList } from '../../shared/stack-contract'
import { useDesignProfiles } from '../hooks/useDesignProfiles'
import { useLibrary } from '../hooks/useLibrary'
import { useDiscardPrompt, useUnsavedChanges } from '../hooks/useUnsavedChanges'
import { errorText } from '../lib/errorText'
import type { Collection } from '../types'
import { Modal } from './Modal'
import { SettingSwitch } from './SettingSwitch'
import { ToolIcon } from './ToolIcon'

/**
 * Going to another page closes an open "Edit collection", so that asks too.
 * "New collection" stays open above whatever page is showing.
 */
function PageChangeGuard({ dirty, busy }: { dirty: boolean; busy: boolean }) {
  return useUnsavedChanges(dirty, busy).prompt
}

/** Membership and launch requirements are one change, saved only on submit. */
export function CollectionEditor({ collection, onClose, onSaved }: {
  collection?: Collection
  onClose: () => void
  onSaved: (saved: Collection) => void
}) {
  const { tools, collections, saveCollection, loading, loadFailed } = useLibrary()
  const { profiles, error: profileError, refresh } = useDesignProfiles()
  const nameInput = useRef<HTMLInputElement>(null)
  useEffect(() => { nameInput.current?.focus() }, [])
  const [initial] = useState(collection)
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [profile, setProfile] = useState(initial?.designProfileId ?? '')
  const [members, setMembers] = useState(() => initial?.toolIds.filter(id => tools.some(tool => tool.id === id)) ?? [])
  const [ordered, setOrdered] = useState(initial?.stack?.ordered ?? false)
  const [keys, setKeys] = useState<Record<string, string>>(() => Object.fromEntries(
    (initial?.stack?.steps ?? []).map(step => [step.toolId, step.requireEnvKeys?.join(', ') ?? '']),
  ))
  const [launch, setLaunch] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const term = query.trim().toLowerCase()
  const visible = tools.filter(tool => [tool.name, ...tool.tags, ...tool.capabilities]
    .some(value => value.toLowerCase().includes(term)))
  const byId = new Map(tools.map(tool => [tool.id, tool]))
  const changed = initial && collections.find(c => c.id === initial.id)?.updatedAt !== initial.updatedAt
  const unavailable = members.some(id => !byId.has(id))

  const draft = JSON.stringify([name.trim(), description.trim(), profile, ordered, members, members.map(id => (keys[id] ?? '').trim())])
  const [original] = useState(draft)
  const dirty = draft !== original
  const mayDiscard = useDiscardPrompt(dirty, initial
    ? `Your edits to “${initial.name}” have not been saved.`
    : 'This collection has not been created yet.')

  async function dismiss() {
    if (await mayDiscard()) onClose()
  }

  function move(index: number, direction: number) {
    const next = [...members]
    const [id] = next.splice(index, 1)
    next.splice(index + direction, 0, id)
    setMembers(next)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || busy || changed || unavailable || loading || loadFailed) return
    const steps = []
    for (const toolId of members) {
      const text = ordered ? keys[toolId] ?? '' :
        initial?.stack?.steps.find(step => step.toolId === toolId)?.requireEnvKeys?.join(', ') ?? ''
      const requireEnvKeys = parseEnvKeyList(text)
      if (text.split(/[\s,]+/).some(key => key && !requireEnvKeys.includes(key))) {
        setLaunch(true)
        setError(`Check required keys for ${byId.get(toolId)?.name}. Enter up to 40 variable names, without values.`)
        return
      }
      if (requireEnvKeys.length) steps.push({ toolId, requireEnvKeys })
    }
    setBusy(true)
    setError('')
    try {
      const now = new Date().toISOString()
      const saved = await saveCollection({
        ...initial,
        id: initial?.id ?? crypto.randomUUID(),
        createdAt: initial?.createdAt ?? now,
        updatedAt: now,
        name: name.trim(),
        description: description.trim() || undefined,
        designProfileId: profile || undefined,
        toolIds: members,
        // Omission preserves the old contract. Send an object even when clearing it.
        stack: { ordered, steps },
      }, initial?.updatedAt)
      onSaved(saved)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal open busy={busy} onDismiss={() => void dismiss()} aria-labelledby="collection-editor-title"
        className="name-prompt-backdrop collection-backdrop">
        <form className="name-prompt collection-editor" onSubmit={submit}>
          <h2 id="collection-editor-title" className="name-prompt-title">{initial ? 'Edit collection' : 'New collection'}</h2>
          <div className="section-switch" role="group" aria-label="Collection settings">
            <button type="button" aria-pressed={!launch} onClick={() => setLaunch(false)}>Details and tools</button>
            <button type="button" aria-pressed={launch} onClick={() => setLaunch(true)}>Launch order</button>
          </div>
          <div className="collection-fields" key={String(launch)}>
            <fieldset disabled={busy}>
              {!launch ? <>
                <div className="collection-info">
                  <label className="field">
                    <span className="field-label">Collection name</span>
                    <input className="field-input" ref={nameInput} value={name} placeholder="Client tools"
                      onChange={e => setName(e.target.value)} />
                  </label>
                  <label className="field">
                    <span className="field-label">Design profile</span>
                    <select className="field-input" value={profile} onChange={e => setProfile(e.target.value)}>
                      <option value="">Default profile</option>
                      {profiles.map(p => <option key={p.id} value={p.id}>{p.name}{p.isDefault ? ' (default)' : ''}</option>)}
                      {profile && !profiles.some(p => p.id === profile) && <option value={profile}>Missing profile</option>}
                    </select>
                  </label>
                </div>
                {profileError && <div role="alert">{profileError} <button type="button" className="btn btn-sm" onClick={() => void refresh()}>Retry</button></div>}
                <label className="field">
                  <span className="field-label">Description (optional)</span>
                  <input className="field-input" value={description} onChange={e => setDescription(e.target.value)} />
                </label>
                <div className="collection-picker">
                  <div className="library-search">
                    <Search size={15} aria-hidden />
                    <input className="search-input" type="search" aria-label="Search library tools" placeholder="Search library tools"
                      value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} />
                  </div>
                  <span className="field-hint" role="status">{members.length} selected</span>
                </div>
                <div className="collection-options">
                  {visible.map(tool => (
                    <label key={tool.id}>
                      <input type="checkbox" checked={members.includes(tool.id)}
                        onChange={e => setMembers(e.target.checked ? [...members, tool.id] : members.filter(id => id !== tool.id))} />
                      <ToolIcon {...tool} />
                      {tool.name}
                    </label>
                  ))}
                  {!visible.length && <p>{tools.length ? 'No matching tools.' : 'You can add tools once your library has some.'}</p>}
                </div>
              </> : <>
                <SettingSwitch label="Start in order" checked={ordered} onChange={next => {
                    setError('')
                    setOrdered(next)
                  }}
                  hint="Wait for each tool’s port check before starting the next. A missing required key stops the sequence." />
                {!members.length && <p className="field-hint">Select tools in Details and tools to set their launch order.</p>}
                {ordered && members.length > 0 && <>
                  <p className="field-hint">Enter optional environment variable names only. Separate names with commas and keep values out of this list.</p>
                  <ol className="launch-steps">
                    {members.map((id, i) => {
                      const tool = byId.get(id)
                      if (!tool) return null
                      return (
                        <li key={id}>
                          <div className="launch-step-title">
                            <span>{i + 1}. {tool.name}</span>
                            <button type="button" className="btn btn-quiet btn-sm btn-icon" aria-label={`Move ${tool.name} up`}
                              disabled={!i} onClick={() => move(i, -1)}><ChevronUp size={15} aria-hidden /></button>
                            <button type="button" className="btn btn-quiet btn-sm btn-icon" aria-label={`Move ${tool.name} down`}
                              disabled={i === members.length - 1} onClick={() => move(i, 1)}><ChevronDown size={15} aria-hidden /></button>
                          </div>
                          <input className="field-input" placeholder="e.g. IMAGE_FORMAT" spellCheck={false}
                            aria-label={`Env keys required before ${tool.name}`} value={keys[id] ?? ''}
                            onChange={e => {
                              setError('')
                              setKeys({ ...keys, [id]: e.target.value })
                            }} />
                        </li>
                      )
                    })}
                  </ol>
                </>}
              </>}
            </fieldset>
          </div>
          {initial?.origin === 'agent' && <p className="field-hint">Saving makes this collection yours. Agents can no longer edit it.</p>}
          {(changed || unavailable || loadFailed || error) && <p className="form-error" role="alert">
            {loadFailed ? 'The library could not be loaded.' : changed || unavailable ? 'This collection or its tools changed. Reopen the editor to review the latest version.' : error}
          </p>}
          <div className="name-prompt-actions">
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void dismiss()}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={!name.trim() || busy || changed || unavailable || loading || loadFailed}>
              {busy ? 'Saving…' : initial ? 'Save changes' : 'Create collection'}
            </button>
          </div>
        </form>
      </Modal>
      {initial && <PageChangeGuard dirty={dirty} busy={busy} />}
    </>
  )
}
