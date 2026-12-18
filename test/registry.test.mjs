import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build, rebuild } from '../lib/build.mjs'
import { check } from '../lib/check.mjs'
import { listData } from '../lib/data.mjs'
import { Gone, github, Unavailable } from '../lib/github.mjs'
import { parseManifest } from '../lib/manifest.mjs'
import { readmeProblem } from '../lib/readme.mjs'
import { PERMISSIONS } from '../lib/permissions.mjs'
import { prefixOf, tokenize } from '../lib/tokens.mjs'
import { judge } from '../lib/guard.mjs'
import { openList, rollOver, slugOf } from '../lib/urls.mjs'
import { latestVersion, mergeVersions } from '../lib/versions.mjs'
import { makeSample } from '../scripts/sample.mjs'

const manifest = (id, more = {}) =>
  JSON.stringify({ id, name: `Name of ${id}`, version: '1.0.0', api: 1, main: 'main.js', activation: ['onStartup'], ...more })

function registry(slugs, config = {}) {
  const root = mkdtempSync(join(tmpdir(), 'registry-'))
  mkdirSync(join(root, 'urls'))
  writeFileSync(join(root, 'config.json'), JSON.stringify({ format: 1, maxFileBytes: 262144, maxFileEntries: 300, ...config }))
  list(root, slugs)
  return root
}
const list = (root, slugs) => writeFileSync(join(root, 'urls', '0001.txt'), slugs.map((s) => `https://github.com/${s}\n`).join(''))
const read = (root, path) => JSON.parse(readFileSync(join(root, 'data', path), 'utf8'))
const snapshot = (root) => listData(root).sort().map((p) => [p, readFileSync(join(root, 'data', p), 'utf8')])

/** `repos[slug]` is a manifest text, or an error to throw. */
const client = (repos, tags = ['v1.0.0']) => ({
  async versions(slug) {
    const repo = repos[slug]
    if (repo === undefined) throw new Gone('Not found.')
    if (repo instanceof Error) throw repo
    return tags.map((tag) => ({ tag, release: true }))
  },
  manifest: async (slug) => repos[slug],
})

const repos = { 'a/one': manifest('com.a.one', { tags: ['Todo'] }), 'b/two': manifest('com.b.two', { description: 'Counts words' }) }

test('an empty list builds and passes the check', async () => {
  const root = registry([])
  await build(root, client({}))
  assert.deepEqual(listData(root), ['index.json'])
  assert.deepEqual(await check(root, client({})), [])
})

test('the files hold the plugins, their versions and their words', async () => {
  const root = registry(['a/one', 'b/two'])
  await build(root, client(repos))
  const index = read(root, 'index.json')
  assert.equal(index.format, 1)
  assert.equal(index.count, 2)
  assert.deepEqual(index.entries, [{ file: 'entries/0001.json', first: 'com.a.one', count: 2 }])
  assert.equal(read(root, 'entries/0001.json').plugins[0].tag, 'v1.0.0')
  assert.equal(read(root, 'versions/com.a.one.json').versions[0].tag, 'v1.0.0')
  assert.deepEqual(index.search.prefixes.to, ['search/to-1.json'])
  assert.deepEqual(read(root, 'search/to-1.json').tokens.todo, ['com.a.one'])
})

test('a rebuild with nothing new writes the same bytes, whatever the order of the lists', async () => {
  const root = registry(['a/one', 'b/two'])
  await build(root, client(repos))
  const first = snapshot(root)
  list(root, ['b/two', 'a/one'])
  await build(root, client(repos))
  assert.deepEqual(snapshot(root), first)
  rebuild(root)
  assert.deepEqual(snapshot(root), first)
})

test('files are cut at the limits', async () => {
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`o/p${i}`, manifest(`com.o.p${String(i).padStart(2, '0')}`)]))
  const root = registry(Object.keys(many), { maxFileEntries: 30, maxFileBytes: 4000 })
  await build(root, client(many))
  for (const path of listData(root)) assert.ok(Buffer.byteLength(readFileSync(join(root, 'data', path))) <= 4000, path)
  const index = read(root, 'index.json')
  assert.ok(index.entries.length > 1)
  assert.equal(index.entries.reduce((n, e) => n + e.count, 0), 40)
  const ids = index.search.prefixes.na.flatMap((p) => read(root, p).tokens.name ?? [])
  assert.equal(new Set(ids).size, 40)
})

test('a repository that breaks keeps its last listing, marked stale, and recovers', async () => {
  const root = registry(['a/one', 'b/two'])
  await build(root, client(repos))
  const good = snapshot(root)
  for (const broken of [new Gone('gone'), '{ not json', manifest('com.other.id')]) {
    await build(root, client({ ...repos, 'a/one': broken }))
    const [one, two] = read(root, 'entries/0001.json').plugins
    assert.equal(one.stale, true)
    assert.equal(one.name, 'Name of com.a.one')
    assert.equal(two.stale, undefined)
  }
  await build(root, client(repos))
  assert.deepEqual(snapshot(root), good)
  await build(root, client({ ...repos, 'a/one': new Unavailable('rate limit') }))
  assert.deepEqual(snapshot(root), good, 'no answer changes nothing')
})

