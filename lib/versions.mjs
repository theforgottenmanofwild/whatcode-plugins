// Versions as the app orders them (Versions.kt).
import { compare } from './format.mjs'

const SHAPE = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]{1,30}))?(?:\+[0-9A-Za-z.-]{1,30})?$/

export function semver(text) {
  const m = SHAPE.exec(text)
  return m ? { numbers: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? '' } : null
}

export function compareSemver(a, b) {
  for (let i = 0; i < 3; i++) if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] - b.numbers[i]
  if (!a.pre || !b.pre) return (b.pre ? 1 : 0) - (a.pre ? 1 : 0)
  const x = a.pre.split('.')
  const y = b.pre.split('.')
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const n = /^\d+$/.test(x[i])
    const m = /^\d+$/.test(y[i])
    const c = n && m ? Number(x[i]) - Number(y[i]) : n ? -1 : m ? 1 : compare(x[i], y[i])
    if (c) return c
  }
  return x.length - y.length
}

const newestFirst = (a, b) => compareSemver(semver(b.tag), semver(a.tag)) || compare(a.tag, b.tag)

/** Releases and the tags that have no release, newest first; tags that are not versions come after those that are. */
export function mergeVersions(releases, tags) {
  const released = new Set(releases.map((r) => r.tag))
  const all = new Map()
  for (const v of [...releases, ...tags.filter((t) => !released.has(t)).map((tag) => ({ tag }))]) if (!all.has(v.tag)) all.set(v.tag, v)
  const list = [...all.values()]
  return [...list.filter((v) => semver(v.tag)).sort(newestFirst), ...list.filter((v) => !semver(v.tag)).sort((a, b) => compare(a.tag, b.tag))]
}

/** The version an install takes unless another is chosen, or null. */
export function latestVersion(all) {
  const releases = all.filter((v) => v.release)
  const from = releases.length ? releases.filter((v) => !v.prerelease) : all.filter((v) => semver(v.tag)?.pre === '')
  const numbered = from.filter((v) => semver(v.tag)).sort(newestFirst)
  return numbered[0] ?? from[0] ?? null
}
