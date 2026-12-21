import { $, $$, icon, esc, modal, client, report } from './common.js'
import { predict } from './rules.js'
import { summarize } from './verify.js'
import { metrics } from './metrics.js'

const amount = (n) => n.toLocaleString('en-US')
export function stats(doc, forecast, verified) {
  const { units, ext } = doc
  const isTable = ['xlsx', 'csv'].includes(ext)
  const graphics = units.reduce((sum, u) => sum + u.regions.length, 0)
  const count = isTable ? units.reduce((n, u) => n + u.rows, 0) : units.length
  const mainLabel = { xlsx: 'Rows', csv: 'Rows', pdf: 'Pages', pptx: 'Slides', docx: 'Sections' }[ext]
  const local = forecast.profile === 'local'
  const risk = local ? units.filter((u) => u.regions.length).length : forecast.risks.length
  const parts = isTable
    ? units.reduce((n, u) => n + (u.rows ? 1 + Math.ceil(Math.max(0, u.rows - 1000) / 999) : 0), 0)
    : ext === 'pdf'
      ? Math.ceil(count / 100)
      : 1
  const list = [
    {
      icon: isTable ? 'Rows3' : 'Files',
      label: mainLabel,
      value: amount(count),
      hint: isTable
        ? units.length + ' sheet' + (units.length === 1 ? '' : 's') + ' · Browse'
        : 'Browse ' + mainLabel.toLowerCase(),
      tone: 'blue',
      action: 'browse',
    },
    {
      icon: 'Images',
      label: 'Visuals',
      value: amount(graphics),
      hint: 'Local scan',
      tone: 'violet',
      action: 'visuals',
    },
    {
      icon: local ? 'Scan' : risk ? 'TriangleAlert' : 'CircleCheck',
      label: local ? 'With visuals' : 'Risk flags',
      value: amount(risk),
      hint: local ? 'Local only' : 'Provider forecast',
      tone: !local && risk ? 'coral' : 'mint',
      action: 'risks',
    },
    {
      icon: verified ? 'ClipboardCheck' : 'Layers',
      label: verified ? 'Rechecked' : isTable ? 'CSV parts' : 'PDF parts',
      value: amount(parts),
      hint: verified
        ? 'Local checks'
        : ext === 'pdf' && count <= 100
          ? 'Optional export'
          : 'Create fix pack',
      tone: 'mint',
      action: 'pack',
    },
  ]
  return {
    count,
    graphics,
    risk,
    parts,
    profile: forecast.profile,
    ext,
    checked: !!verified,
    html: metrics(list),
  }
}

export function browse({ doc, forecast, page, jump }, category) {
  const { units } = doc
  const risks = new Set(forecast.risks.map((r) => r.i))
  const summary =
    category === 'visuals'
      ? 'Visual inventory'
      : category === 'risks'
        ? 'Forecast locations'
        : 'Document map'
  const filtered = units
    .map((u, i) => ({ u, i }))
    .filter(({ u, i }) =>
      category === 'visuals' ? u.regions.length : category === 'risks' ? risks.has(i) : true,
    )
  modal(
    summary,
    `<p>${filtered.length} of ${units.length} locations · Select a location to open it.</p><div class="mapGrid">${filtered.map(({ u, i }) => `<button data-location="${i}" class="${risks.has(i) ? 'marked' : ''}" aria-current="${i === page}"><span>${esc(u.label)}</span><small>${u.rows != null ? amount(u.rows) + (u.rows === 1 ? ' row' : ' rows') : u.regions.length + ' visual' + (u.regions.length === 1 ? '' : 's')}</small></button>`).join('')}</div>${!filtered.length ? '<p>No matching locations detected.</p>' : ''}`,
  )
  $('#modal').classList.add('wide')
  $$('#body [data-location]').forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.location,
          issue = category === 'risks' ? forecast.risks.find((r) => r.i === i) : null
        const r = issue?.j ?? (category === 'visuals' ? 0 : null)
        const row = issue?.row || +units[i].regions[r]?.where?.match(/^R(\d+) C/)?.[1] || 1
        $('#modal').close()
        jump(i, row, r)
      }),
  )
}

export function compare(doc, profile, choose) {
  const profiles = ['claude', 'openai'].map((p) => predict(p, doc))
  modal(
    'Compare profiles',
    `<p>Both forecasts use the same local scan. Select a profile to inspect its findings.</p>
 <div class="profileCards">${profiles
   .map(
     (
       p,
     ) => `<button data-use="${p.profile}" aria-pressed="${profile === p.profile}"><strong>${esc(p.source.name)}</strong>
 <b class="${p.risks.length ? 'warning' : 'success'}">${p.blocked ? 'Upload unavailable' : p.risks.length + ' risk flag' + (p.risks.length === 1 ? '' : 's')}</b>
 <span>${esc(p.reason)}</span><small>${profile === p.profile ? 'Current profile' : 'Use this profile →'}</small></button>`,
   )
   .join('')}</div>
 <small>JSON includes detected locations and sheet labels. No provider request was made.</small>`,
    () => report({ format: doc.ext, units: doc.units, profiles }, 'file-comparison'),
  )
  $('#modal').classList.add('wide')
  $$('[data-use]').forEach(
    (b) =>
      (b.onclick = () => {
        $('#modal').close()
        choose(b.dataset.use)
      }),
  )
}