test('an id stays with the repository that has it', async () => {
  const root = registry(['b/two'])
  await build(root, client(repos))
  list(root, ['c/copy', 'b/two'])
  await build(root, client({ ...repos, 'c/copy': manifest('com.b.two') }))
  assert.deepEqual(read(root, 'entries/0001.json').plugins.map((p) => p.repo), ['b/two'])
})

test('the check names what is wrong', async () => {
  const root = registry(['a/one'])
  await build(root, client(repos))
  writeFileSync(join(root, 'urls', '0001.txt'), 'https://github.com/a/one\nhttps://github.com/A/One\nhttp://github.com/x/y\nhttps://github.com/no/such\nhttps://github.com/bad/json\n')
  const errors = (await check(root, client({ ...repos, 'bad/json': '{' }))).join('\n')
  for (const word of ['already listed', 'not an address', 'no/such: Not found', 'bad/json: plugin.json']) assert.ok(errors.includes(word), word)

  list(root, ['a/one'])
  assert.deepEqual(await check(root, client({})), [], 'what is already listed is not asked again')
  writeFileSync(join(root, 'data', 'versions', 'com.a.one.json'), '{}')
  writeFileSync(join(root, 'data', 'extra.json'), '{}')
  const stale = (await check(root, client(repos))).join('\n')
  assert.ok(stale.includes('com.a.one.json is out of date') && stale.includes('extra.json is out of date'))
  list(root, [])
  assert.ok((await check(root, client(repos))).join('\n').includes('is not in urls/'))
})

test('the check refuses a hand-written file over the limits', async () => {
  const root = registry(['a/one', 'b/two'], { maxFileEntries: 1 })
  assert.ok((await check(root, client(repos))).join('\n').includes('more than 1 addresses'))
})

test('addresses have one spelling', () => {
  assert.equal(slugOf('https://github.com/Owner/repo.name'), 'Owner/repo.name')
  for (const bad of ['https://github.com/o/r/', 'https://github.com/o/r.git', 'https://github.com/o', 'https://gitlab.com/o/r', 'o/r', 'https://github.com/o/..']) {
    assert.equal(slugOf(bad), null, bad)
  }
})

test('plugin.json is read with the rules of the app', () => {
  const ok = parseManifest(manifest('com.a.b', { permissions: [{ name: 'net.fetch', scope: ['*.example.com'], mode: 'strict', reason: 'x' }] }))
  assert.deepEqual(ok.manifest.permissions, [{ name: 'net.fetch', scope: ['*.example.com'], mode: 'strict', strong: true }])
  const permission = (p) => manifest('com.a.b', { permissions: [{ mode: 'strict', reason: 'x', ...p }] })
  for (const bad of [
    manifest('Bad'),
    manifest('com.a.b', { version: '1' }),
    manifest('com.a.b', { api: 2 }),
    manifest('com.a.b', { main: '../main.js' }),
    manifest('com.a.b', { activation: [] }),
    manifest('com.a.b', { name: 'two\nlines' }),
    permission({ name: 'fs.everything' }),
    permission({ name: 'net.fetch' }),
    permission({ name: 'net.fetch', scope: ['http://x'] }),
    permission({ name: 'ui.keys', scope: 'x' }),
    '[]',
  ]) assert.ok(parseManifest(bad).error, bad)
})

test('the newest full release is the latest version', () => {
  const all = mergeVersions([{ tag: 'v1.0.0', release: true }, { tag: 'v2.0.0-beta', release: true, prerelease: true }], ['v1.0.0', 'v3.0.0', 'junk'])
  assert.deepEqual(all.map((v) => v.tag), ['v3.0.0', 'v2.0.0-beta', 'v1.0.0', 'junk'])
  assert.equal(latestVersion(all).tag, 'v1.0.0')
  assert.equal(latestVersion(mergeVersions([], ['v1.0.0', 'v1.1.0-rc.1'])).tag, 'v1.0.0')
  assert.equal(latestVersion([]), null)
})

test('words are split the way the app splits them', () => {
  assert.deepEqual(tokenize('Todo-Lens: a C++ helper, Überblick 2'), ['todo', 'lens', 'helper', 'überblick'])
})

test('GitHub errors say whether the repository or GitHub is the trouble, and the token goes to the API only', async () => {
  const seen = []
  const answer = (status, body = '[]') => async (url, options) => {
    seen.push([new URL(url).host, options.headers.Authorization])
    return new Response(body, { status })
  }
  await assert.rejects(github({ fetch: answer(404) }).versions('o/r'), Gone)
  await assert.rejects(github({ fetch: answer(403) }).versions('o/r'), Unavailable)
  await assert.rejects(github({ fetch: async () => { throw new Error('offline') } }).versions('o/r'), Unavailable)
  seen.length = 0
  const c = github({ fetch: answer(200), token: 't' })
  await c.versions('o/r')
  await c.manifest('o/r', null)
  assert.deepEqual(seen.map(([host, auth]) => [host, Boolean(auth)]), [['api.github.com', true], ['api.github.com', true], ['raw.githubusercontent.com', false]])
})

