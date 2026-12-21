export const checked = '2026-12-11'
export const sources = {
  claude: {
    name: 'Claude · Chat upload',
    url: 'https://support.claude.com/en/articles/8241126-upload-files-to-claude',
    pdfVisual: 100,
    pdfMax: 1000,
  },
  openai: {
    name: 'OpenAI · Responses API',
    url: 'https://developers.openai.com/api/docs/guides/file-inputs',
    rowLimit: 1000,
  },
  local: { name: 'Local inspection only' },
}
export function predict(profile, { ext, units }) {
  const count = units.length,
    pdf = ext === 'pdf',
    sheet = ['csv', 'xlsx'].includes(ext)
  const c = sources.claude,
    o = sources.openai
  let reason,
    blocked = false,
    visual = false,
    limit = null
  if (profile === 'local') {
    visual = true
    reason = 'Local structure only. No provider rules applied.'
  } else if (profile === 'claude') {
    if (ext === 'pptx') {
      blocked = true
      reason =
        'PPTX is absent from Claude’s chat upload list. Export a PDF from your slide editor or use the preview pack.'
    } else if (pdf && count > c.pdfMax) {
      blocked = true
      reason = 'Claude rejects PDFs over 1,000 pages. Split the document before upload.'
    } else if (pdf) {
      visual = count <= c.pdfVisual
      reason = visual
        ? 'Claude supports text and visuals in PDFs up to 100 pages.'
        : 'At 101–1,000 pages Claude reads text only throughout the PDF. Embedded visuals are excluded.'
    } else
      reason =
        'Claude extracts text from non-PDF documents. Embedded images are excluded.' +
        (ext === 'xlsx' ? ' XLSX requires code execution and file creation.' : '')
  } else {
    visual = pdf
    if (sheet) limit = o.rowLimit
    reason = pdf
      ? 'Responses input_file sends extracted text and page images to a vision-capable model.'
      : sheet
        ? 'Responses input_file parses up to 1,000 rows per sheet and provides a summary with header metadata. Embedded graphics are excluded.'
        : 'Responses input_file extracts document text without embedded images or charts.'
  }
  let risks = []
  units.forEach((unit, i) => {
    if (blocked) {
      risks.push({ i, title: unit.label + ' unavailable' })
      return
    }
    if (!visual) unit.regions.forEach((r, j) => risks.push({ i, j, title: r.kind + ' excluded' }))
    if (limit && unit.rows > limit)
      risks.push({
        i,
        row: limit + 1,
        title:
          (unit.rows === limit + 1 ? 'Row ' + unit.rows : 'Rows ' + (limit + 1) + '–' + unit.rows) +
          ' outside window',
      })
  })
  return { profile, reason, blocked, visual, limit, risks, source: sources[profile], checked }
}
export function ranges(length, step) {
  return Array.from({ length: Math.ceil(length / step) }, (_, i) => [
    i * step + 1,
    Math.min(length, (i + 1) * step),
  ])
}
