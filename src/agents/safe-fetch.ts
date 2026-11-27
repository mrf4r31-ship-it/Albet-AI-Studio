/**
 * Membungkus implementasi fetch agar pemanggilan default `globalThis.fetch`
 * selalu mempertahankan receiver `globalThis` (mencegah error browser
 * `TypeError: Failed to execute 'fetch' on 'Window': Illegal invocation`).
 */
export function resolveSafeFetch(
  customFetch?: typeof fetch,
): typeof fetch | null {
  const globalFetch =
    typeof globalThis !== "undefined" && typeof globalThis.fetch === "function"
      ? globalThis.fetch
      : null;

  if (typeof customFetch === "function") {
    if (globalFetch && customFetch === globalFetch) {
      return (input, init) => globalThis.fetch(input, init);
    }
    return (input, init) => customFetch(input, init);
  }

  if (globalFetch) {
    return (input, init) => globalThis.fetch(input, init);
  }

  return null;
}
