import { useEffect, useRef, useState } from 'preact/hooks'
import type { Message, Tag } from './lib.ts'
import { MAX_TAG, tagKey, tagName } from '../tag-name.ts'
import type { T } from './i18n.ts'
import { BackIcon, CheckIcon, EditIcon, NextIcon, PlusIcon, TagIcon, TrashIcon, XIcon } from './icons.tsx'

export type TagCount = Tag & { count: number }

/** Every tag with its number of cards: the list of folders. */
export function TagList({ t, tags, search, onOpen, onBack }: { t: T; tags: TagCount[] | null; search: string; onOpen: (tag: Tag) => void; onBack: () => void }) {
  const shown = tags?.filter(tag => tagKey(tag.name).includes(tagKey(search.trim().replace(/^#/, ''))))
  return <>
    <div class="folder-head"><button type="button" class="icon-button tap" aria-label={t('back')} onClick={onBack}><BackIcon /></button><h1>{t('tags')}</h1></div>
    <ul class="tag-list">{shown?.map(tag => <li key={tag.id}>
      <button type="button" class="tap" onClick={() => onOpen(tag)}><TagIcon /><span>{tag.name}</span><small>{tag.count}</small><NextIcon /></button>
    </li>)}</ul>
    {shown && !shown.length && <div class="empty"><strong>{t(tags!.length ? 'nothing' : 'noTags')}</strong>{!tags!.length && t('noTagsHint')}</div>}
  </>
}

/** The head of an open tag: its name, the way back, rename and delete. */
export function TagHead({ t, name, onBack, onRename, onDelete }: { t: T; name: string; onBack: () => void; onRename: (name: string) => Promise<boolean>; onDelete: () => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  async function save(event: Event) {
    event.preventDefault()
    if (draft !== null && tagName(draft) && await onRename(tagName(draft))) setDraft(null)
  }
  return <>
    <div class="folder-head">
      <button type="button" class="icon-button tap" aria-label={t('allTags')} title={t('allTags')} onClick={onBack}><BackIcon /></button>
      {draft === null ? <>
        <h1>{name}</h1>
        <button type="button" class="icon-button tap" aria-label={t('renameTag')} title={t('renameTag')} onClick={() => { setAsking(false); setDraft(name) }}><EditIcon /></button>
        <button type="button" class="icon-button tap" aria-label={t('deleteTag')} title={t('deleteTag')} onClick={() => setAsking(true)}><TrashIcon /></button>
      </> : <form onSubmit={save}>
        <input aria-label={t('renameTag')} value={draft} maxLength={MAX_TAG} ref={input => { if (input && !input.dataset.focused) { input.dataset.focused = 'yes'; input.focus(); input.select() } }}
          onInput={event => setDraft(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Escape') setDraft(null) }} />
        <button type="submit" class="icon-button tap" aria-label={t('save')} disabled={!tagName(draft)}><CheckIcon /></button>
        <button type="button" class="icon-button tap" aria-label={t('cancel')} onClick={() => setDraft(null)}><XIcon /></button>
      </form>}
    </div>
    {asking && <div class="notice warning" role="alert"><span>{t('deleteTagAsk', { name })}</span>
      <button type="button" class="text-button tap" onClick={() => setAsking(false)}>{t('cancel')}</button>
      <button type="button" class="text-button danger tap" onClick={() => { setAsking(false); onDelete() }}>{t('deleteTag')}</button></div>}
  </>
}

/** Ticks tags on one card or many. A tick applies at once; there is nothing to save. */
export function TagPicker({ t, tags, cards, onToggle, onClose }: { t: T; tags: TagCount[] | null; cards: Message[]; onToggle: (name: string, id: string | null, add: boolean) => Promise<void>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  // A native dialog keeps focus inside and closes on Escape.
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    // On touch screens the keyboard would cover the list: it waits for a tap on the field.
    if (window.matchMedia('(pointer: coarse)').matches) element.focus()
    return () => element.close()
  }, [])
  const name = tagName(draft)
  const needle = tagKey(name)
  const shown = tags?.filter(tag => tagKey(tag.name).includes(needle)) ?? []
  const exact = tags?.find(tag => tagKey(tag.name) === needle)
  const have = (id: string) => cards.filter(card => card.tags?.some(tag => tag.id === id)).length
  async function toggle(tagged: string, id: string | null, add: boolean) {
    if (busy) return
    setBusy(true)
    await onToggle(tagged, id, add)
    setBusy(false)
  }
  function submit(event: Event) {
    event.preventDefault()
    if (!name) return
    void toggle(exact?.name ?? name, exact?.id ?? null, !exact || have(exact.id) < cards.length).then(() => setDraft(''))
  }
  return <dialog ref={dialog} tabIndex={-1} class="tag-picker rise" aria-label={t('tags')} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === dialog.current) onClose() }}>
    <div>
      <form onSubmit={submit}>
        <input aria-label={t('findTag')} placeholder={t('findTag')} value={draft} maxLength={MAX_TAG + 1} enterKeyHint="done" onInput={event => setDraft(event.currentTarget.value)} />
        <button type="button" class="icon-button tap" aria-label={t('close')} onClick={onClose}><XIcon /></button>
      </form>
      <ul>
        {shown.map(tag => {
          const count = have(tag.id)
          const state = count === cards.length ? 'true' : count ? 'mixed' : 'false'
          return <li key={tag.id}><button type="button" class="tap" role="checkbox" aria-checked={state} onClick={() => toggle(tag.name, tag.id, state !== 'true')}>
            <span>{tag.name}</span><i>{state === 'true' ? <CheckIcon /> : state === 'mixed' ? '–' : null}</i></button></li>
        })}
        {name && !exact && <li><button type="button" class="tap create" onClick={() => toggle(name, null, true).then(() => setDraft(''))}><PlusIcon /><span>{t('createTag', { name })}</span></button></li>}
      </ul>
      {tags && !tags.length && !name && <p>{t('noTagsHint')}</p>}
    </div>
  </dialog>
}
