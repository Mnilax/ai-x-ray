import * as files from './files.js'
import * as video from './video.js'
import * as agents from './agents.js'
import { $, $$, icon, modal, error, cancel } from './common.js'
import { setupCommands } from './commands.js'
import { previewCard } from './cards.js'
const modes = {
  files: [files, 'Files', 'File inspector', 'See what survives an AI upload.'],
  video: [
    video,
    'Clapperboard',
    'Video trace',
    'Compare client video_read requests with returned media.',
  ],
  agents: [agents, 'Terminal', 'Agent audit', 'Trace tool calls in Codex and Claude Code logs.'],
}
let mode
function show(name) {
  cancel()
  video.leave()
  mode = name
  document.body.dataset.workspace = name
  error(null)
  $('#live').textContent = ''
  const [module, , title, description] = modes[name]
  $('h1').textContent = title
  $('#subtitle').textContent = description
  for (const b of $$('[data-mode]')) {
    const on = b.dataset.mode === name
    b.setAttribute('aria-pressed', String(on))
    $('#' + b.dataset.mode).hidden = !on
  }
  module.enter()
}
for (const b of $$('[data-mode]')) {
  b.innerHTML = icon(modes[b.dataset.mode][1], 18) + b.textContent
  b.onclick = () => show(b.dataset.mode)
}
$('#shield').insertAdjacentHTML('afterbegin', icon('ShieldCheck', 16))
$('#help').innerHTML = icon('CircleHelp', 20)
$('#help').onclick = () =>
  modal(
    'About AI X-Ray',
    `<p>Drop a file anywhere or use Open. Documents and logs stay in this tab. The static server only supplies application assets and samples. Use the trash icon to clear your session.</p>
<h3>Quick actions</h3><p>Press Ctrl K or ⌘ K to find commands. Export card saves only fixed labels and totals as a PNG. Downloaded files remain on your device.</p>
<h3>Files</h3><p>PDF, PPTX, DOCX, XLSX and UTF-8 CSV up to 32 MiB. Local previews show detected objects. A forecast applies documented rules to those objects. It cannot confirm what any model saw. Compare profiles, find text and browse flagged locations. After creating a fix pack, select Recheck all to verify the generated PDF or CSV parts.</p>
<h3>Video</h3><p>Open a video and client JSON or JSONL with video_read_call and video_read_call_output records. Frames use logged inline images only. No calls are made to providers.</p>
<h3>Agents</h3><p>Import exported JSONL. Record numbers point to lines or array positions. Counts describe logged calls only. Unknown activity stays unclassified.</p>
<p>Built with SL UI Library 1.3.1 · <a href="./sl/LICENSE" target="_blank" rel="noreferrer">MIT</a> · <a href="./sl/download/OFL.txt" target="_blank" rel="noreferrer">Instrument Sans</a></p>`,
  )
$('#close').innerHTML = icon('X')
$('#close').onclick = () => $('#modal').close()
$('#cancel').onclick = cancel
const download = MatteDownload.mount($('.sl-download'), {
  feedback: $('.download-feedback'),
  idleMessage: '',
  getFile: () => window.getDownload(),
})
$('#modal').onclose = () => {
  if ($('#modal').open) return
  $('#body').replaceChildren()
  download.reset()
  window.getDownload = null
}
window.addEventListener('dragover', (e) => {
  e.preventDefault()
  document.body.classList.add('drag')
})
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('drag')
})
window.addEventListener('drop', (e) => {
  e.preventDefault()
  document.body.classList.remove('drag')
  const f = e.dataTransfer.files[0]
  if (!f || $('dialog[open]')) return
  if (mode === 'files' && e.dataTransfer.files.length > 1)
    return files.scanBatch(Array.from(e.dataTransfer.files))
  if (mode === 'files') files.open(f)
  if (mode === 'video') video.drop(f)
  if (mode === 'agents') agents.load(f)
})
setupCommands(show, () => mode)
$('#card').insertAdjacentHTML('afterbegin', icon('Image'))
$('#card').onclick = () => previewCard(mode, modes[mode][0].cardData?.())
files.init()
show('files')
