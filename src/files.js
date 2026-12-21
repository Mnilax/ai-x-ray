import { $, $$, icon, esc, button, input, sample, modal, client, task, error } from './common.js'
import { stats, browse, compare, find, showVerification } from './inspection.js'
import { batch } from './batch.js'
import { predict } from './rules.js'
let doc,
  engine,
  page = 0,
  start = 1,
  view,
  urls = [],
  forecast,
  source,
  demo,
  version = 0,
  expanded = false,
  stack = false,
  zoom = 100,
  lastPack,
  selected,
  openVersion = 0,
  metricsKey = '',
  sourceId = 0
const examples = [
  'Northline-101.pdf',
  'Northline-100.pdf',
  'Briefing.pptx',
  'Memo.docx',
  'Orders.xlsx',
  'Orders.csv',
]
const clear = () => {
  urls.forEach((u) => URL.revokeObjectURL(u))
  urls = []
}
const url = (b) => {
  const u = URL.createObjectURL(b)
  urls.push(u)
  return u
}
const profile = () => $('#profile').value
const target = (i) => doc.units[i]
const sheet = () => ['csv', 'xlsx'].includes(doc.ext)
export function cardData() {
  if (!doc) return null
  const { html, ...data } = stats(
    doc,
    forecast,
    source === lastPack?.original && lastPack?.result?.complete,
  )
  return { ...data, synthetic: demo }
}
function setProfile(value) {
  $('#profile').value = value
  $('#profile').dispatchEvent(new Event('change'))
}
async function jump(i, row = 1, selected = null) {
  await go(i, row, selected)
  $('#stage').focus()
}
function locationTools() {
  return { doc, engine, forecast, page, jump }
}
export function init() {
  const narrow = matchMedia('(max-width:930px)')
  const controls = $('.profile')
  function placeProfile() {
    if (narrow.matches) $('.layout').prepend(controls)
    else $('#inspector').prepend(controls)
  }
  narrow.addEventListener('change', placeProfile)
  placeProfile()
  $('#find').innerHTML = icon('Search', 18)
  $('#find').onclick = () => doc && find(locationTools())
  $('#compareProfiles').onclick = () => doc && compare(doc, profile(), setProfile)
  $('#next-zoom').setAttribute('aria-label', 'Zoom')
  const comparison = SLComponent.mount($('.sl-component'), {
    onChange: ({ compareState }) => {
      stack = compareState === 'stacked'
      display()
    },
  })
  comparison.setCompareState('compared')
  MatteSlider.mount($('.sl-slider'), {
    onChange: ([v]) => {
      zoom = v
      $('#stage').style.setProperty('--zoom', v / 100)
    },
  })
  $('#profile').onchange = () => {
    if (doc) {
      if (!sheet()) selected = null
      if (lastPack && source === lastPack.original && profile() !== lastPack.plan.profile)
        lastPack = null
      refresh()
    }
  }
  $('#expand').innerHTML = icon('Maximize2')
  $('#expand').onclick = () => {
    expanded = !expanded
    $('#expand').setAttribute('aria-pressed', String(expanded))
    $('.layout').classList.toggle('expanded', expanded)
    $('#expand').innerHTML = icon(expanded ? 'Minimize2' : 'Maximize2')
    $('#expand').setAttribute('aria-label', expanded ? 'Restore viewer' : 'Expand viewer')
    if (narrow.matches) $('.viewer').scrollIntoView({ block: 'start' })
  }
  $('#stage').onkeydown = (e) => {
    if (e.target !== $('#stage')) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      move(e.key === 'ArrowRight' ? 1 : -1)
    }
  }
  document.addEventListener('keydown', (e) => {
    if (expanded && e.key === 'Escape' && !$('dialog[open]')) $('#expand').click()
  })
}
export function scanBatch(files) {
  batch((file, profile) => open(file, false, false, { profile }), files)
}
export function enter() {
  $('#actions').innerHTML =
    `<button id="batch" aria-label="Batch review" title="Batch review · Up to 20 files">${icon('Grid2X2')}<span>Batch</span></button><label class="picker">${icon('Layers')}Samples ${icon('ChevronDown', 15)}<select id="samples" aria-label="Open a sample"><option value="">Samples</option>${examples.map((n) => '<option>' + n + '</option>').join('')}</select></label>${button('open', 'Open file', 'FolderOpen', 'primary')}`
  $('#batch').onclick = () => scanBatch()
  $('#open').onclick = () => input('.pdf,.docx,.pptx,.csv,.xlsx', (f) => open(f))
  $('#samples').onchange = (e) => {
    if (e.target.value) loadSample(e.target.value)
    e.target.value = ''
  }
  if (!doc) loadSample(examples[0])
}
async function loadSample(name, position) {
  if (!doc) $('#firstLoad strong').textContent = 'Opening the sample document…'
  const request = ++openVersion
  try {
    const file = await sample(name)
    if (request === openVersion && !$('#files').hidden) await open(file, true, false, position)
  } catch (e) {
    if (request !== openVersion || $('#files').hidden) return
    if (!doc) $('#firstLoad strong').textContent = 'Choose a file or retry from Samples.'
    error(e)
  }
}
export async function open(file, isSample = false, keep = false, position = {}) {
  ++openVersion
  const next = client()
  await task(next, async () => {
    const parsed = await next.run('open', { file })
    const i = Math.min(position?.page || 0, parsed.units.length - 1)
    const row = position?.start || 1
    const first = await next.run('view', { i, start: row })
    engine?.close()
    engine = next
    if (position.profile) $('#profile').value = position.profile
    doc = parsed
    source = file
    demo = isSample
    page = i
    start = row
    sourceId++
    selected = null
    version++
    if (!keep) lastPack = null
    if (keep && lastPack) $('#profile').value = lastPack.plan.profile
    view = first
    refresh()
    $('#live').textContent =
      file.name +
      ' loaded. ' +
      forecast.risks.length +
      (forecast.risks.length === 1 ? ' potential loss.' : ' potential losses.')
  })
  if (engine !== next) next.close()
  if (!doc && !$('#files').hidden)
    $('#firstLoad strong').textContent = 'Choose a file or retry from Samples.'
}
function move(d) {
  if (!doc) return
  if (view.rows) {
    const row = start + 40 * d
    if (d < 0 && start > 1) return go(page, Math.max(1, row))
    if (row > 0 && row <= target(page).rows) return go(page, row)
    if (d < 0 && page > 0)
      return go(page - 1, 1 + 40 * Math.floor(Math.max(0, target(page - 1).rows - 1) / 40))
  }
  if (page + d >= 0 && page + d < doc.units.length) go(page + d)
}
async function go(i, row = 1, focus = null) {
  const v = ++version
  const pos = Math.max(1, Math.min(row, target(i).rows || 1))
  try {
    const next = await engine.run('view', { i, start: pos, selected: focus })
    if (v !== version) return
    page = i
    start = pos
    selected = focus
    view = next
    refresh()
    $('#live').textContent = target(page).label + ' loaded'
  } catch (e) {
    error(e)
  }
}
function refresh() {
  $('#firstLoad').hidden = true
  $('.layout').hidden = false
  forecast = predict(profile(), doc)
  const { units, ext } = doc
  const type = ext === 'pdf' ? 'pages' : ext === 'pptx' ? 'slides' : sheet() ? 'sheets' : 'sections'
  $('#filename').innerHTML =
    `<span class="docicon ${ext}">${icon(sheet() ? 'FileSpreadsheet' : 'FileText', 22)}</span><div class="truncate"><strong title="${esc(source.name)}">${esc(source.name)}</strong><small>${units.length} ${units.length === 1 ? type.slice(0, -1) : type} · ${(source.size / 1024).toFixed(0)} KB</small></div>${demo ? '<a class="tag" href="./samples/' + esc(source.name) + '" download title="Save sample file">Sample ' + icon('Download', 13) + '</a>' : ''}`
  display()
  pager()
  inspector()
  const twin = demo && ext === 'pdf'
  const original = lastPack && source === lastPack.original
  const proof = original && lastPack.result?.complete
  const info = stats(doc, forecast, proof)
  const key = [sourceId, profile(), !!proof].join('-')
  if (metricsKey !== key) {
    $('#fileMetrics').innerHTML = info.html
    metricsKey = key
    $('#fileMetrics').onclick = (e) => {
      const action = e.target.closest('[data-metric]')?.dataset.metric
      if (!action) return
      if (action === 'pack') return proof ? showPack(lastPack) : $('#fix')?.click()
      if (action === 'risks' && profile() === 'local') return browse(locationTools(), 'visuals')
      if (action === 'risks' && !forecast.risks.length) return $('#compareProfiles').click()
      browse(locationTools(), action)
    }
  }
  $('#twinHost').hidden = !twin
  if (twin) {
    const first = units.length === 100
    const focused = $('#twinHost').contains(document.activeElement)
    $('#twinHost').innerHTML =
      '<span>Pages</span>' +
      [100, 101]
        .map(
          (n) =>
            '<button id="' +
            (units.length === n ? 'currentTwin' : 'twin') +
            '" aria-pressed="' +
            (units.length === n) +
            '">' +
            n +
            '</button>',
        )
        .join('')
    if (focused) $('#currentTwin').focus({ preventScroll: true })
    $('#twin').onclick = () => loadSample(examples[first ? 0 : 1], { page })
  }
  const state = $('#rechecked')
  state.hidden = !lastPack
  if (!lastPack) state.replaceChildren()
  if (lastPack) {
    const result = lastPack.result
    state.innerHTML =
      (original
        ? '<span>' +
          icon(proof ? 'CircleCheck' : 'Layers') +
          (proof
            ? 'Rechecked locally · ' +
              result.total +
              ' ' +
              (result.total === 1 ? result.kind.replace(/s$/, '') : result.kind)
            : result
              ? 'Review incomplete'
              : 'Fix pack ready') +
          '</span>'
        : button('restore', 'Back to original', 'ArrowLeft', 'link')) +
      button('again', 'Reopen fix pack', 'Layers', 'link')
    $('#again').onclick = () => showPack(lastPack)
    if (!original)
      $('#restore').onclick = () => open(lastPack.original, lastPack.demo, true, lastPack.position)
  }
  $('#foot').innerHTML =
    `<div class="row hint">${icon('Info')}<span>${twin && profile() === 'claude' ? 'One blank page changes how Claude processes every page.' : sheet() ? 'Rows include empty records. Formula results use stored values.' : ext === 'pdf' ? 'Visual regions are PDF objects. Vector paths are grouped by page.' : 'Reconstructed layout. Check charts, formatting and unsupported shapes in your editor.'}</span></div>`
}
function table(data, projected) {
  const limit = projected ? forecast.limit : null
  return `<div class="tablewrap"><table><tbody>${data
    .map(
      (r, j) =>
        `<tr class="${limit && j + start > limit ? 'excluded' : ''}"><th>${j + start}</th>${
          limit && j + start > limit
            ? '<td colspan="100">Outside window</td>'
            : r
                .slice(0, 40)
                .map((v) => '<td>' + esc(v.slice(0, 500)) + '</td>')
                .join('')
        }</tr>`,
    )
    .join('')}</tbody></table></div>`
}
function overlay(regions, mask) {
  return regions
    .slice(0, 100)
    .map(({ box, kind }, j) => {
      if (!box) return ''
      const [x, y, r, b] = box
      const label = kind + (mask ? ' excluded' : '')
      return `<button type="button" class="region ${mask ? 'mask' : ''} ${selected === j ? 'selected' : ''}" data-region="${j}" style="left:${100 * x}%;top:${100 * y}%;width:${100 * (r - x)}%;height:${100 * (b - y)}%" aria-label="${label} ${j + 1}">${mask ? icon('ImageOff', 24) + '<span>' + label + '</span>' : ''}</button>`
    })
    .join('')
}
function display() {
  if (!view) return
  clear()
  const unit = target(page),
    local = profile() === 'local',
    loss = !forecast.visual,
    blocked = forecast.blocked
  const image = view.image ? url(view.image) : '',
    base = view.plain ? url(view.plain) : image
  const graphic = view.picture
    ? '<figure><img alt="Sheet graphic" src="' +
      url(view.picture) +
      '"><figcaption>' +
      esc(view.location) +
      '</figcaption></figure>'
    : ''
  const original = view.rows
    ? graphic + table(view.rows, false)
    : `<img src="${image}" alt="Source ${esc(unit.label)}">${loss && !blocked ? overlay(unit.regions, false) : ''}`
  const omitted =
    view.picture && !local
      ? '<div class="graphicNotice">' +
        icon('ImageOff', 22) +
        '<strong>Graphic excluded</strong><small>' +
        esc(view.location) +
        '</small></div>'
      : ''
  const right = blocked
    ? '<div class="blank">Unsupported upload</div>'
    : view.rows
      ? omitted + table(view.rows, true)
      : local || (loss && doc.ext !== 'pdf')
        ? `<pre>${esc(view.text || 'No extracted text')}</pre>`
        : `<img src="${loss ? base : image}" alt="Illustrative representation">${loss ? overlay(unit.regions, true) : ''}`
  const same = !view.rows && !blocked && !local && (!loss || doc.ext === 'pdf')
  const optical = stack && same
  const label = local ? 'Extracted data' : view.rows ? 'Predicted row window' : 'Predicted input'
  const s = $('#stage')
  s.dataset.label = label
  s.className = optical ? 'stack' : stack ? 'vertical' : ''
  s.style.setProperty('--zoom', zoom / 100)
  const head = `<div class="captions"><span>${icon('Eye', 16)}Original</span><span>${icon('Scan', 16)}${label}</span></div>`
  s.innerHTML = `${head}<div class="spread"><div class="pane"><div class="paper">${original}${optical ? '<div class="over">' + right + '</div>' : ''}</div></div>${optical ? '' : '<div class="pane" data-label="' + label + '"><div class="paper">' + right + '</div></div>'}</div>${optical ? '<input id="wipe" aria-label="Comparison boundary" type="range" min="0" max="100" value="50">' : ''}`
  if (optical) {
    const paper = $('#stage .paper'),
      slider = $('#wipe')
    const update = () => {
      $('.over').style.setProperty('--wipe', slider.value + '%')
      paper.style.setProperty('--boundary', slider.value + '%')
    }
    slider.oninput = update
    const drag = (e) => {
      const box = paper.getBoundingClientRect()
      slider.value = Math.max(0, Math.min(100, ((e.clientX - box.left) * 100) / box.width))
      update()
    }
    paper.onpointerdown = (e) => {
      if (e.button !== 0 || e.target.closest('button:not(.grip)')) return
      paper.setPointerCapture(e.pointerId)
      drag(e)
    }
    paper.onpointermove = (e) => {
      if (paper.hasPointerCapture(e.pointerId)) drag(e)
    }
    paper.insertAdjacentHTML('beforeend', '<span aria-hidden="true" class="seam"><i>↔</i></span>')
  }
  $$('.region').forEach(
    (el) =>
      (el.onclick = () => {
        const region = unit.regions[+el.dataset.region]
        modal(
          region.kind + ' · ' + unit.label,
          `<p>${esc(forecast.reason)}</p><p>Local object bounds · ${region.box.map((v) => (v * 100).toFixed(1) + '%').join(' / ')} (left, top, right, bottom)</p><p>Use the fix pack to supply this page separately.</p>`,
        )
      }),
  )
  const tables = $$('#stage .tablewrap')
  if (tables.length === 2) {
    tables.forEach((table, i) => {
      table.onscroll = () => {
        const other = tables[1 - i]
        if (other.scrollLeft !== table.scrollLeft) other.scrollLeft = table.scrollLeft
      }
    })
    const notice = $('.graphicNotice'),
      figure = $('#stage figure')
    if (notice && figure) {
      const size = () => (notice.style.height = figure.offsetHeight + 'px')
      const pic = figure.querySelector('img')
      pic.onload = size
      size()
    }
  }
  const panes = $$('.pane')
  panes.forEach(
    (p, i) =>
      (p.onscroll = () => {
        const other = panes[1 - i]
        if (other) {
          other.scrollTop = p.scrollTop
          other.scrollLeft = p.scrollLeft
        }
      }),
  )
}
function pager() {
  const n = doc.units.length,
    unit = target(page),
    isSheet = sheet()
  const prev = page > 0 || start > 1,
    next = page + 1 < n || (isSheet && start + 39 < unit.rows)
  const warnings = new Set(forecast.risks.map((r) => r.i))
  const ticks = Math.min(n, 130)
  const rail = Array.from({ length: ticks }, (_, k) => {
    let a = Math.floor((k * n) / ticks),
      b = Math.floor(((k + 1) * n) / ticks)
    const bad = doc.units.slice(a, b).some((_, j) => warnings.has(a + j))
    return `<i class="${bad ? 'bad ' : ''}${page >= a && page < b ? 'at' : ''}"></i>`
  }).join('')
  const focused = $('#pager').contains(document.activeElement) ? document.activeElement.id : null
  $('#pager').innerHTML =
    `<div class="row jump"><button class="bare" id="prev" ${prev ? '' : 'disabled'} aria-label="Previous">${icon('ChevronLeft')}</button>${isSheet ? `<select id="sheet" aria-label="Sheet">${doc.units.map((u, i) => `<option value="${i}" ${i === page ? 'selected' : ''}>${esc(u.label)}</option>`).join('')}</select>Row` : doc.ext === 'pptx' ? 'Slide' : doc.ext === 'docx' ? 'Section' : 'Page'}<input type="number" id="jump" aria-label="Jump to position" min="1" max="${isSheet ? unit.rows : n}" value="${isSheet ? start : page + 1}"> / ${isSheet ? unit.rows : n}<button class="bare" id="next" ${next ? '' : 'disabled'} aria-label="Next">${icon('ChevronRight')}</button></div>${!isSheet && n > 1 ? `<label class="rail">${rail}<input type="range" id="rail" aria-label="Page map" min="1" max="${n}" value="${page + 1}"></label>` : ''}${!isSheet ? button('text', 'Text', 'ScanText', 'bare') : ''}`
  $('#prev').onclick = () => move(-1)
  $('#next').onclick = () => move(1)
  if (isSheet) $('#sheet').onchange = (e) => go(+e.target.value)
  else
    $('#text').onclick = () =>
      modal(
        'Local text · ' + unit.label,
        '<pre>' + esc(view.text || 'No searchable text found. OCR is not applied.') + '</pre>',
      )
  const jump = (e) => {
    const x = +e.target.value
    if (!Number.isInteger(x)) {
      e.target.value = isSheet ? start : page + 1
      return
    }
    if (x >= 1 && x <= (isSheet ? unit.rows : n)) go(isSheet ? page : x - 1, isSheet ? x : 1)
    else e.target.value = isSheet ? start : page + 1
  }
  $('#jump').onchange = jump
  $('#jump').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      jump(e)
    }
  }
  if ($('#rail')) $('#rail').onchange = jump
  if (focused) ($('#pager #' + focused + ':enabled') || $('#jump')).focus({ preventScroll: true })
}
function inspector() {
  const { risks, reason, source: provider, checked } = forecast
  const count = risks.length,
    local = profile() === 'local',
    unit = target(page)
  const items = local
    ? doc.units.flatMap((u, i) => u.regions.map((r, j) => ({ i, j, title: r.kind })))
    : risks
  const current = items.findIndex(
    ({ i, j, row }) =>
      i === page &&
      (row ? start >= row && selected == null : selected != null ? selected === j : !sheet()),
  )
  const note = sheet()
    ? 'Split into CSV files with row maps and original values.'
    : doc.ext === 'pdf'
      ? doc.units.length <= 100
        ? 'Optional export · Save the PDF and a PNG of this page.'
        : 'Split at 100 pages and include the selected page as a PNG.'
      : 'Export page previews, text and available graphics.'
  $('#verdict').innerHTML = `<div class="assessment">
 <div class="eyebrow">${local ? 'Local result' : 'Documented forecast'}</div>
 <h2 class="${count ? 'warning' : ''}">${icon(count ? 'TriangleAlert' : local ? 'Scan' : 'CircleCheck', 22)}${local ? 'Structure only' : forecast.blocked ? 'Upload unavailable' : count ? count + ' potential loss' + (count === 1 ? '' : 'es') : 'No flagged losses'}</h2>
 <p>${esc(reason)}</p>
 ${provider.url ? `<a href="${provider.url}" target="_blank" rel="noreferrer">Source · ${checked} ${icon('ArrowUpRight', 14)}</a>` : ''}
 </div><div class="findings"><div class="row"><strong>${items.length ? 'Locations' : 'Local scan'}</strong><small>Visuals · ${doc.units.reduce((n, u) => n + u.regions.length, 0)}</small></div>
 <div class="issues">${
   items.length
     ? items
         .slice(0, 300)
         .map(
           ({ i, j, title, row }, k) =>
             `<button data-issue="${k}" aria-current="${k === current}" class="issue ${k === current ? 'here' : ''}">${icon(row ? 'FileSpreadsheet' : count ? 'ImageOff' : 'Eye', 18)}<span>${esc(title)}<small>${esc(target(i).label)} ${esc(target(i).regions[j]?.where)}</small></span>${icon('ChevronRight')}</button>`,
         )
         .join('')
     : '<p>' +
       esc(unit.label) +
       ' · ' +
       unit.regions.length +
       (unit.regions.length === 1 ? ' detected graphic' : ' detected graphics') +
       (unit.rows != null ? ' · ' + unit.rows + (unit.rows === 1 ? ' row' : ' rows') : '') +
       '</p>'
 }${items.length > 300 ? '<small>First 300 shown. Full list in report.</small>' : ''}</div></div>
 <div class="fix"><p>${note}</p>${button('fix', doc.ext === 'pdf' && doc.units.length <= 100 ? 'Export pack' : 'Create fix pack', 'Wrench', 'primary')}</div>`
  const active = $('.issue.here')
  if (active) {
    const list = $('.issues')
    if (active.offsetTop + active.offsetHeight > list.clientHeight) list.scrollTop = active.offsetTop - 4
  }
  $$('.issue').forEach(
    (el) =>
      (el.onclick = async () => {
        const { i, row, j } = items[+el.dataset.issue]
        const anchor = target(i).regions[j]?.where?.match(/^R(\d+) C/)
        await go(i, row || Number(anchor?.[1]) || 1, j)
        $('#stage').focus()
        if (innerWidth < 950) $('#stage').scrollIntoView({ block: 'center' })
      }),
  )
  $('#fix').onclick = async () => {
    const origin = source,
      mode = profile(),
      position = { page, start }
    const w = client()
    await task(
      w,
      async () => {
        try {
          await w.run('open', { file: origin })
          const pack = await w.run('fix', { profile: mode, i: position.page })
          if (origin !== source || mode !== profile()) return
          Object.assign(pack, { original: origin, demo, position })
          lastPack = pack
          refresh()
          showPack(pack)
        } finally {
          w.close()
        }
      },
      'Building fix pack…',
    )
  }
}
function showPack(pack) {
  const csv = pack.files.some((f) => f.name.endsWith('.csv'))
  modal(
    'Fix pack ready',
    `<p>${pack.map.length} ${pack.map.length === 1 ? 'file' : 'files'} with a source map and check questions. Open a part below or verify the full set.</p>${csv ? '<p class="notice">Row 1 repeats as context after the first part. Formula-like values get an apostrophe. Import CSV as text. Use exact JSON for unmodified parsed values.</p>' : pack.plan.kind === 'pages' ? '<small>Includes a PNG of the selected page. Only open files you trust.</small>' : '<small>Reconstructed previews need a visual check against your original.</small>'}
 <div id="verifyPanel">${pack.files.length ? button('verifyAll', 'Recheck all · ' + pack.files.length, 'ClipboardCheck', 'primary') : '<p>No non-empty parts to recheck.</p>'}</div>
 <div class="parts">${pack.files.map((file, i) => `<button class="part" data-i="${i}">${icon('FileSearch')}${esc(file.name)} <b>Recheck</b></button>`).join('')}</div>
 <details><summary>Questions to ask after attaching</summary>${pack.questions
   .slice(0, 2)
   .map((q) => '<p>' + esc(q) + '</p>')
   .join(
     '',
   )}</details><small>ZIP · ${(pack.zip.size / 1024).toFixed(0)} KB · includes original content</small>`,
    () => ({ blob: pack.zip, filename: 'x-ray-fix.zip' }),
  )
  showVerification(pack, () => {
    if (pack === lastPack) refresh()
  })
  $$('.part').forEach(
    (b) =>
      (b.onclick = () => {
        $('#modal').close()
        open(pack.files[+b.dataset.i], false, true)
      }),
  )
}
