// The built files on disk.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { validId } from './manifest.mjs'

export function listData(root) {
  const data = join(root, 'data')
  if (!existsSync(data)) return []
  return readdirSync(data, { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory())
    .map((e) => join(e.parentPath, e.name).slice(data.length + 1).replaceAll('\\', '/'))
}

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/** The records the built files hold. What cannot be read is left out. */
export function readRecords(root) {
  const records = []
  const seen = new Set()
  for (const path of listData(root).filter((p) => /^entries\/\d+\.json$/.test(p)).sort()) {
    for (const entry of readJson(join(root, 'data', path))?.plugins ?? []) {
      if (!validId(entry?.id) || typeof entry.repo !== 'string' || !Array.isArray(entry.tags) || seen.has(entry.id)) continue
      seen.add(entry.id)
      records.push({ entry, versions: readJson(join(root, 'data', 'versions', `${entry.id}.json`))?.versions ?? [] })
    }
  }
  return records
}

/** Makes data/ hold exactly `files`, writing only what changed. */
export function writeData(root, files) {
  for (const path of listData(root)) if (!files.has(path)) rmSync(join(root, 'data', path))
  for (const [path, text] of files) {
    const file = join(root, 'data', path)
    if (existsSync(file) && readFileSync(file, 'utf8') === text) continue
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
}