export function find({ doc, jump, engine }) {
  modal(
    'Find in document',
    `<p>Search local text across all pages, slides or rows. Image text requires OCR and is excluded.</p>
 <div class="searchBox">${icon('Search')}<input id="query" type="search" autocomplete="off" spellcheck="false" maxlength="180" aria-label="Search local text" placeholder="Type a word or value"></div>
 <small id="hitCount" role="status"></small><div class="hitList" id="hits"></div>`,
  )
  const input = $('#query'),
    list = $('#hits'),
    count = $('#hitCount')
  let ticket = 0,
    timer,
    submit = false
  input.focus()
  input.oninput = () => {
    clearTimeout(timer)
    submit = false
    const q = input.value.trim(),
      id = ++ticket
    list.replaceChildren()
    count.textContent = q ? 'Searching…' : ''
    if (!q) return
    timer = setTimeout(async () => {
      try {
        const matches = await engine.run('search', { query: q })
        if (id !== ticket || !input.isConnected) return
        count.textContent =
          matches.length === 100
            ? 'First 100 matching locations'
            : matches.length + ' matching location' + (matches.length === 1 ? '' : 's')
        list.innerHTML = matches
          .map(
            ({ i, row, snippet }, j) =>
              `<button data-hit="${j}"><strong>${esc(doc.units[i].label)}${row ? ' · Row ' + row : ''}</strong><span>${esc(snippet)}</span></button>`,
          )
          .join('')
        list.querySelectorAll('button').forEach(
          (b) =>
            (b.onclick = () => {
              const { i, row } = matches[+b.dataset.hit]
              $('#modal').close()
              jump(i, row || 1, null)
            }),
        )
        if (submit) list.firstElementChild?.click()
      } catch (e) {
        if (id === ticket) count.textContent = e.message
      }
    }, 140)
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      submit = true
      list.firstElementChild?.click()
    }
    if (e.key === 'ArrowDown') list.firstElementChild?.focus()
  }
  $('#modal').addEventListener(
    'close',
    () => {
      clearTimeout(timer)
      ticket++
    },
    { once: true },
  )
}

export function showVerification(pack, done) {
  const { plan, files } = pack
  const initial = $('#verifyPanel')
  if (!initial || !files.length) return
  const btn = $('#verifyAll')
  const parts = $$('.part')
  function summary(result) {
    const preview = plan.kind === 'preview pages'
    const scope = preview
      ? 'Page count and rendered image presence only. Text and chart fidelity need visual review.'
      : plan.kind === 'rows'
        ? 'Values checked after CSV protection. Context rows counted once.'
        : 'Extracted text and visual object types checked in page order. Pixels were not compared.'
    initial.innerHTML = `<div class="proof ${result.complete ? '' : 'failed'}"><strong>${icon(result.complete ? 'CircleCheck' : 'TriangleAlert')}${result.complete ? 'Rechecked locally' : 'Review incomplete'}</strong>
 <p>${result.complete ? amount(result.total) + ' ' + (result.total === 1 ? plan.kind.replace(/s$/, '') : plan.kind) + ' verified · ' + result.parts + ' part' + (result.parts === 1 ? '' : 's') : 'Some parts did not match. See the list below.'}</p>
 <p>Source flags · ${result.sourceRisks} &nbsp; Part flags · ${result.flags}</p>
 ${plan.separateGraphics ? '<p class="csvCaution">CSV checks cover values only. Review graphics separately in the source workbook.</p>' : ''}
 <small>${scope} Provider delivery remains unverified.</small><button class="link" id="saveChecks">${icon('Download', 14)} Save check results</button></div>`
    initial.querySelector('#saveChecks').onclick = () => {
      const entries = result.checks.map(({ ok, risks, length }, i) => {
        const { index, first, last, repeatedContextRow } = plan.parts[i]
        return { unit: index + 1, first, last, repeatedContextRow, ok, risks, length }
      })
      const { checks, ...totals } = result
      const { blob, filename } = report(
        {
          ...totals,
          scope:
            scope + (plan.separateGraphics ? ' Review graphics separately in the source workbook.' : ''),
          entries,
        },
        'local-checks',
      )
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }
    result.checks.forEach((c, i) => {
      const b = parts[i]
      b.classList.add(c.ok ? 'good' : 'failed')
      b.querySelector('b').textContent = c.ok
        ? c.risks
          ? c.risks + (c.risks === 1 ? ' flag' : ' flags')
          : 'Checked'
        : 'Review'
      if (c.issue) {
        const s = document.createElement('small')
        s.textContent = c.issue
        b.append(s)
      }
    })
  }
  if (pack.result) {
    summary(pack.result)
    return
  }
  btn.onclick = async () => {
    let worker,
      stopped = false
    const stop = () => {
      stopped = true
      worker?.close()
    }
    const modalEl = $('#modal')
    modalEl.addEventListener('close', stop, { once: true })
    initial.innerHTML = `<div class="proof running"><strong role="status"></strong><progress aria-label="Recheck progress" value="0" max="${files.length}"></progress><button id="stopRecheck">Cancel check</button></div>`
    parts.forEach((b) => (b.disabled = true))
    const title = initial.querySelector('strong'),
      progress = initial.querySelector('progress')
    const checks = []
    $('#stopRecheck').onclick = () => {
      stop()
      modalEl.close()
    }
    try {
      for (const [i, file] of files.entries()) {
        if (stopped || !modalEl.open || !initial.isConnected) return
        title.textContent = 'Checking part ' + (i + 1) + ' of ' + files.length
        worker = client()
        try {
          await worker.run('open', { file })
          const item = await worker.run('verify', { meta: plan.parts[i], profile: plan.profile })
          checks.push(item)
        } catch (e) {
          if (stopped) return
          checks.push({ ok: false, issue: e.message })
        } finally {
          worker.close()
        }
        progress.value = i + 1
      }
      if (stopped || !modalEl.open || !initial.isConnected) return
      const result = summarize(plan, checks)
      pack.result = result
      summary(result)
      done(result)
    } finally {
      modalEl.removeEventListener('close', stop)
      parts.forEach((b) => (b.disabled = false))
    }
  }
}
