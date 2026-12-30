import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kindOf, dayKey, pastedImages, addImages, createDeleter, shortUrl } from '../src/client/lib.ts'

test('a note that is only a URL counts as a link', () => {
  assert.equal(kindOf({ type: 'text', text_content: ' https://kopi.example/a ' }), 'link')
  assert.equal(kindOf({ type: 'text', text_content: 'see https://kopi.example' }), 'text')
  assert.equal(kindOf({ type: 'link' }), 'link')
  assert.equal(kindOf({ type: 'image', text_content: 'https://a.example' }), 'image')
})

test('messages group by local calendar day', () => {
  const now = new Date(2026, 11, 31, 9, 0)
  assert.equal(dayKey(new Date(2026, 11, 31, 0, 1), now), 'today')
  assert.equal(dayKey(new Date(2026, 11, 30, 23, 59), now), 'yesterday')
  assert.equal(dayKey(new Date(2026, 11, 20), now), '2026-12-20')
})

test('paste takes images, but leaves a text paste alone', () => {
  const png = { type: 'image/png' } as File
  const pdf = { type: 'application/pdf' } as File
  assert.deepEqual(pastedImages([png, pdf], ''), [png])
  assert.deepEqual(pastedImages([png], 'cells copied from a sheet'), [])
  assert.deepEqual(pastedImages([], 'hello'), [])
})

test('image limits: count, size per file, total', () => {
  const file = (mb: number) => ({ size: mb * 1024 * 1024, type: 'image/png' }) as File
  assert.equal(addImages([], [file(1)]).error, null)
  assert.equal(addImages([], [file(21)]).error, 'fileTooBig')
  assert.equal(addImages([file(19), file(19)], [file(19)]).error, 'totalTooBig')
  const many = addImages(Array.from({ length: 9 }, () => file(1)), [file(1), file(1)])
  assert.equal(many.files.length, 10)
  assert.equal(many.error, 'tooMany')
})

test('a delete is only sent after the delay, and undo cancels it', async () => {
  const sent: string[] = []
  const deleter = createDeleter(async id => { sent.push(id) }, 20)
  deleter.remove('a'); deleter.remove('b')
  assert.deepEqual(sent, [])
  deleter.undo('a')
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.deepEqual(sent, ['b'])
})

test('leaving the page sends what is still waiting', () => {
  const sent: string[] = []
  const deleter = createDeleter(async id => { sent.push(id) }, 10_000)
  deleter.remove('a'); deleter.flush(); deleter.flush()
  assert.deepEqual(sent, ['a'])
})

test('shortens an address for display only', () => {
  assert.equal(shortUrl('https://www.example.com/'), 'example.com')
  assert.equal(shortUrl(' http://youtu.be/abc?t=1 '), 'youtu.be/abc?t=1')
  assert.equal(shortUrl('not an address'), 'not an address')
})
