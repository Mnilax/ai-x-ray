import { unzipSync, strToU8 } from 'fflate'
import { SaxesParser } from 'saxes'
import Papa from 'papaparse'
import { PDFDocument } from 'pdf-lib'
import { digest } from './verify.js'
const decode = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
function guard(ok, why = 'Invalid or incomplete Office document.') {
  if (!ok) throw Error(why)
}
const capacity = 'This document exceeds local complexity limits.'
function unpack(bytes) {
  let size = 0,
    count = 0
  const files = unzipSync(bytes, {
    filter: (f) => {
      guard(
        ++count <= 3000 && (size += f.originalSize) <= 64000000 && f.originalSize <= 24000000,
        capacity,
      )
      guard(!/vbaProject\.bin$/i.test(f.name), 'Macro-enabled documents are unsupported.')
      return /^(xl|ppt|word)\//.test(f.name)
    },
  })
  let nodes = 0
  function xml(path) {
    guard(files[path])
    const parser = new SaxesParser(),
      stack = [],
      root = { kids: [] }
    let node = root
    parser.on('doctype', () => {
      throw Error('XML document types are disabled.')
    })
    parser.on('opentag', (tag) => {
      guard(++nodes <= 650000 && stack.length < 80, capacity)
      const child = { name: tag.name.split(':').pop(), a: tag.attributes, kids: [], text: '' }
      stack.push(node)
      node.kids.push(child)
      node = child
    })
    parser.on('text', (s) => (node.text += s))
    parser.on('closetag', () => (node = stack.pop()))
    parser.write(decode(files[path])).close()
    return root.kids[0]
  }
  function rels(path) {
    const dir = path.slice(0, path.lastIndexOf('/') + 1)
    const file = dir + '_rels/' + path.slice(dir.length) + '.rels'
    const links = new Map()
    if (files[file])
      for (const { a } of xml(file).kids) {
        if (a.TargetMode === 'External' || !a.Target) continue
        const target = new URL(a.Target, 'https://local.invalid/' + dir)
        if (target.origin === 'https://local.invalid')
          links.set(a.Id, decodeURIComponent(target.pathname.slice(1)))
      }
    return (id) => links.get(id)
  }
  return { xml, rels, files }
}
const all = (n, name, res = []) => {
  if (n?.name === name) res.push(n)
  for (const ch of n?.kids || []) all(ch, name, res)
  return res
}
const first = (n, name) => all(n, name)[0]
const value = (n, key) => first(n, key)?.text || ''
const text = (n) =>
  all(n, 't')
    .map((t) => t.text)
    .join('')
