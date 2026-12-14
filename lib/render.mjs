// Every built file, from the records alone: the same records always give the same bytes.
//
//   index.json             which files hold what; the only file a phone always reads
//   entries/NNNN.json      the plugins in the order of their ids; the index names the first id of each file
//   versions/<id>.json     one plugin's releases and tags
//   search/<prefix>-N.json the words that start with the same two characters, each with the ids it is in
import { compare, sizeOf, stringify } from './format.mjs'
import { PERMISSIONS } from './permissions.mjs'
import { PREFIX_LENGTH, prefixOf, tokensOf } from './tokens.mjs'

export const FORMAT = 1

/** Cuts `items` into the longest runs, in order, whose file stays within both limits. */
function shard(items, make, config, what) {
  const fits = (part) => part.length <= config.maxFileEntries && sizeOf(stringify(make(part))) <= config.maxFileBytes
  const parts = []
  let start = 0
  while (start < items.length) {
    let low = 1
    let high = Math.min(config.maxFileEntries, items.length - start)
    if (!fits(items.slice(start, start + 1))) throw new Error(`${what}: one entry alone is larger than the limit.`)
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (fits(items.slice(start, start + middle))) low = middle
      else high = middle - 1
    }
    parts.push(items.slice(start, start + low))
    start += low
  }
  return parts
}

const safeName = (prefix) => (/^[a-z0-9]+$/.test(prefix) ? prefix : `x${[...prefix].map((c) => c.codePointAt(0).toString(16)).join('-')}`)

/** A token that is in more plugins than fit one file is cut into several rows, which the reader puts together. */
function rows(token, ids, prefix, config) {
  const fits = (part) => sizeOf(stringify({ format: FORMAT, prefix, tokens: { [token]: part } })) <= config.maxFileBytes
  const out = []
  let part = []
  for (const id of ids) {
    if (part.length && !fits([...part, id])) {
      out.push([token, part])
      part = []
    }
    part.push(id)
  }
  out.push([token, part])
  return out
}

function searchFiles(entries, config, files) {
  const words = new Map()
  for (const entry of entries) {
    for (const token of tokensOf(entry)) {
      if (!words.has(token)) words.set(token, [])
      words.get(token).push(entry.id)
    }
  }
  const prefixes = new Map()
  for (const token of [...words.keys()].sort(compare)) {
    const prefix = prefixOf(token)
    if (!prefixes.has(prefix)) prefixes.set(prefix, [])
    prefixes.get(prefix).push(...rows(token, words.get(token), prefix, config))
  }
  const listed = {}
  for (const [prefix, all] of prefixes) {
    // One file cannot hold two rows of the same token, so such rows start a new run.
    const runs = []
    for (const row of all) {
      const last = runs.at(-1)
      if (!last || last.some(([t]) => t === row[0])) runs.push([row])
      else last.push(row)
    }
    const make = (part) => ({ format: FORMAT, prefix, tokens: Object.fromEntries(part) })
    const parts = runs.flatMap((run) => shard(run, make, config, `search ${prefix}`))
    listed[prefix] = parts.map((part, i) => {
      const path = `search/${safeName(prefix)}-${i + 1}.json`
      files.set(path, stringify(make(part)))
      return path
    })
  }
  return listed
}

/** `records` are `{ entry, versions }`. Returns a Map of path (under data/) to text. */
export function render(records, config) {
  const files = new Map()
  const sorted = [...records].sort((a, b) => compare(a.entry.id, b.entry.id))
  const entries = sorted.map((r) => r.entry)

  const entryFiles = shard(entries, (part) => ({ format: FORMAT, plugins: part }), config, 'entries').map((part, i) => {
    const file = `entries/${String(i + 1).padStart(4, '0')}.json`
    files.set(file, stringify({ format: FORMAT, plugins: part }))
    return { file, first: part[0].id, count: part.length }
  })

  for (const { entry, versions } of sorted) {
    const make = (list) => ({ format: FORMAT, id: entry.id, repo: entry.repo, versions: list })
    // Newest first, so what does not fit is the oldest.
    let kept = versions.slice(0, config.maxFileEntries)
    while (kept.length && sizeOf(stringify(make(kept))) > config.maxFileBytes) kept = kept.slice(0, Math.floor(kept.length * 0.9))
    files.set(`versions/${entry.id}.json`, stringify(make(kept)))
  }

  const index = {
    format: FORMAT,
    count: entries.length,
    entries: entryFiles,
    versions: 'versions/',
    search: { prefixLength: PREFIX_LENGTH, prefixes: searchFiles(entries, config, files) },
    permissions: Object.fromEntries(Object.entries(PERMISSIONS).map(([name, def]) => [name, def.title])),
  }
  files.set('index.json', stringify(index))
  for (const [path, text] of files) {
    if (sizeOf(text) > config.maxFileBytes) throw new Error(`data/${path} would be larger than ${config.maxFileBytes} bytes.`)
  }
  return files
}
