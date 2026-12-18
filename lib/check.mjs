// What a pull request or a push must pass. A repository that is already listed in data/ is not asked again: if it
// breaks later, the build marks it stale, and that must not stop other people's changes. A new one must work.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { look } from './build.mjs'
import { readConfig } from './config.mjs'
import { listData, readRecords } from './data.mjs'
import { Gone, Unavailable } from './github.mjs'
import { readmeProblem } from './readme.mjs'
import { render } from './render.mjs'
import { readLists } from './urls.mjs'

export async function check(root, client) {
  let config
  try {
    config = readConfig(root)
  } catch (e) {
    return [e.message]
  }
  const { repos, errors } = readLists(root, config)
  const listed = new Set(repos.map((s) => s.toLowerCase()))
  const records = readRecords(root)

  const onDisk = listData(root)
  for (const path of onDisk) {
    if (statSync(join(root, 'data', path)).size > config.maxFileBytes) errors.push(`data/${path} is larger than ${config.maxFileBytes} bytes.`)
  }
  for (const r of records) {
    if (!listed.has(r.entry.repo.toLowerCase())) errors.push(`data/ still lists ${r.entry.repo}, which is not in urls/. Run: node scripts/build.mjs --offline`)
  }
  try {
    const wanted = render(records, config)
    const differs = [...wanted].filter(([path, text]) => !onDisk.includes(path) || readFileSync(join(root, 'data', path), 'utf8') !== text).map(([path]) => path)
    for (const path of [...differs, ...onDisk.filter((p) => !wanted.has(p))]) {
      errors.push(`data/${path} is out of date or was edited by hand. Run: node scripts/build.mjs --offline`)
    }
  } catch (e) {
    errors.push(e.message)
  }

  const listedRecords = records.filter((r) => listed.has(r.entry.repo.toLowerCase()))
  const readme = readmeProblem(root, listedRecords, repos)
  if (readme) errors.push(readme)

  const known = new Set(records.map((r) => r.entry.repo.toLowerCase()))
  const ids = new Map(records.map((r) => [r.entry.id, r.entry.repo]))
  for (const slug of repos.filter((s) => !known.has(s.toLowerCase()))) {
    try {
      const { entry } = await look(client, slug)
      if (ids.has(entry.id)) errors.push(`${slug}: the id ${entry.id} already belongs to ${ids.get(entry.id)}.`)
      else ids.set(entry.id, slug)
    } catch (e) {
      if (!(e instanceof Gone) && !(e instanceof Unavailable)) throw e
      errors.push(`${slug}: ${e.message}`)
    }
  }
  return errors
}
