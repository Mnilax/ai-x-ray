import { inspectPart, lookup } from './verify.js'
import { zipSync, unzipSync, strToU8 } from 'fflate'
import { openOffice } from './office.js'
import { openPDF } from './pdf.js'
import { predict } from './rules.js'
import { agents, videos } from './logs.js'
let doc, ext
async function handle({ op, file, i, start, profile, selected, query, meta }) {
  if (op === 'search') return lookup(doc, query)
  if (op === 'verify') return inspectPart(doc, ext, meta, profile)
  if (op === 'view') return doc.view(i, start, selected)
  if (op === 'fix') {
    const parts = {},
      map = []
    let size = 0
    const add = (name, bytes, info) => {
      if (/\.(pdf|csv)$/.test(name) && bytes.length > 32 * 1024 * 1024)
        throw Error('Generated part exceeds the 32 MiB recheck limit. Split the source first.')
      if ((size += bytes.length) > 96000000 || map.length >= 600)
        throw Error('Pack too large. Split the source in your editor.')
      parts[name] = bytes
      map.push({ name, ...info })
    }
    await doc.pack(add, i)
    if (!map.length) throw Error('No exportable data found.')
    const prediction = predict(profile, { ext, units: doc.units })
    const sheet = ext === 'csv' || ext === 'xlsx'
    const questions = sheet
      ? ['What are the first and last data records of each part, excluding repeated headers?']
      : []
    for (const unit of [doc.units[i], ...doc.units.filter((u, j) => j !== i && u.regions.length)]) {
      const location = unit.label
      if (unit.regions.some((r) => r.kind === 'Chart'))
        questions.push('Which chart labels and values appear in ' + location + '?')
      if (unit.regions.some((r) => r.kind === 'Image'))
        questions.push(
          'What does the image on ' + location + ' show? Include visible labels and values.',
        )
      if (!sheet && !unit.regions.some((r) => ['Chart', 'Image'].includes(r.kind)))
        questions.push('What content can you verify in ' + location + '?')
      if (questions.length >= 12) break
    }
    questions.push('Which items cannot be verified from the attached materials?')
    const report = { ext, local: doc.units, forecast: prediction, parts: map, questions }
    parts['report.json'] = strToU8(JSON.stringify(report, null, 2))
    parts['CHECK.txt'] = strToU8(
      [
        'AI X-Ray | Local reconstruction and documented forecast only.',
        prediction.source.name,
        prediction.reason,
        'Check report.json for original positions. Verify all previews against the original. Files may contain private content.',
        'CSV repeats row 1 as context after part 1. Skip that row when joining. Formula-like cells receive an apostrophe. Import as strings. Use exact JSON for the unmodified parsed values.',
        'Use PDFs or send page images separately to a vision-capable model. Check each part individually.',
        ...questions,
      ].join('\n'),
    )
    const primary = map.filter((m) => /\.(pdf|csv)$/.test(m.name))
    const plan = {
      profile,
      sourceRisks: prediction.risks.length,
      separateGraphics: sheet && doc.units.some((u) => u.regions.length > 0),
      parts: primary,
      totals: sheet ? doc.units.map((u) => u.rows) : [doc.units.length],
      kind: sheet ? 'rows' : ext === 'pdf' ? 'pages' : 'preview pages',
    }
    const packed = zipSync(parts, { level: 3 })
    const restored = unzipSync(packed, { filter: (f) => /\.(pdf|csv)$/.test(f.name) })
    const files = primary.map((m) => new File([restored[m.name]], m.name))
    return {
      files,
      plan,
      zip: new Blob([packed], { type: 'application/zip' }),
      map,
      questions,
    }
  }
  if (!file.size || file.size > 32 * 1024 * 1024) throw Error('Choose a non-empty file up to 32 MiB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (op === 'agents' || op === 'videos')
    return (op === 'agents' ? agents : videos)(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  ext = file.name.split('.').pop().toLowerCase()
  if (!['pdf', 'pptx', 'docx', 'xlsx', 'csv'].includes(ext))
    throw Error('Choose PDF, PPTX, DOCX, XLSX or UTF-8 CSV.')
  doc = ext === 'pdf' ? await openPDF(bytes) : openOffice(bytes, ext)
  return { ext, units: doc.units }
}
self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ id: data.id, value: await handle(data) })
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e.message || e).slice(0, 200) })
  }
}
