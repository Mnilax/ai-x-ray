import { $, modal } from './common.js'

// The drawing receives a projection of trusted labels and integers only.
const number = (n) => (Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('en-US') : '—')
export function project(mode, info) {
  let title, caption, fields
  if (mode === 'files') {
    title = 'File inspection'
    const profile =
      { claude: 'Claude chat', openai: 'Responses API', local: 'Local only' }[info.profile] || 'Local'
    caption =
      (info.synthetic ? 'Sample   /   ' : '') +
      profile +
      '   /   ' +
      (info.checked
        ? 'Parts rechecked locally'
        : info.profile === 'local'
          ? 'Local structure'
          : 'Documented forecast')
    const units =
      { pdf: 'Pages', pptx: 'Slides', docx: 'Sections', xlsx: 'Rows', csv: 'Rows' }[info.ext] || 'Units'
    fields = [
      [units, info.count],
      ['Visuals', info.graphics],
      [info.profile === 'local' ? 'With visuals' : 'Risk flags', info.risk],
      [info.checked ? 'Parts rechecked' : 'Planned parts', info.parts],
    ]
  } else if (mode === 'video') {
    title = 'Video trace'
    caption = 'Client log   /   ' + (info.synthetic ? 'Synthetic sample' : 'Recorded events')
    fields = [
      ['Read requests', info.requests],
      ['Outputs', info.outputs],
      ['Frame records', info.frames],
      ['Overlaps', info.overlaps],
    ]
  } else {
    title = 'Agent audit'
    caption = 'Tool events   /   ' + (info.synthetic ? 'Synthetic sample' : 'Local log')
    fields = [
      ['Calls', Object.values(info.operations || {}).reduce((n, r) => n + r.attempts, 0)],
      ['Repeated calls', info.repeats],
      ['Failed', info.failed],
      ['Unconfirmed', info.missing],
    ]
  }
  return { title, caption, fields: fields.map(([name, n]) => [name, number(n)]) }
}

export function previewCard(mode, info) {
  if (!info) return modal('No data yet', '<p>Open a document or log in this workspace first.</p>')
  const { title, caption, fields } = project(mode, info)
  modal(
    'Export summary card',
    '<canvas id="png" width="1200" height="630" aria-label="Anonymous statistics preview"></canvas><p>Only totals and fixed labels are included. No file names, free text, media or paths. Counts can still distinguish unusual sessions.</p><small>PNG · 1200 × 630 · Generated in this tab</small>',
    () =>
      new Promise((resolve, reject) => {
        $('#png').toBlob((blob) =>
          blob
            ? resolve({ blob, filename: 'ai-x-ray-' + mode + '.png' })
            : reject(Error('PNG encoding failed')),
        )
      }),
  )
  $('#modal').classList.add('wide')
  const canvas = $('#png'),
    ctx = canvas.getContext('2d')
  const text = (s, x, y, size, color = '#13203d', weight = 600, max = 1000) => {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px "Instrument Sans", sans-serif'
    ctx.fillText(s, x, y, max)
  }
  const rect = (x, y, w, h, r, c) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fillStyle = c
    ctx.fill()
  }
  rect(0, 0, 1200, 630, 0, '#f1f5fe')
  for (let x = 650; x < 1200; x += 21) for (let y = 10; y < 290; y += 21) rect(x, y, 2, 2, 1, '#b4c6ec')
  rect(58, 54, 46, 46, 12, '#2848ee')
  text('X', 70, 87, 28, 'white', 700)
  text('AI X-Ray', 120, 89, 34, '#152148', 700)
  text(title, 56, 210, 79, '#101d39', 700)
  text(caption, 60, 264, 31, '#4c5775', 500)
  const colors = ['#294add', '#6b48c5', '#ba461f', '#0b7762']
  fields.forEach(([label, value], i) => {
    const x = 58 + i * 275
    rect(x, 326, 258, 186, 22, 'white')
    rect(x + 23, 352, 32, 6, 3, colors[i])
    text(value, x + 22, 431, 54, colors[i], 700, 218)
    text(label, x + 23, 474, 23, '#43506b', 580, 217)
  })
  text(
    'Local analysis    /    ' +
      (mode === 'agents'
        ? 'Recorded tool status only'
        : mode === 'video'
          ? 'Model attention unknown'
          : 'Provider delivery unverified'),
    58,
    581,
    23,
    '#52607b',
    500,
  )
  text('1.2', 1093, 581, 23, '#52607b')
  canvas.setAttribute(
    'aria-label',
    title + '. ' + caption + '. ' + fields.map((f) => f.join(' ')).join('. '),
  )
}
