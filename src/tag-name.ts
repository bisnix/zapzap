export const MAX_TAG = 40

/** A tag's name as written, tidied; '' when it is not a usable name. Shared by the Worker and the app. */
export function tagName(value: unknown) {
  if (typeof value !== 'string') return ''
  const name = value.normalize('NFC').replace(/^[#\s]+/, '').replace(/\s+/g, ' ').trim()
  return name.length <= MAX_TAG ? name : ''
}
export const tagKey = (name: string) => name.toLocaleLowerCase('en')