const paragraphs = (n) => all(n, 'p').map(text).join('\n')
function figure(pkg, node, resolve, box, where) {
  const chart = first(node, 'chart'),
    pic = first(node, 'blip') || first(node, 'imagedata')
  if (!pic && !chart) return null
  const ref = chart || pic,
    path = resolve(ref.a['r:embed'] || ref.a['r:id'])
  const binary = pkg.files[path]
  if (chart && binary) {
    const series = all(pkg.xml(path), 'ser').map((s) => {
      const pts = (n) => all(n, 'pt').map((p) => [p.a.idx, value(p, 'v')])
      const cats = Object.fromEntries(pts(first(s, 'cat') || first(s, 'xVal')))
      return {
        label: value(first(s, 'tx'), 'v'),
        points: pts(first(s, 'val') || first(s, 'yVal')).map(([i, v]) => [cats[i] || String(+i + 1), v]),
      }
    })
    return { kind: 'Chart', where, box, series }
  }
  const image = binary && /\.(png|jpe?g|gif|webp)$/i.test(path)
  return { kind: image ? 'Image' : 'Unresolved graphic', box, where, path: image ? path : null }
}
function workbook(pkg) {
  const path = 'xl/workbook.xml',
    resolve = pkg.rels(path),
    strings = pkg.files['xl/sharedStrings.xml']
      ? all(pkg.xml('xl/sharedStrings.xml'), 'si').map(text)
      : []
  let slots = 0,
    budget = 0
  return all(pkg.xml(path), 'sheet').map(({ a }) => {
    const sheet = resolve(a['r:id']),
      root = pkg.xml(sheet),
      rows = [],
      regions = []
    guard(root.name === 'worksheet', 'Only XLSX worksheets are supported.')
    for (const row of all(root, 'row')) {
      const idx = +(row.a.r || rows.length + 1)
      guard(Number.isInteger(idx) && idx > rows.length && idx <= 100000, capacity)
      while (rows.length < idx) rows.push([])
      const record = rows[idx - 1]
      for (const cell of row.kids.filter((c) => c.name === 'c')) {
        const col = cell.a.r?.match(/^[A-Z]+/)?.[0]
        const j = col ? [...col].reduce((r, c) => 26 * r + c.charCodeAt(0) - 64, 0) - 1 : record.length
        guard(j >= record.length && j < 4096 && (slots += j + 1 - record.length) <= 800000, capacity)
        const v = value(cell, 'v'),
          f = value(cell, 'f')
        const s =
          cell.a.t === 's'
            ? strings[+v]
            : cell.a.t === 'inlineStr'
              ? text(cell)
              : cell.a.t === 'b'
                ? v === '1'
                  ? 'TRUE'
                  : 'FALSE'
                : v || (f ? '[formula] ' + f : '')
        guard(s != null && (budget += s.length) < 20000000, capacity)
        while (record.length < j) record.push('')
        record.push(s)
      }
    }
    for (const drawing of all(root, 'drawing')) {
      const file = pkg.rels(sheet)(drawing.a['r:id'])
      if (!file) continue
      const rel = pkg.rels(file)
      for (const anchor of pkg.xml(file).kids) {
        const from = first(anchor, 'from')
        const region = figure(
          pkg,
          anchor,
          rel,
          null,
          from ? 'R' + (+value(from, 'row') + 1) + ' C' + (+value(from, 'col') + 1) : 'Sheet drawing',
        )
        if (region) regions.push(region)
      }
    }
    return { label: a.name, rows, regions }
  })
}
function slides(pkg) {
  const path = 'ppt/presentation.xml',
    root = pkg.xml(path),
    resolve = pkg.rels(path)
  const { cx, cy } = first(root, 'sldSz')?.a || { cx: 9144000, cy: 6858000 }
  guard(+cx > 0 && +cy > 0 && cx / cy <= 6 && cy / cx <= 6)
  return all(root, 'sldId').map(({ a }, i) => {
    const slide = resolve(a['r:id']),
      tree = first(pkg.xml(slide), 'spTree'),
      rel = pkg.rels(slide)
    guard(tree)
    const items = [],
      regions = []
    function visit(node, transform = [0, 0, 1, 1]) {
      const [ox, oy, sx, sy] = transform
      for (const shape of node.kids) {
        if (!['grpSp', 'pic', 'graphicFrame', 'sp', 'cxnSp'].includes(shape.name)) continue
        const tr = first(shape, 'xfrm'),
          off = first(tr, 'off')?.a,
          ext = first(tr, 'ext')?.a
        const x = off ? ox + sx * off.x : cx * 0.06,
          y = off ? oy + sy * off.y : cy * (0.07 + 0.15 * items.length)
        const w = ext ? sx * ext.cx : cx * 0.88,
          h = ext ? sy * ext.cy : cy * 0.14
        if (shape.name === 'grpSp') {
          const co = first(tr, 'chOff')?.a,
            ce = first(tr, 'chExt')?.a,
            dx = w / ce?.cx || 1,
            dy = h / ce?.cy || 1
          visit(shape, [x - dx * (co?.x || 0), y - dy * (co?.y || 0), dx, dy])
          continue
        }
        const box = [x / cx, y / cy, (x + w) / cx, (y + h) / cy]
        guard(box.every((v) => Number.isFinite(v) && Math.abs(v) < 100))
        const where = first(shape, 'cNvPr')?.a.name || 'Object ' + (items.length + 1)
        const fig = figure(pkg, shape, rel, box, where)
        const str = paragraphs(shape)
        if (fig) regions.push(fig)
        else if (!str.trim() && tr) regions.push({ kind: 'Shape', box, where })
        items.push({ box, str, fig: fig || (!str.trim() && tr ? regions.at(-1) : null) })
      }
    }
    visit(tree)
    return { label: 'Slide ' + (i + 1), items, ratio: cx / cy, regions }
  })
}
function documentBlocks(pkg) {
  const path = 'word/document.xml',
    body = first(pkg.xml(path), 'body'),
    rel = pkg.rels(path)
  guard(body)
  const result = []
  let items = [],
    regions = [],
    y = 60
  function flush() {
    result.push({ label: 'Section ' + (result.length + 1), items, regions, ratio: 900 / 1180 })
    items = []
    regions = []
    y = 60
  }
  all(body, 'p').forEach((p, i) => {
    const lines = text(p).match(/.{1,60}/gu) || []
    for (const str of lines) {
      if (y > 1100) flush()
      items.push({ str, box: [0.065, y / 1180, 0.935, (y + 31) / 1180] })
      y += 34
    }
    for (const child of [...all(p, 'drawing'), ...all(p, 'pict')]) {
      if (y > 710) flush()
      const box = [0.065, y / 1180, 0.935, (y + 375) / 1180]
      const fig = figure(pkg, child, rel, box, 'Paragraph ' + (i + 1)) || {
        kind: 'Shape',
        box,
        where: 'Paragraph ' + (i + 1),
      }
      items.push({ box, fig })
      regions.push(fig)
      y += 400
    }
  })
  if (items.length || !result.length) flush()
  return result
}
async function preview(unit, pkg) {
  const width = 1200,
    height = Math.round(width / unit.ratio),
    canvas = new OffscreenCanvas(width, height),
    ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  for (const { box, str, fig } of unit.items) {
    const [x, y, r, b] = box.map((v, i) => v * (i % 2 ? height : width))
    const w = Math.max(1, r - x),
      h = Math.max(1, b - y)
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    ctx.fillStyle = '#192644'
    if (fig?.path) {
      try {
        const image = await createImageBitmap(new Blob([pkg.files[fig.path]]), {
          resizeWidth: Math.min(1400, Math.ceil(w)),
          resizeQuality: 'medium',
        })
        const scale = Math.min(w / image.width, h / image.height)
        ctx.drawImage(image, 0, 0, image.width * scale, image.height * scale)
        image.close()
      } catch {
        ctx.font = '22px sans-serif'
        ctx.fillText('Unsupported image', 10, 30)
      }
    } else if (fig?.series?.[0]?.points.length) {
      const pts = fig.series[0].points.slice(0, 80),
        max = Math.max(...pts.map(([, v]) => Math.abs(+v)), 1)
      ctx.font = '23px sans-serif'
      ctx.fillText('Chart preview   /   ' + fig.series[0].label, 0, 25, w)
      pts.forEach(([key, v], i) => {
        const step = w / pts.length,
          bar = (Math.abs(+v) / max) * (h - 108)
        ctx.fillStyle = '#3155ee'
        ctx.fillRect(i * step, h - 45 - bar, step * 0.76, bar)
        ctx.fillStyle = '#17203d'
        ctx.fillText(key, i * step, h - 12, step * 0.94)
        ctx.fillText(v, i * step, h - 55 - bar, step * 0.94)
      })
    } else if (fig) {
      ctx.fillStyle = '#e3e9f4'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#526079'
      ctx.font = '20px sans-serif'
      ctx.fillText(fig.kind + ' · preview limited', 8, 26, w)
    }
    if (str) {
      const lines = str.split('\n'),
        size = Math.min(43, (h / lines.length) * 0.8)
      ctx.font = '600 ' + size + 'px sans-serif'
      lines.forEach((s, j) => ctx.fillText(s, 0, size * (1 + 1.18 * j), w))
    }
    ctx.restore()
  }
  return canvas.convertToBlob()
}
function csv(bytes) {
  const content = decode(bytes)
  guard(!content.includes('\0') && content.trim(), 'Empty or binary CSV.')
  const rows = []
  let slots = 0
  Papa.parse(content, {
    delimitersToGuess: [',', ';', '\t', '|'],
    step: (result) => {
      guard(!result.errors.some((e) => e.type === 'Quotes'), 'Malformed CSV quotes.')
      guard(
        (slots += result.data.length) <= 800000 && rows.length <= 100000 && result.data.length <= 4096,
        capacity,
      )
      rows.push(result.data)
    },
  })
  if (/[\r\n]$/.test(content) && rows.at(-1)?.length === 1 && !rows.at(-1)[0]) rows.pop()
  guard(rows.length > 0 && rows.length <= 100000, capacity)
  return [{ label: 'Sheet 1', rows, regions: [] }]
}
export function openOffice(bytes, ext) {
  const pkg = ext === 'csv' ? null : unpack(bytes)
  const records =
    ext === 'csv'
      ? csv(bytes)
      : ext === 'xlsx'
        ? workbook(pkg)
        : ext === 'pptx'
          ? slides(pkg)
          : documentBlocks(pkg)
  guard(records.length && records.length <= 500, capacity)
  const units = records.map(({ label, rows, regions }) => ({
    label,
    rows: rows?.length,
    regions: regions.map(({ kind, where, box }) => ({ kind, where, box })),
  }))
  const extract = (unit) =>
    unit.items
      .map((v) => v.str)
      .filter(Boolean)
      .join('\n')
  async function view(i, start = 1, selected) {
    const unit = records[i]
    if (unit.rows) {
      const fig = unit.regions[selected]
      const picture = fig?.path
        ? new Blob([pkg.files[fig.path]])
        : fig?.series
          ? await preview({ ratio: 2, items: [{ fig, box: [0.05, 0.05, 0.95, 0.95] }] }, pkg)
          : null
      return { rows: unit.rows.slice(start - 1, start + 39), start, picture, location: fig?.where }
    }
    return { image: await preview(unit, pkg), text: extract(unit) }
  }
  async function pack(add) {
    const pdf = records[0].rows ? null : await PDFDocument.create()
    guard(
      !pdf || records.length <= 100,
      'Preview packs support up to 100 sections or slides. Use your editor to export a PDF.',
    )
    for (const [i, unit] of records.entries()) {
      const key = 'unit-' + (i + 1)
      if (unit.rows) {
        add(key + '-exact.json', strToU8(JSON.stringify(unit.rows)), {
          sheet: unit.label,
          rows: unit.rows.length,
          format: 'Exact parsed strings, including row 1 once',
        })
        for (let a = 1; a <= unit.rows.length;) {
          const repeat = a > 1,
            b = Math.min(unit.rows.length, a + (repeat ? 998 : 999))
          const data = unit.rows.slice(a - 1, b)
          if (repeat) data.unshift(unit.rows[0])
          let protectedCells = 0
          const safe = data.map((row) =>
            (row.length ? row : ['']).map((s) => {
              if (/^-\d+(?:[.,]\d+)?$/.test(s)) return s
              if (/^[\t\r\n]|^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s)) {
                protectedCells++
                return "'" + s
              }
              return s
            }),
          )
          const encoded = Papa.unparse(safe, { quotes: true, newline: '\r\n' })
          add(key + '-rows-' + a + '-' + b + '.csv', strToU8('\ufeff' + encoded), {
            sheet: unit.label,
            index: i,
            proof: await digest(safe),
            first: a,
            last: b,
            repeatedContextRow: repeat ? 1 : null,
            protectedCells,
          })
          a = b + 1
        }
      } else {
        const data = new Uint8Array(await (await preview(unit, pkg)).arrayBuffer())
        add(key + '.png', data, { unit: unit.label })
        add(key + '.txt', strToU8(extract(unit)), { unit: unit.label })
        const pic = await pdf.embedPng(data)
        pdf
          .addPage([pic.width, pic.height])
          .drawImage(pic, { x: 0, y: 0, width: pic.width, height: pic.height })
      }
      for (const [j, g] of unit.regions.entries()) {
        const base = key + '-graphic-' + (j + 1),
          meta = { unit: unit.label, location: g.where }
        if (g.path) add(base + '.' + g.path.split('.').pop().toLowerCase(), pkg.files[g.path], meta)
        if (g.series) add(base + '.json', strToU8(JSON.stringify(g.series)), meta)
      }
    }
    if (pdf)
      add('visual-preview.pdf', await pdf.save(), {
        index: 0,
        first: 1,
        last: units.length,
        note: 'Reconstructed page images. See text files for searchable content.',
      })
  }
  function* searchable(i) {
    const u = records[i]
    if (u.rows) {
      for (const [j, row] of u.rows.entries()) yield [j + 1, row.join('  ')]
    } else yield [null, extract(u)]
  }
  return { units, view, pack, searchable, proof: (a, b) => digest(records[0].rows.slice(a - 1, b)) }
}
