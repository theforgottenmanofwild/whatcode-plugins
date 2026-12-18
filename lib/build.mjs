// Looks at every listed repository and writes the built files. A repository that cannot be used keeps what was
// listed for it before, marked stale, so that one broken plugin never stops the others.
import { readConfig } from './config.mjs'
import { readRecords, writeData } from './data.mjs'
import { Gone, Unavailable } from './github.mjs'
import { parseManifest } from './manifest.mjs'
import { writeReadme } from './readme.mjs'
import { render } from './render.mjs'
import { readLists } from './urls.mjs'
import { latestVersion } from './versions.mjs'

/** The record of one repository as it is now. Throws Gone (also for a bad plugin.json) or Unavailable. */
export async function look(client, slug) {
  const versions = await client.versions(slug)
  const latest = latestVersion(versions)
  let source
  try {
    source = await client.manifest(slug, latest ? latest.tag : null)
  } catch (e) {
    if (e instanceof Gone) throw new Gone(`No plugin.json ${latest ? `at the tag ${latest.tag}` : 'on the default branch'}, or the repository is not public.`)
    throw e
  }
  const { manifest, error } = parseManifest(source)
  if (error) throw new Gone(`plugin.json: ${error}`)
  return { entry: { ...manifest, repo: slug, tag: latest?.tag }, versions }
}

const stale = (record) => ({ ...record, entry: { ...record.entry, stale: true } })

export async function build(root, client, log = () => {}) {
  const config = readConfig(root)
  const { repos, errors } = readLists(root, config)
  errors.forEach((e) => log(e))
  const before = new Map(readRecords(root).map((r) => [r.entry.repo.toLowerCase(), r]))

  const found = []
  for (const slug of repos) {
    const old = before.get(slug.toLowerCase())
    try {
      const record = await look(client, slug)
      if (old && old.entry.id !== record.entry.id) throw new Gone(`It now holds ${record.entry.id} instead of ${old.entry.id}.`)
      found.push({ record, old })
    } catch (e) {
      if (!(e instanceof Gone) && !(e instanceof Unavailable)) throw e
      log(`${slug}: ${e.message}${old ? ' What was listed before is kept.' : ' It is left out.'}`)
      // When GitHub cannot answer, nothing is known about the repository, so nothing about it changes.
      if (old) found.push({ record: e instanceof Gone ? stale(old) : old, old })
    }
  }

  // An id stays with the repository that already has it; between new ones, the one listed first gets it.
  const taken = new Map()
  for (const { record } of [...found.filter((f) => f.old), ...found.filter((f) => !f.old)]) {
    const holder = taken.get(record.entry.id)
    if (holder) log(`${record.entry.repo}: the id ${record.entry.id} belongs to ${holder.entry.repo}. It is left out.`)
    else taken.set(record.entry.id, record)
  }
  const records = [...taken.values()]
  writeData(root, render(records, config))
  writeReadme(root, records, repos)
  return { count: taken.size }
}

/** Writes the files again from what is already listed, dropping repositories that left the lists. No network. */
export function rebuild(root) {
  const config = readConfig(root)
  const { repos } = readLists(root, config)
  const listed = new Set(repos.map((s) => s.toLowerCase()))
  const records = readRecords(root).filter((r) => listed.has(r.entry.repo.toLowerCase()))
  writeData(root, render(records, config))
  writeReadme(root, records, repos)
  return { count: records.length }
}
