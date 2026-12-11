import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createDetector, scannedCode } from './barcode'

afterEach(() => vi.unstubAllGlobals())

describe('scannedCode', () => {
  it('takes the first food barcode and skips anything else', () => {
    expect(scannedCode([{ rawValue: 'https://example.com' }, { rawValue: ' 7290004131074 ' }])).toBe('7290004131074')
    expect(scannedCode([{ rawValue: '1234567' }, { rawValue: 'abc12345678' }])).toBeUndefined()
    expect(scannedCode([])).toBeUndefined()
  })
})

describe('createDetector', () => {
  it("uses the browser's own detector when it reads EAN-13", async () => {
    const made = vi.fn<(opts: unknown) => void>()
    class Native {
      static getSupportedFormats = () => Promise.resolve(['qr_code', 'ean_13'])
      constructor(opts: unknown) {
        made(opts)
      }
      detect = () => Promise.resolve([])
    }
    vi.stubGlobal('BarcodeDetector', Native)
    expect(await createDetector()).toBeInstanceOf(Native)
    expect(made).toHaveBeenCalledWith({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
  })

  it('falls back to the ZXing reader when the browser has none', async () => {
    vi.stubGlobal('BarcodeDetector', undefined)
    const detector = await createDetector()
    expect(typeof detector.detect).toBe('function')
  })
})
