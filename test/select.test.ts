import { test } from 'node:test'
import assert from 'node:assert/strict'
import { between, joinedText } from '../src/client/lib.ts'

test('shift-click takes the range between two cards, in either direction', () => {
  assert.deepEqual(between(['a', 'b', 'c', 'd'], 'b', 'd'), ['b', 'c', 'd'])
  assert.deepEqual(between(['a', 'b', 'c', 'd'], 'd', 'b'), ['b', 'c', 'd'])
  assert.deepEqual(between(['a', 'b'], 'gone', 'b'), ['b'])
})

test('copying several cards gives one line of text or link each, pictures left out', () => {
  assert.equal(joinedText([{ text_content: 'catatan' }, {}, { url: 'https://a.example' }, { text_content: 'Judul tab', url: 'https://b.example' }]),
    'catatan\nhttps://a.example\nJudul tab\nhttps://b.example')
  assert.equal(joinedText([{}, {}]), '')
})