const app = fileURLToPath(new URL('../../WhatCode/app/src/main/kotlin/com/whatcode/plugins/PluginPermissions.kt', import.meta.url))
test('the permissions are the ones of the app', { skip: !existsSync(app) && 'the app is not beside this repository' }, () => {
  const found = [...readFileSync(app, 'utf8').matchAll(/PermissionDef\(\s*"([a-z.]+)",\s*"([^"]+)"/g)].map((m) => [m[1], m[2]])
  assert.deepEqual(found, Object.entries(PERMISSIONS).map(([name, def]) => [name, def.title]))
})

const appTests = fileURLToPath(new URL('../../WhatCode/app/src/test/resources/registry/', import.meta.url))
const noApp = !existsSync(appTests) && 'the app is not beside this repository'

test('words are split like the cases the app tests with', { skip: noApp }, () => {
  const cases = JSON.parse(readFileSync(join(appTests, 'tokens.json'), 'utf8'))
  assert.ok(cases.length >= 10)
  for (const { text, tokens, prefixes } of cases) {
    assert.deepEqual(tokenize(text), tokens, `words of ${JSON.stringify(text)}`)
    assert.deepEqual(tokenize(text).map(prefixOf), prefixes, `prefixes of ${JSON.stringify(text)}`)
  }
})

test('the sample the app reads is what the generator writes now', { skip: noApp }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'sample-'))
  await makeSample(root)
  const made = snapshot(root)
  for (const [path, text] of made) {
    assert.equal(readFileSync(join(appTests, 'data', path), 'utf8'), text, `${path} differs. Run: node scripts/sample.mjs ../WhatCode/app/src/test/resources/registry`)
  }
  assert.deepEqual(listData(appTests).sort(), made.map(([path]) => path), 'the app has no file the generator does not write')
})

test('a full list starts the next one, which is then the only open one', () => {
  const root = registry(['a/one'], { maxFileEntries: 2 })
  assert.equal(rollOver(root, { maxFileEntries: 2 }), null)
  list(root, ['a/one', 'a/two'])
  assert.equal(rollOver(root, { maxFileEntries: 2 }), '0002.txt')
  assert.equal(openList(root), '0002.txt')
  assert.equal(rollOver(root, { maxFileEntries: 2 }), null)
})

test('a pull request may only add addresses to the end of the newest list', () => {
  const open = 'urls/0002.txt'
  const before = '# list\nhttps://github.com/a/one\n'
  const files = [{ filename: open, status: 'modified' }]
  const run = (after, more = {}) => judge({ files, open, before, after, ...more })
  assert.deepEqual(run(`${before}https://github.com/a/two\n`), [])
  assert.ok(run('# list\nhttps://github.com/a/two\n').length)
  assert.ok(run(`${before}anything else\n`).length)
  assert.ok(run(before).length)
  assert.ok(run(before, { files: [{ filename: 'urls/0001.txt', status: 'modified' }] }).length)
  assert.ok(run(before, { files: [...files, { filename: 'lib/guard.mjs', status: 'modified' }] }).length)
  assert.ok(run(before, { files: [{ filename: open, status: 'removed' }] }).length)
})

test('the README counts the plugins and shows the last five added, newest first', async () => {
  const many = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`o/p${i}`, manifest(`com.o.p${i}`, { name: `P${i} | [x]` })]))
  const root = registry(Object.keys(many))
  await build(root, client(many))
  const text = () => readFileSync(join(root, 'README.md'), 'utf8')
  assert.ok(text().includes('**7** plugins are registered.'))
  assert.ok(text().includes('## Last 5 added'))
  const rows = text().split('\n').filter((l) => l.includes('](https://github.com/'))
  assert.deepEqual(rows.map((r) => r.match(/\[o\/(p\d)\]/)[1]), ['p6', 'p5', 'p4', 'p3', 'p2'])
  assert.ok(rows[0].includes('P6 \\| \\[x\\]'), 'a name cannot break the table')

  assert.deepEqual(await check(root, client(many)), [])
  writeFileSync(join(root, 'README.md'), `Words of my own.\n\n${text()}\nMore.\n`)
  assert.deepEqual(await check(root, client(many)), [], 'text outside the markers is for people')
  rebuild(root)
  assert.ok(text().startsWith('Words of my own.') && text().endsWith('More.\n'))

  writeFileSync(join(root, 'README.md'), text().replace('**7**', '**8**'))
  assert.ok((await check(root, client(many))).join('\n').includes('README.md is out of date'))
  rebuild(root)
  assert.equal(readmeProblem(root, [], []) !== null, true)
  assert.deepEqual(await check(root, client(many)), [])

  list(root, ['o/p0'])
  rebuild(root)
  assert.ok(text().includes('**1** plugin is registered.'))
})
