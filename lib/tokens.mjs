// The words a plugin is found by. The app splits what is typed the same way (RegistryText.kt).
export const PREFIX_LENGTH = 2
export const MAX_TOKEN = 30

/** Lower case runs of letters and digits, at least PREFIX_LENGTH and at most MAX_TOKEN characters. */
export function tokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => [...w].slice(0, MAX_TOKEN).join(''))
    .filter((w) => [...w].length >= PREFIX_LENGTH)
}

export const prefixOf = (token) => [...token].slice(0, PREFIX_LENGTH).join('')

export function tokensOf(entry) {
  return new Set([entry.id, entry.name, entry.description, entry.author, entry.repo, ...entry.tags].flatMap(tokenize))
}
