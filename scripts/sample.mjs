// A small registry made by the real generator, which the app's tests read so that the files it reads are the files
// this repository writes. The limits are low on purpose, so that the sample has several files of every kind.
//
//   node scripts/sample.mjs ../WhatCode/app/src/test/resources/registry
//
// writes the sample into the given folder as data/, replacing what is there. A test compares the app's copy with
// what this script makes when the app is beside this repository.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../lib/build.mjs'
import { Gone } from '../lib/github.mjs'
import { mergeVersions } from '../lib/versions.mjs'

export const SAMPLE_LIMITS = { format: 1, maxFileBytes: 2600, maxFileEntries: 3 }

const manifest = (id, name, more = {}) =>
  JSON.stringify({ id, name, version: '1.0.0', api: 1, main: 'main.js', activation: ['onStartup'], ...more })

const permission = (name, scope, mode = 'strict') => ({ name, scope, mode, reason: 'To do its work' })

/** repo -> manifest text, and the releases and tags the repository has. */
const REPOS = {
  'a/todo-lens': {
    manifest: manifest('com.a.todo-lens', 'Todo Lens', {
      version: '1.2.0',
      description: 'Finds TODO comments in the open file',
      author: 'Ana',
      tags: ['todo', 'lint'],
      commands: [{ id: 'todo.list', title: 'List the TODOs' }],
      activation: ['onCommand:todo.list'],
      permissions: [permission('editor.read', 'open'), permission('ui.commands')],
    }),
    releases: [
      { tag: 'v1.2.0', date: '2026-11-20' },
      { tag: 'v1.1.0', date: '2026-10-02' },
      { tag: 'v2.0.0-beta.1', date: '2026-12-01', prerelease: true },
    ],
    tags: ['v1.0.0', 'old-name'],
  },
  'b/word-count': {
    manifest: manifest('com.b.word-count', 'Word Count', {
      description: 'Counts the words of the open file',
      author: 'Ben',
      tags: ['text'],
      permissions: [permission('editor.read', 'active', 'slack'), permission('ui.status')],
    }),
    releases: [{ tag: 'v1.0.0', date: '2026-09-14' }],
  },
  'c/night-theme': {
    manifest: manifest('com.c.night-theme', 'Night Theme', {
      description: 'Dark colours for code, easy on the eyes',
      author: 'Cy',
      tags: ['theme'],
      permissions: [permission('ui.theme')],
    }),
    releases: [{ tag: 'v1.0.0' }],
  },
  'd/git-blame': {
    manifest: manifest('com.d.git-blame', 'Git Blame', {
      description: 'Shows who changed a line',
      author: 'Dee',
      tags: ['git'],
      source: { kind: 'build', build: 'npm run build' },
      permissions: [permission('terminal.run', ['git'])],
    }),
    releases: [],
    tags: ['v0.3.0', 'v0.2.0'],
  },
  'e/todo-board': {
    manifest: manifest('com.e.todo-board', 'Todo Board', {
      description: 'A board of TODO notes for the whole project',
      author: 'Eli',
      tags: ['todo', 'board'],
      permissions: [permission('fs.read', 'project'), permission('net.fetch', ['api.example.com']), permission('ui.panels')],
    }),
    releases: [{ tag: 'v3.1.4', date: '2026-12-10' }, { tag: 'v3.1.3', date: '2026-12-02' }],
  },
  'f/kanji-tools': {
    manifest: manifest('com.f.kanji-tools', '日本語ツール', { description: 'Japanese text tools', author: 'Yuki', tags: ['text'], permissions: [] }),
    releases: [{ tag: 'v1.0.0' }],
  },
  'g/old-helper': {
    manifest: manifest('com.g.old-helper', 'Old Helper', { description: 'A helper whose repository went away', author: 'Gus', tags: ['helper'], permissions: [] }),
    releases: [{ tag: 'v1.0.0' }],
  },
}

const client = (gone = []) => ({
  async versions(slug) {
    if (gone.includes(slug)) throw new Gone('Not found.')
    const { releases = [], tags = [] } = REPOS[slug]
    return mergeVersions(releases.map((r) => ({ tag: r.tag, release: true, prerelease: r.prerelease || undefined, date: r.date })), tags)
  },
  manifest: async (slug) => REPOS[slug].manifest,
})

/** Builds the sample in `root`: its lists, its limits, and data/ with one repository that has gone away, marked stale. */
export async function makeSample(root) {
  mkdirSync(join(root, 'urls'), { recursive: true })
  writeFileSync(join(root, 'config.json'), JSON.stringify(SAMPLE_LIMITS))
  writeFileSync(join(root, 'urls', '0001.txt'), Object.keys(REPOS).map((s) => `https://github.com/${s}\n`).join(''))
  await build(root, client())
  await build(root, client(['g/old-helper']))
}

const [, self, out] = process.argv
if (out && resolve(self) === fileURLToPath(import.meta.url)) {
  const root = mkdtempSync(join(tmpdir(), 'sample-'))
  await makeSample(root)
  const target = join(resolve(out), 'data')
  rmSync(target, { recursive: true, force: true })
  cpSync(join(root, 'data'), target, { recursive: true })
  rmSync(root, { recursive: true })
  console.log(`Wrote ${target}`)
}
