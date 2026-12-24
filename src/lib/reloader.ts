/**
 * Agrupa recargas: mientras una esta en curso, las siguientes se acumulan y se
 * ejecutan una sola vez al terminar, con la union de lo que pidieron.
 */
export function createReloader<S extends string>(run: (scopes: Set<S>) => Promise<void>) {
  let pending = new Set<S>()
  let next: Promise<void> | null = null
  let current: Promise<void> = Promise.resolve()

  return function reload(scopes: readonly S[]): Promise<void> {
    for (const scope of scopes) {
      pending.add(scope)
    }

    if (!next) {
      next = current.then(() => {
        const batch = pending
        pending = new Set<S>()
        next = null
        return run(batch)
      })
      current = next.catch(() => undefined)
    }

    return next
  }
}
