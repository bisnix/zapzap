// Tagging a card can move it to Saved: which cards, and the setting that turns it off.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newlyTagged, storedAutoSave, saveAutoSave, type Message } from '../src/client/lib.ts'

const card = (id: string, tags: string[] = [], extra: Partial<Message> = {}) =>
  ({ id, tags: tags.map(name => ({ id: name, name })), saved_at: null, trashed_at: null, ...extra }) as Message

test('a card that gained a tag moves, with the tags it gained', () => {
  assert.deepEqual(newlyTagged([card('a', ['old']), card('b')], [card('a', ['old', 'new']), card('b', ['new', 'two'])]),
    [{ id: 'a', tags: ['new'] }, { id: 'b', tags: ['new', 'two'] }])
})

test('cards that gained nothing stay, including ones tagged earlier', () => {
  assert.deepEqual(newlyTagged([card('a', ['old']), card('b', ['old']), card('c')], [card('a', ['old']), card('b'), card('c')]), [])
})

test('saved and trashed cards are left alone', () => {
  const before = [card('a', [], { saved_at: 'x' }), card('b', [], { trashed_at: 'x' })]
  const after = [card('a', ['new'], { saved_at: 'x' }), card('b', ['new'], { trashed_at: 'x' })]
  assert.deepEqual(newlyTagged(before, after), [])
})

test('the setting is on until it is turned off, and survives blocked storage', () => {
  const kept = new Map<string, string>()
  const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) } }
  assert.equal(storedAutoSave(storage), true)
  saveAutoSave(false, storage)
  assert.equal(storedAutoSave(storage), false)
  saveAutoSave(true, storage)
  assert.equal(storedAutoSave(storage), true)
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(storedAutoSave(blocked), true)
  assert.doesNotThrow(() => saveAutoSave(false, blocked))
})
