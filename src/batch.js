import { $, esc, input, modal, client, report } from './common.js'
import { predict, checked } from './rules.js'

let saved
function review(items, inspect) {
  const attention = (x) => x.failed || x.claude || x.openai
  const flagged = items.filter(attention).length
  const failed = items.filter((x) => x.failed).length
  modal(
    'Batch review',
    '<p>' +
      items.length +
      (items.length === 1 ? ' file · ' : ' files · ') +
      flagged +
      (flagged === 1 ? ' needs review · ' : ' need review · ') +
      failed +
      ' unreadable</p>' +
      '<div class="batchControls"><label><input id="risksOnly" type="checkbox"> Needs review only</label><button id="replaceBatch">New batch</button><button id="forgetBatch">Clear list</button></div>' +
      '<p>Choose a forecast to inspect the file. Counts show potential losses under each profile.</p><div id="batchList"></div>' +
      '<small>JSON includes row numbers, formats, counts and status for the full list. File names and content stay out of the report.</small>',
    () => report({ checked, files: items.map(({ file, ...rest }) => rest) }, 'batch-summary'),
  )
  $('#modal').classList.add('wide')
  const draw = () => {
    $('#batchList').replaceChildren()
    for (const item of items) {
      if ($('#risksOnly').checked && !attention(item)) continue
      const row = document.createElement('div')
      row.className = 'batchEntry'
      row.innerHTML = '<strong>' + item.number + '. ' + esc(item.file.name) + '</strong>'
      if (item.failed) row.insertAdjacentHTML('beforeend', '<small>Unreadable or unsupported</small>')
      else
        for (const key of ['claude', 'openai']) {
          const b = document.createElement('button')
          b.textContent =
            (key === 'claude' ? 'Claude' : 'Responses') +
            ' · ' +
            (key === 'claude' && item.blocked ? 'Blocked' : item[key])
          if (item[key]) b.className = 'warning'
          b.onclick = () => {
            $('#modal').close()
            inspect(item.file, key)
          }
          row.append(b)
        }
      $('#batchList').append(row)
    }
    if (!$('#batchList').childElementCount) $('#batchList').textContent = 'No flagged files.'
  }
  $('#risksOnly').onchange = draw
  $('#replaceBatch').onclick = () => pick(inspect)
  $('#forgetBatch').onclick = () => {
    saved = null
    $('#modal').close()
  }
  draw()
}
function pick(inspect) {
  input('.pdf,.docx,.pptx,.csv,.xlsx', (files) => scan(files, inspect), true)
}
export function batch(inspect, files) {
  if (files) return scan(files, inspect)
  if (saved) return review(saved, inspect)
  pick(inspect)
}
async function scan(files, inspect) {
  if (files.length > 20 || files.reduce((s, f) => s + f.size, 0) > 128 * 1024 * 1024)
    return modal('Batch too large', '<p>Choose up to 20 files, 32 MiB each and 128 MiB combined.</p>')
  modal(
    'Scanning locally',
    '<div id="batchProgress"><p role="status"></p><progress aria-label="Files scanned"></progress><button id="stopBatch">Cancel</button></div>',
  )
  const panel = $('#batchProgress'),
    progress = panel.querySelector('progress'),
    dialog = $('#modal')
  progress.max = files.length
  const items = []
  let worker,
    stopped = false
  const stop = () => {
    stopped = true
    worker?.close()
  }
  dialog.addEventListener('close', stop, { once: true })
  $('#stopBatch').onclick = () => {
    stop()
    dialog.close()
  }
  try {
    for (const [i, file] of files.entries()) {
      if (stopped || !dialog.open || !panel.isConnected) return
      panel.querySelector('p').textContent = i + 1 + ' of ' + files.length + ' · ' + file.name
      progress.value = i
      worker = client()
      const number = i + 1
      try {
        const doc = await worker.run('open', { file })
        const claude = predict('claude', doc),
          openai = predict('openai', doc)
        items.push({
          file,
          number,
          format: doc.ext,
          claude: claude.risks.length,
          openai: openai.risks.length,
          blocked: claude.blocked,
        })
      } catch {
        items.push({ file, number, failed: true })
      } finally {
        worker.close()
      }
    }
    if (!stopped && dialog.open && panel.isConnected) {
      saved = items
      review(items, inspect)
    }
  } finally {
    dialog.removeEventListener('close', stop)
  }
}
