import { describe, expect, it } from 'vitest'
import { CHECK_STATE, CHECK_WORDS, MISSING_VALUE, checkName, checkSentences } from './checkWords'

describe('the checks in words', () => {
  it('names Vero\'s checks, and others readably', () => {
    expect(checkName('sign-in-keys')).toBe('Sign-in keys')
    expect(checkName('folder-export')).toBe('Folder export')
  })
  it('has a word for every state', () => {
    expect(Object.keys(CHECK_STATE)).toEqual(['WORKING', 'HAVING_PROBLEMS', 'DOWN'])
  })
  // Task 0126: the server sends a code and its values; the words are picked here.
  it('picks the words by code and fills in the server\'s values', () => {
    expect(checkSentences('MON_DISK_ALMOST_FULL', { path: '/srv/vero/files', location: 'documents', used: '91', warnAt: '85' })).toEqual({
      cause: 'The disk of /srv/vero/files (documents) is 91% full (warning at 85%).',
      fix: 'Free space on the disk, or move the folder to a larger one, before it is full.',
    })
    expect(checkSentences('SDV-SYS-018', { count: '4' }).cause).toBe('Requests answered busy in the last hour: 4.')
  })
  it('says a value it wasn\'t given is not known, never guesses it', () => {
    expect(checkSentences('SDV-SYS-018', {}).cause).toBe(`Requests answered busy in the last hour: ${MISSING_VALUE}.`)
    expect(checkSentences('SDV-SYS-018', null).cause).toBe(`Requests answered busy in the last hour: ${MISSING_VALUE}.`)
    expect(checkSentences('SDV-SYS-018', { count: ' ' }).cause).toContain(MISSING_VALUE)
  })
  it('says when it has no words for a code', () => {
    expect(checkSentences('MON_SOMETHING_NEW', { x: '1' })).toEqual({ cause: 'Vero has no words for this code yet.', fix: 'Look the code up in the install guide.' })
  })
  it('keeps each entry on one line, as the backend test reads it', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(path: URL, encoding: 'utf8'): string }
    const text = fs.readFileSync(new URL('./checkWords.ts', import.meta.url), 'utf8')
    for (const code of Object.keys(CHECK_WORDS)) expect(text).toMatch(new RegExp(`^  '?${code}'?: \\{ cause: \`[^\`\\n]*\`, fix: \`[^\`\\n]*\` \\},$`, 'm'))
  })
})
