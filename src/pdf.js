import { init } from '@embedpdf/pdfium'
import { digest } from './verify.js'
import { ranges } from './rules.js'
export async function openPDF(bytes, wasmBinary) {
  const p = await init({ wasmBinary: wasmBinary || (await (await fetch('./pdfium.wasm')).arrayBuffer()) })
  p.PDFiumExt_Init()
  const m = p.pdfium,
    ptr = m._malloc(bytes.length)
  m.HEAPU8.set(bytes, ptr)
  const doc = p.FPDF_LoadMemDocument(ptr, bytes.length, '')
  if ((!doc && p.FPDF_GetLastError() === 4) || (doc && p.FPDF_GetSecurityHandlerRevision(doc) >= 0))
    throw Error('Encrypted PDF. Open an unlocked copy.')
  const n = doc && p.FPDF_GetPageCount(doc)
  if (!n || n > 1500) throw Error('Invalid PDF or over the local 1,500 page limit.')
  const tmp = m._malloc(32)
  function withPage(i, fn) {
    const pg = p.FPDF_LoadPage(doc, i)
    if (!pg) throw Error('Cannot read page ' + (i + 1))
    try {
      return fn(pg)
    } finally {
      p.FPDF_ClosePage(pg)
    }
  }
  function point(pg, x, y) {
    p.FPDF_PageToDevice(pg, 0, 0, 10000, 10000, 0, x, y, tmp + 16, tmp + 20)
    return Array.from(m.HEAP32.subarray(tmp / 4 + 4, tmp / 4 + 6), (v) =>
      Math.min(1, Math.max(0, v / 10000)),
    )
  }
  let total = 0
  const units = Array.from({ length: n }, (_, i) =>
    withPage(i, (pg) => {
      const count = p.FPDFPage_CountObjects(pg),
        regions = []
      if (count < 0 || count > 50000 || (total += count) > 800000) throw Error('Too many PDF objects.')
      let vectors
      for (let k = 0; k < count; k++) {
        const obj = p.FPDFPage_GetObject(pg, k),
          type = p.FPDFPageObj_GetType(obj)
        if (type <= 1 || !p.FPDFPageObj_GetBounds(obj, tmp, tmp + 4, tmp + 8, tmp + 12)) continue
        const [l, b, r, t] = m.HEAPF32.slice(tmp / 4, tmp / 4 + 4)
        const [x, y] = point(pg, l, t),
          [x2, y2] = point(pg, r, b)
        const box = [Math.min(x, x2), Math.min(y, y2), Math.max(x, x2), Math.max(y, y2)]
        if (type === 3 || type === 5) regions.push({ kind: type === 3 ? 'Image' : 'Form object', box })
        else
          vectors = vectors
            ? box.map((v, j) => (j < 2 ? Math.min(v, vectors[j]) : Math.max(v, vectors[j])))
            : box
      }
      if (vectors) regions.push({ kind: 'Vector layer', box: vectors })
      if (regions.length > 500) throw Error('Too many graphics on one page.')
      return { label: 'Page ' + (i + 1), regions }
    }),
  )
  function read(pg) {
    const tp = p.FPDFText_LoadPage(pg)
    if (!tp) return ''
    const length = Math.min(p.FPDFText_CountChars(tp), 100000)
    const mem = m._malloc((length + 1) * 2)
    const size = p.FPDFText_GetText(tp, 0, length, mem)
    const text = new TextDecoder('utf-16le').decode(
      m.HEAPU8.subarray(mem, mem + Math.max(0, size - 1) * 2),
    )
    m._free(mem)
    p.FPDFText_ClosePage(tp)
    return text
  }
  function bitmap(pg) {
    const w = p.FPDF_GetPageWidth(pg),
      h = p.FPDF_GetPageHeight(pg),
      s = 1500 / Math.max(w, h)
    if (!(w > 0 && h > 0 && w * s >= 1 && h * s >= 1)) throw Error('Invalid page size.')
    const width = Math.round(w * s),
      height = Math.round(h * s),
      bm = p.FPDFBitmap_Create(width, height, 1)
    if (!bm) throw Error('Page too large.')
    p.FPDFBitmap_FillRect(bm, 0, 0, width, height, 0xffffffff)
    p.FPDF_RenderPageBitmap(bm, pg, 0, 0, width, height, 0, 16)
    const pos = p.FPDFBitmap_GetBuffer(bm)
    const pixels = new Uint8ClampedArray(m.HEAPU8.slice(pos, pos + width * height * 4))
    p.FPDFBitmap_Destroy(bm)
    return { width, height, pixels }
  }
  async function raster({ width, height, pixels }) {
    const canvas = new OffscreenCanvas(width, height)
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
    return canvas.convertToBlob()
  }
  async function view(i) {
    const { image, plain, text } = withPage(i, (pg) => {
      const text = read(pg),
        image = bitmap(pg)
      if (!units[i].regions.length) return { text, image }
      for (let k = 0; k < p.FPDFPage_CountObjects(pg); k++) {
        const obj = p.FPDFPage_GetObject(pg, k)
        if (p.FPDFPageObj_GetType(obj) > 1) p.FPDFPageObj_SetIsActive(obj, false)
      }
      return { image, text, plain: bitmap(pg) }
    })
    return { text, image: await raster(image), plain: plain ? await raster(plain) : null }
  }
  function part(a, b) {
    const dst = p.FPDF_CreateNewDocument(),
      wr = p.PDFiumExt_OpenFileWriter()
    try {
      if (!p.FPDF_ImportPages(dst, doc, a + '-' + b, 0) || !p.FPDF_SaveAsCopy(dst, wr, 2))
        throw Error('Could not split PDF.')
      const size = p.PDFiumExt_GetFileWriterSize(wr)
      if (!size || size > 48000000) throw Error('Part too large.')
      const mem = m._malloc(size)
      p.PDFiumExt_GetFileWriterData(wr, mem, size)
      const data = m.HEAPU8.slice(mem, mem + size)
      m._free(mem)
      return data
    } finally {
      p.PDFiumExt_CloseFileWriter(wr)
      p.FPDF_CloseDocument(dst)
    }
  }
  async function proof(a, b) {
    const pages = []
    for (let k = a - 1; k < b; k++) {
      pages.push(await digest([withPage(k, read), units[k].regions.map((r) => r.kind)]))
    }
    return digest(pages)
  }
  function* searchable(i) {
    yield [null, withPage(i, read)]
  }
  async function pack(add, i) {
    for (const [a, b] of ranges(n, 100))
      add('pages-' + a + '-' + b + '.pdf', part(a, b), {
        index: 0,
        first: a,
        last: b,
        proof: await proof(a, b),
      })
    add('page-' + (i + 1) + '.png', new Uint8Array(await (await view(i)).image.arrayBuffer()), {
      page: i + 1,
    })
  }
  return { units, view, pack, part, withPage, read, bitmap, proof, searchable }
}
