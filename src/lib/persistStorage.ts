let requested = false

/**
 * Ask the browser to keep our storage "persistent", so it isn't evicted under
 * storage pressure. Called on the first save rather than on load because
 * Firefox shows a permission prompt, which should follow a user action.
 * (Safari's 7-day cap on script-written storage only spares home-screen apps;
 * this doesn't lift it, which is why backups and "install" still matter.)
 */
export function requestPersistentStorage() {
  if (requested) return
  requested = true
  const storage = (globalThis.navigator as Navigator | undefined)?.storage as StorageManager | undefined
  if (typeof storage?.persist !== 'function') return
  storage
    .persisted()
    .then((already) => (already ? true : storage.persist()))
    .catch(() => {})
}
