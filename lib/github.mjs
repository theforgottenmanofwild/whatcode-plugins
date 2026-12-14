// What is read from GitHub about a listed repository. The token is only ever sent to api.github.com.
import { MAX_MANIFEST_BYTES } from './manifest.mjs'
import { mergeVersions } from './versions.mjs'

const MAX_LIST_BYTES = 2_000_000
const PAGE = 100
const MAX_PAGES = 5

/** The repository, or what was asked of it, is not there. */
export class Gone extends Error {}
/** GitHub could not answer for now, which says nothing about the repository. */
export class Unavailable extends Error {}

const goodTag = (t) =>
  typeof t === 'string' && t.length > 0 && t.length <= 100 && !/[\u0000-\u0020\u007f]/.test(t) && t.split('/').every((s) => s && s !== '.' && s !== '..')

async function read(response, maxBytes) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.length
    if (size > maxBytes) throw new Gone('The answer is too large.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function github({ fetch = globalThis.fetch, token = '' } = {}) {
  async function get(url, maxBytes, api) {
    const headers = { 'User-Agent': 'whatcode-plugins' }
    if (api) headers.Accept = 'application/vnd.github+json'
    if (api && token) headers.Authorization = `Bearer ${token}`
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
      if (response.status === 404 || response.status === 451) throw new Gone('Not found. Is the repository public?')
      if (!response.ok) throw new Unavailable(`GitHub answered with error ${response.status}.`)
      return await read(response, maxBytes)
    } catch (e) {
      if (e instanceof Gone || e instanceof Unavailable) throw e
      throw new Unavailable(`GitHub could not be reached (${e.message}).`)
    }
  }

  async function pages(path) {
    const all = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const body = await get(`https://api.github.com/repos/${path}?per_page=${PAGE}&page=${page}`, MAX_LIST_BYTES, true)
      let found
      try {
        found = JSON.parse(body)
      } catch {
        found = null
      }
      if (!Array.isArray(found)) throw new Unavailable('GitHub sent an unreadable answer.')
      all.push(...found.filter((x) => x && typeof x === 'object'))
      if (found.length < PAGE) break
    }
    return all
  }

  return {
    /** The releases and tags of `owner/name`, newest first. */
    async versions(slug) {
      const releases = (await pages(`${slug}/releases`))
        .filter((r) => r.draft !== true && goodTag(r.tag_name))
        .map((r) => ({
          tag: r.tag_name,
          release: true,
          prerelease: r.prerelease === true || undefined,
          date: /^\d{4}-\d{2}-\d{2}/.test(r.published_at ?? '') ? r.published_at.slice(0, 10) : undefined,
        }))
      const tags = (await pages(`${slug}/tags`)).map((t) => t.name).filter(goodTag)
      return mergeVersions(releases, tags)
    },

    /** The text of plugin.json at a tag, or on the default branch when `ref` is null. */
    manifest(slug, ref) {
      const at = ref === null ? 'HEAD' : `refs/tags/${ref.split('/').map(encodeURIComponent).join('/')}`
      return get(`https://raw.githubusercontent.com/${slug}/${at}/plugin.json`, MAX_MANIFEST_BYTES, false)
    },
  }
}
