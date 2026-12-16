// The hand-written lists of repositories, urls/*.txt. Only one spelling of an address is taken, so that the same
// repository cannot be listed twice under two of them.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compare, sizeOf } from './format.mjs'

const ADDRESS = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/

/** `owner/name` for an address as the lists write it, or null. */
export function slugOf(address) {
  const m = ADDRESS.exec(address)
  if (!m || m[2] === '.' || m[2] === '..' || m[2].toLowerCase().endsWith('.git')) return null
  return `${m[1]}/${m[2]}`
}

/** Every listed repository in the order of the files and their lines, and what is wrong with the lists. */
export function readLists(root, config) {
  const folder = join(root, 'urls')
  const repos = []
  const errors = []
  const seen = new Map()
  const names = readdirSync(folder).sort(compare)
  for (const name of names) {
    const where = `urls/${name}`
    if (!name.endsWith('.txt')) {
      errors.push(`${where}: only .txt files belong in urls/.`)
      continue
    }
    const text = readFileSync(join(folder, name), 'utf8')
    if (sizeOf(text) > config.maxFileBytes) errors.push(`${where}: larger than ${config.maxFileBytes} bytes. Start a new file.`)
    let count = 0
    text.split('\n').forEach((raw, i) => {
      const line = raw.trim()
      if (!line || line.startsWith('#')) return
      count++
      const slug = slugOf(line)
      if (!slug) {
        errors.push(`${where}:${i + 1}: not an address like https://github.com/owner/name.`)
        return
      }
      const key = slug.toLowerCase()
      if (seen.has(key)) {
        errors.push(`${where}:${i + 1}: ${slug} is already listed at ${seen.get(key)}.`)
        return
      }
      seen.set(key, `${where}:${i + 1}`)
      repos.push(slug)
    })
    if (count > config.maxFileEntries) errors.push(`${where}: more than ${config.maxFileEntries} addresses. Start a new file.`)
  }
  return { repos, errors }
}

const NUMBERED = /^\d{4}\.txt$/

/** The name of the newest list, the only one that takes new addresses. */
export function openList(root) {
  return readdirSync(join(root, 'urls')).filter((n) => NUMBERED.test(n)).sort(compare).at(-1)
}

/** Starts the next list when the newest one is full. Returns the new file's name, or null. */
export function rollOver(root, config) {
  const name = openList(root)
  const text = readFileSync(join(root, 'urls', name), 'utf8')
  const count = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).length
  if (count < config.maxFileEntries) return null
  const next = `${String(Number(name.slice(0, 4)) + 1).padStart(4, '0')}.txt`
  writeFileSync(join(root, 'urls', next), '# One plugin repository on each line, written as https://github.com/owner/name\n')
  return next
}
