import type { BarcodeDetector as Ponyfill, DetectedBarcode } from 'barcode-detector/ponyfill'

declare global {
  /** Chrome on Android has it; Safari and Firefox don't. */
  var BarcodeDetector: typeof Ponyfill | undefined
}

/** Barcodes printed on food packs. */
export const FOOD_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const

export interface Detector {
  detect(source: HTMLVideoElement): Promise<Pick<DetectedBarcode, 'rawValue'>[]>
}

/** The first food barcode (8–14 digits) among what the detector saw. */
export const scannedCode = (found: readonly Pick<DetectedBarcode, 'rawValue'>[]) =>
  found.map((b) => b.rawValue.trim()).find((v) => /^\d{8,14}$/.test(v))

/** A camera to scan with: false on old browsers and in insecure pages. */
export const canScan = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/**
 * The browser's own BarcodeDetector (Chrome on Android) when it reads food barcodes;
 * otherwise (iOS Safari, Firefox) the ZXing WebAssembly reader, loaded only then and served from this site.
 */
export async function createDetector(): Promise<Detector> {
  const Native = globalThis.BarcodeDetector
  if (Native) {
    const formats: readonly string[] = await Native.getSupportedFormats().catch(() => [])
    if (formats.includes('ean_13')) return new Native({ formats: [...FOOD_FORMATS] })
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasm }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm : prefix + path) },
  })
  return new BarcodeDetector({ formats: [...FOOD_FORMATS] })
}
