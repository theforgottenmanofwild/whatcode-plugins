// README.md keeps a count of the registered plugins and the five that were added last. Only the part between the two
// markers is written here; everything else in the file is for people to edit. No dates: the same records and lists
// always give the same bytes, so a rebuild with nothing new commits nothing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const START = '<!-- registry:start -->'
export const END = '<!-- registry:end -->'
export const RECENT = 5

const HEAD = `# WhatCode plugins

The list of plugins that WhatCode can find and install. Each one is a public GitHub repository with a \`plugin.json\`.
To list yours, see [CONTRIBUTING.md](CONTRIBUTING.md).

`

const escape = (text) => String(text).replace(/[\\`*_{}[\]<>()#+!|~]/g, '\\$&').replace(/[\r\n]+/g, ' ')

/** The text between the markers. `records` are what is listed; `order` is every listed `owner/name`, oldest first. */
export function section(records, order) {
  const byRepo = new Map(records.map((r) => [r.entry.repo.toLowerCase(), r.entry]))
  const added = order.map((slug) => byRepo.get(slug.toLowerCase())).filter(Boolean)
  const count = added.length
  const lines = [`**${count}** ${count === 1 ? 'plugin is' : 'plugins are'} registered.`, '']
  if (count) {
    lines.push(`## Last ${RECENT} added`, '', '| Plugin | Version | Author | Repository |', '| --- | --- | --- | --- |')
    for (const e of added.slice(-RECENT).reverse()) {
      const name = e.stale ? `${escape(e.name)} (unavailable)` : escape(e.name)
      lines.push(`| ${name} | ${escape(e.version)} | ${escape(e.author || '-')} | [${escape(e.repo)}](https://github.com/${e.repo}) |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

const readme = (root) => join(root, 'README.md')

/** `text` with the part between the markers replaced by `body`, or null when the markers are not both there. */
function replace(text, body) {
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  if (start < 0 || end < start) return null
  return `${text.slice(0, start + START.length)}\n${body}${text.slice(end)}`
}

/** Makes the part between the markers right, starting a README when there is none. */
export function writeReadme(root, records, order) {
  const body = section(records, order)
  const file = readme(root)
  const old = existsSync(file) ? readFileSync(file, 'utf8') : null
  const text =
    old === null
      ? `${HEAD}${START}\n${body}${END}\n`
      : (replace(old, body) ?? `${old.replace(/\n*$/, '\n\n')}${START}\n${body}${END}\n`)
  if (text !== old) writeFileSync(file, text)
}

/** Why README.md is not as the records and lists say, or null. */
export function readmeProblem(root, records, order) {
  const fix = 'Run: node scripts/build.mjs --offline'
  const file = readme(root)
  if (!existsSync(file)) return `README.md is missing. ${fix}`
  const old = readFileSync(file, 'utf8')
  const wanted = replace(old, section(records, order))
  if (wanted === null) return `README.md has lost the ${START} and ${END} lines. ${fix}`
  return wanted === old ? null : `README.md is out of date or was edited by hand between its marker lines. ${fix}`
}
