// Run by .github/workflows/guard.yml from the main branch. It reads the pull request through GitHub's API and never
// runs anything out of it.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { judge } from '../lib/guard.mjs'
import { openList } from '../lib/urls.mjs'

const { pull_request: pr, repository } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))

if (pr.user.login === repository.owner.login) {
  console.log('Opened by the owner: any file may be changed.')
  process.exit(0)
}

async function api(path, raw = false) {
  const response = await fetch(`https://api.github.com/repos/${path}`, {
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
  })
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`)
  return raw ? response.text() : response.json()
}

const open = `urls/${openList(fileURLToPath(new URL('..', import.meta.url)))}`
const files = await api(`${repository.full_name}/pulls/${pr.number}/files?per_page=100`)
let before = ''
let after = ''
if (files.length === 1 && files[0].filename === open && files[0].status === 'modified') {
  const { merge_base_commit: start } = await api(`${repository.full_name}/compare/${pr.base.sha}...${pr.head.sha}`)
  before = await api(`${repository.full_name}/contents/${open}?ref=${start.sha}`, true)
  after = await api(`${pr.head.repo.full_name}/contents/${open}?ref=${pr.head.sha}`, true)
}
const errors = judge({ files, open, before, after })
for (const e of errors) console.log(e)
if (errors.length) process.exit(1)
console.log('This change is allowed.')
