// The hand-written lists of repositories, urls/*.txt. Only one spelling of an address is taken, so that the same
// repository cannot be listed twice under two of them.
import { readdirSync, readFileSync } from 'node:fs'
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
