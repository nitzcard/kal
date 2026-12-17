import { useEffect, useRef } from 'react'

/**
 * Back closes what is open on top (a sheet, a dialog, a calendar, a list), like a phone app, instead of leaving the
 * page under it. Each open layer adds a history entry on the same address, marked with its depth; Back pops it and the
 * layer closes. A layer closed any other way (×, a swipe, a tap outside) takes its entry back off.
 *
 * History moves are asynchronous, so they run one after another: a sheet closing and the next one opening at once
 * still leave one entry for the open one.
 */
const KEY = 'kalLayer'
let chain: Promise<void> = Promise.resolve()
let pending = 0
const queue = (step: () => void | Promise<void>) => {
  pending++
  chain = chain
    .then(step)
    .catch(() => {})
    .finally(() => pending--)
}

/** Runs `step` once the history moves above are done: at once when there are none. */
export function afterHistoryMoves(step: () => void) {
  if (pending === 0) step()
  else queue(step)
}

/** Resolves once every history move asked for so far is done (tests wait on it between pages). */
export const historySettled = () => chain

/** How many layers the current history entry has open (0: none, just the page). */
export function layerDepth(state: unknown = history.state): number {
  if (typeof state !== 'object' || state === null || !(KEY in state)) return 0
  const n = (state as Record<string, unknown>)[KEY]
  return typeof n === 'number' ? n : 0
}

function goBack(steps: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.removeEventListener('popstate', finish)
      window.clearTimeout(timer)
      resolve()
    }
    window.addEventListener('popstate', finish)
    const timer = window.setTimeout(finish, 500)
    history.go(-steps)
  })
}

/** While `open`, Back calls `close` instead of leaving the page. */
export function useBackClose(open: boolean, close: () => void) {
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  useEffect(() => {
    if (!open) return () => {}
    let layer = 0
    let gone = false // closed by Back (or a move to another page): its entry is already off the top
    queue(() => {
      if (gone) return
      layer = layerDepth() + 1
      const base: unknown = history.state
      history.pushState({ ...(typeof base === 'object' ? base : null), [KEY]: layer }, '')
    })
    const onPop = () => {
      if (layer === 0 || layerDepth() >= layer) return
      gone = true
      closeRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (gone) return
      gone = true
      queue(async () => {
        const top = layerDepth()
        if (layer > 0 && top >= layer) await goBack(top - layer + 1)
      })
    }
  }, [open])
}
