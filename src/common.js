import {
  createElement,
  Files,
  Clapperboard,
  Terminal,
  ShieldCheck,
  CircleHelp,
  Upload,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Scan,
  Eye,
  ImageOff,
  Maximize2,
  Minimize2,
  FileText,
  Wrench,
  ArrowUpRight,
  Download,
  X,
  TriangleAlert,
  ScanText,
  Braces,
  Layers,
  Play,
  RefreshCw,
  Info,
  CircleCheck,
  FileSpreadsheet,
  FolderOpen,
  FileSearch,
  Search,
  Command,
  Trash2,
  Image,
  Images,
  ListFilter,
  ArrowRight,
  ClipboardCheck,
  RotateCcw,
  Activity,
  Grid2X2,
  ScanLine,
  Rows3,
  ChartNoAxesColumn,
  BookOpen,
  ExternalLink,
  Sparkles,
  Check,
  ArrowLeft,
  Grid3X3,
  ChartColumn,
  Repeat,
  ChartLine,
  Focus,
} from 'lucide'
const icons = {
  Files,
  Clapperboard,
  Terminal,
  ShieldCheck,
  CircleHelp,
  Upload,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Scan,
  Eye,
  ImageOff,
  Maximize2,
  Minimize2,
  FileText,
  Wrench,
  ArrowUpRight,
  Download,
  X,
  TriangleAlert,
  ScanText,
  Braces,
  Layers,
  Play,
  RefreshCw,
  Info,
  CircleCheck,
  FileSpreadsheet,
  FolderOpen,
  FileSearch,
  Search,
  Command,
  Trash2,
  Image,
  Images,
  ListFilter,
  ArrowRight,
  ClipboardCheck,
  RotateCcw,
  Activity,
  Grid2X2,
  ScanLine,
  Rows3,
  ChartNoAxesColumn,
  BookOpen,
  ExternalLink,
  Sparkles,
  Check,
  ArrowLeft,
  Grid3X3,
  ChartColumn,
  Repeat,
  ChartLine,
  Focus,
}
export const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s))
export const icon = (name, size = 17) => {
  const el = createElement(icons[name])
  el.setAttribute('width', size)
  el.setAttribute('height', size)
  el.setAttribute('aria-hidden', 'true')
  return el.outerHTML
}
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const report = (obj, name) => ({
  blob: new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }),
  filename: name + '.json',
})
export function modal(title, html, download) {
  $('#modalTitle').textContent = title
  $('#body').innerHTML = html
  $('#download').hidden = !download
  window.getDownload = download
  $('#modal').classList.remove('wide')
  if (!$('#modal').open) $('#modal').showModal()
  $('#modal').scrollTop = 0
  $('#close').focus()
}
export function input(accept, callback, multiple = false) {
  const el = document.createElement('input')
  el.type = 'file'
  el.accept = accept
  el.multiple = multiple
  el.hidden = true
  el.id = 'local-file'
  document.getElementById(el.id)?.remove()
  document.body.append(el)
  el.oncancel = () => el.remove()
  el.onchange = () => {
    const file = multiple ? Array.from(el.files) : el.files[0]
    el.remove()
    if (file) callback(file)
  }
  el.click()
}
export async function sample(name) {
  const r = await fetch('./samples/' + name)
  if (!r.ok) throw Error('Sample unavailable.')
  return new File([await r.blob()], name)
}
export function error(e) {
  $('#error').hidden = !e
  $('#error').textContent = e
    ? 'Could not inspect this input. ' + (e.message || e) + ' Try a different file.'
    : ''
}
export function client() {
  const worker = new Worker('./worker.js', { type: 'module' })
  let id = 0,
    dead = false
  const pending = new Map()
  function close(reason = 'Cancelled') {
    worker.terminate()
    dead = true
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer)
      reject(Error(reason))
    }
    pending.clear()
  }
  worker.onerror = (e) => {
    e.preventDefault()
    close('Worker failed. Check this file or reload the page.')
  }
  worker.onmessage = ({ data }) => {
    const task = pending.get(data.id)
    if (!task) return
    clearTimeout(task.timer)
    pending.delete(data.id)
    data.error ? task.reject(Error(data.error)) : task.resolve(data.value)
  }
  function run(op, args = {}) {
    return new Promise((resolve, reject) => {
      if (dead) return reject(Error('Reopen the file to continue.'))
      const timer = setTimeout(
        () => close('Processing exceeded the time limit.'),
        op === 'fix' ? 60000 : 25000,
      )
      pending.set(++id, { resolve, reject, timer })
      worker.postMessage({ id, op, ...args })
    })
  }
  return { close, run }
}
let current
export async function task(worker, fn, label = 'Reading locally…') {
  $('#busyLabel').textContent = label
  if (current) current.close()
  const token = { close: () => worker.close() }
  current = token
  error(null)
  $('#busy').hidden = false
  try {
    await fn()
  } catch (e) {
    if (e.message !== 'Cancelled' && current === token) error(e)
  } finally {
    if (current === token) {
      current = null
      $('#busy').hidden = true
    }
  }
}
export function cancel() {
  current?.close()
}
export const button = (id, label, pic, style = '') =>
  '<button id="' + id + '" class="' + style + '">' + icon(pic) + label + '</button>'
