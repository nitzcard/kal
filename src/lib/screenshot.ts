/** Longest side of a feedback screenshot: enough to read a phone screen, small enough to send. */
const MAX_SIDE = 1200
/** JPEG quality, lowered until the picture fits. */
const QUALITY = [0.8, 0.6, 0.4]
/** Most characters a screenshot's data: URL may have: worker/feedback.ts refuses longer. */
const MAX_SCREENSHOT = 600_000

/**
 * A picture of the app as it is on screen, for the feedback form, leaving out `skip` (the form itself), as a JPEG
 * data: URL. Drawn from the page by modern-screenshot, loaded only now. Throws when it can't be taken or won't fit.
 */
export async function captureScreen(skip: Element | null): Promise<string> {
  const { domToCanvas } = await import('modern-screenshot')
  const w = window.innerWidth
  const h = window.innerHeight
  const canvas = await domToCanvas(document.body, {
    width: w,
    height: h,
    scale: Math.min(window.devicePixelRatio || 1, MAX_SIDE / Math.max(w, h)),
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    filter: (node) => node !== skip,
    timeout: 5000,
  })
  for (const q of QUALITY) {
    const url = canvas.toDataURL('image/jpeg', q)
    if (url.length <= MAX_SCREENSHOT) return url
  }
  throw new Error('screenshot too large')
}
