import type { T } from './i18n.ts'
import { BookmarkIcon, CheckIcon, CopyIcon, RestoreIcon, SelectAllIcon, TagIcon, TrashIcon, XIcon } from './icons.tsx'

export type BulkAction = 'delete' | 'restore' | 'save' | 'unsave' | 'read'
type Props = { t: T; count: number; total: number; trash: boolean; allSaved: boolean; unread: boolean; text: boolean; busy: boolean; onTag: () => void; onAll: () => void; onAction: (action: BulkAction) => void; onCopy: () => void; onClose: () => void }

// One thin row of actions for the chosen cards. On phones it takes the composer's place.
export function SelectBar({ t, count, total, trash, allSaved, unread, text, busy, onTag, onAll, onAction, onCopy, onClose }: Props) {
  const off = busy || !count
  const button = (label: string, icon: preact.ComponentChildren, onClick: () => void, disabled = off, extra = '') =>
    <button type="button" class={`tap${extra}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}>{icon}<span>{label}</span></button>
  return <div class="select-bar rise" role="toolbar" aria-label={t('selectionActions')}>
    <div>
      <button type="button" class="tap" aria-label={t('endSelect')} title={t('endSelect')} onClick={onClose}><XIcon /></button>
      <strong role="status" aria-label={t('selectedN', { n: count })}>{count}<span>{t('selectedN', { n: '' })}</span></strong>
      {button(t('selectAll'), <SelectAllIcon />, onAll, busy || count === total)}
      {trash ? button(t('restore'), <RestoreIcon />, () => onAction('restore')) : <>
        {button(t('tag'), <TagIcon />, onTag)}
        {button(t(allSaved ? 'unsave' : 'saveCard'), <BookmarkIcon />, () => onAction(allSaved ? 'unsave' : 'save'))}
        {button(t('markRead'), <CheckIcon />, () => onAction('read'), off || !unread)}
        {button(t('copy'), <CopyIcon />, onCopy, off || !text)}
        {button(t('remove'), <TrashIcon />, () => onAction('delete'), off, ' danger')}
      </>}
    </div>
  </div>
}
