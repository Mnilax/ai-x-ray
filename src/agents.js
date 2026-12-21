import { $, $$, icon, esc, button, input, sample, modal, client, task, error, report } from './common.js'
import { metrics } from './metrics.js'

const batch = 80
let data,
  version = 0

export function cardData() {
  return data && { ...data.summary, synthetic: data.synthetic }
}

export function enter() {
  $('#actions').innerHTML =
    button('ademo', 'Sample', 'Play') + button('agentFile', 'Open log', 'FolderOpen', 'primary')
  $('#agentFile').onclick = () => input('.json,.jsonl,.ndjson', (f) => load(f))
  $('#ademo').onclick = example
  if (!data) example()
}

async function example() {
  const token = ++version
  try {
    const f = await sample('Session.jsonl')
    if (token === version && !$('#agents').hidden) await load(f, true)
  } catch (e) {
    if (token === version) error(e)
  }
}

export async function load(file, demo = false) {
  ++version
  const w = client()
  await task(w, async () => {
    try {
      data = { ...(await w.run('agents', { file })), synthetic: demo }
      renderAudit(file.name, demo, data)
    } finally {
      w.close()
    }
  })
}

const statusTone = (state) => (state === 'Failed' ? 'error' : state === 'Succeeded' ? 'ok' : 'unknown')
function usage(tokens) {
  const entries = Object.entries(tokens)
  const labels = {
    input: 'Input',
    output: 'Output',
    cached: 'Cached',
    cacheRead: 'Cache read',
    cacheWrite: 'Cache write',
  }
  return (
    entries
      .map(
        ([
          agent,
          stats,
        ]) => `<div class="usage-source">${agent === 'codex' ? 'Codex · latest snapshot' : 'Claude Code · summed by message'}</div>
 <dl>${Object.entries(stats)
   .map(([key, n]) => `<div><dt>${labels[key]}</dt><dd>${n.toLocaleString('en-US')}</dd></div>`)
   .join('')}</dl>`,
      )
      .join('') || '<p>No usage counters recorded.</p>'
  )
}

function renderAudit(filename, demo, { summary: s, events, unknown }) {
  $('#agents').innerHTML =
    metrics([
      {
        icon: 'Terminal',
        label: 'Tool calls',
        value: events.length,
        hint: 'All operations',
        tone: 'blue',
        action: 'all',
      },
      {
        icon: 'TriangleAlert',
        label: 'Failed',
        value: s.failed,
        hint: 'Recorded errors',
        tone: 'coral',
        action: 'failed',
      },
      {
        icon: 'RefreshCw',
        label: 'Repeats',
        value: s.repeats,
        hint: 'Identical inputs',
        tone: 'violet',
        action: 'repeats',
      },
      {
        icon: 'CircleHelp',
        label: 'Missing results',
        value: s.missing,
        hint: 'Unmatched calls',
        tone: 'amber',
        action: 'missing',
      },
    ]) +
    `<article class="card audit-panel">
 <div class="tools row">${icon('Braces', 20)}<strong title="${esc(filename)}">${esc(filename)}</strong>${demo ? '<span class="tag">Synthetic sample</span>' : ''}${button('summary', 'Anonymous report', 'Download', 'bare')}</div>
 <div class="agent-controls">
 <label class="agent-search">${icon('FileSearch', 18)}<input id="agent-search" aria-label="Search calls and output excerpts" type="search" autocomplete="off" spellcheck="false" maxlength="160" placeholder="Search text or #record"></label>
 <select id="agent-source" aria-label="Agent"><option value="">All agents</option><option>Codex</option><option>Claude Code</option></select>
 <select id="agent-state" aria-label="Outcome"><option value="">All outcomes</option><option>Succeeded</option><option>Failed</option><option value="Unconfirmed">Missing result</option><option>Result only</option></select>
 <label class="repeat-filter"><input type="checkbox" id="agent-repeat">Repeats only</label>
 <button class="link" id="all">Reset filters</button>
 </div>
 <div class="audit">
 <div class="agent-list">
 <div class="row trail"><h2>Tool timeline</h2><small id="found" role="status"></small></div>
 <div class="operation-strip" role="group" aria-label="Filter by operation">${Object.entries(
   s.operations,
 )
   .map(
     ([kind, tally]) =>
       `<button data-kind="${kind}" aria-pressed="false" title="${tally.succeeded} succeeded out of ${tally.attempts} calls">${kind}<b>${tally.attempts}</b></button>`,
   )
   .join('')}</div>
 <div id="events" role="group" aria-label="Calls in log order. Use the up and down arrow keys to navigate."></div>
 <div class="row chunk-pager" hidden>${button('page-back', 'Previous', 'ChevronLeft', 'bare')}<small id="agent-range"></small>${button('page-forward', 'Next', 'ChevronRight', 'bare')}</div>
 </div>
 <div class="detail">
 <div class="row trail inspector-nav"><h2>Evidence</h2><div class="row">
 <small id="agent-position"></small>
 <button id="agent-back" aria-label="Previous matching call">${icon('ChevronLeft')}</button>
 <button id="agent-forward" aria-label="Next matching call">${icon('ChevronRight')}</button>
 </div></div>
 <div id="record" tabindex="-1"></div>
 <div class="usage"><h3>Token usage</h3>${usage(s.tokens)}</div>
 <details><summary>Unclassified records · ${unknown.length}</summary>
 <p>${unknown.length ? 'Record numbers · ' + unknown.slice(0, 100).join(', ') + (unknown.length > 100 ? ' …' : '') : 'No unclassified records in this log.'}</p>
 <p>Record shortcuts use JSONL lines or one-based array positions. Repeats share the same agent, tool and serialized arguments. Command categories are inferred. A successful exit cannot establish what an agent understood or whether a change persisted.</p></details>
 </div></div></article>
 <div class="row hint">${icon('Info')} Excerpts can contain private text. The anonymous report includes counts for the entire log, regardless of filters.</div>`
  $('#summary').onclick = () =>
    modal(
      'Anonymous summary',
      '<p>Only counts and token totals for the full log are exported. Commands, paths, identifiers, times and excerpts stay local.</p><pre>' +
        esc(JSON.stringify(s, null, 2)) +
        '</pre>',
      () => report(s, 'agent-summary'),
    )
  bindTimeline(events)
}

function bindTimeline(events) {
  const search = $('#agent-search'),
    source = $('#agent-source'),
    state = $('#agent-state'),
    repeats = $('#agent-repeat')
  const rows = $('#events'),
    filters = $$('#agents [data-kind]'),
    shortcuts = $$('#agents [data-metric]')
  const index = events.map((e) =>
    [e.name, e.label, e.excerpt, e.time, e.kind, e.id, e.source].join('\n').toLowerCase(),
  )
  let kind = '',
    matches = [],
    cursor = -1,
    offset = -1,
    previousResults = null
  function reset(action = 'all', target) {
    kind = ''
    search.value = ''
    source.value = ''
    state.value = action === 'failed' ? 'Failed' : action === 'missing' ? 'Unconfirmed' : ''
    repeats.checked = action === 'repeats'
    filter(target)
  }
  function filter(target) {
    previousResults = null
    const q = search.value.trim().toLowerCase()
    const record = /^#\d+$/.test(q) ? Number(q.slice(1)) : null
    matches = []
    events.forEach((e, i) => {
      if (
        (kind && kind !== e.kind) ||
        (source.value && e.source !== source.value) ||
        (state.value && e.state !== state.value) ||
        (repeats.checked && !e.repeat)
      )
        return
      if (record !== null ? e.line !== record && e.resultLine !== record : !index[i].includes(q)) return
      matches.push(i)
    })
    $('#found').textContent =
      matches.length + ' of ' + events.length + (events.length === 1 ? ' call' : ' calls')
    filters.forEach((b) => b.setAttribute('aria-pressed', String(kind === b.dataset.kind)))
    const quick =
      kind || q || source.value || (repeats.checked && state.value)
        ? ''
        : repeats.checked
          ? 'repeats'
          : state.value === 'Failed'
            ? 'failed'
            : state.value === 'Unconfirmed'
              ? 'missing'
              : state.value
                ? ''
                : 'all'
    shortcuts.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.metric === quick)))
    offset = -1
    select(matches.length ? Math.max(0, matches.indexOf(target)) : -1)
  }
  function page() {
    rows.innerHTML = matches
      .slice(offset, offset + batch)
      .map((i) => {
        const e = events[i]
        return `<button id="call-${i}" data-event="${i}" tabindex="-1"><small>#${e.line}</small>
   <span><b>${e.kind}</b> · ${esc(e.source)}${e.repeat ? '<span class="repeat-badge">Repeat</span>' : ''}<code>${esc(e.label.slice(0, 110))}</code></span>
   <small class="outcome ${statusTone(e.state)}">${e.state}</small></button>`
      })
      .join('')
    rows.scrollTop = 0
    $('.chunk-pager').hidden = matches.length <= batch
    $('#page-back').disabled = offset === 0
    $('#page-forward').disabled = offset + batch >= matches.length
    $('#agent-range').textContent =
      offset + 1 + '–' + Math.min(offset + batch, matches.length) + ' of ' + matches.length
  }
  function select(pos, focus = false) {
    if (matches.length && (pos < 0 || pos >= matches.length)) return
    cursor = pos
    $('#agent-position').textContent = pos < 0 ? '' : pos + 1 + ' / ' + matches.length
    $('#agent-back').disabled = pos <= 0
    $('#agent-forward').disabled = pos < 0 || pos === matches.length - 1
    if (pos < 0) {
      rows.innerHTML =
        '<p class="no-events">No matching calls. Try a different query or reset the filters.</p>'
      $('.chunk-pager').hidden = true
      $('#record').innerHTML = '<p>No call selected.</p>'
      return
    }
    const nextOffset = Math.floor(pos / batch) * batch
    if (offset !== nextOffset) {
      offset = nextOffset
      page()
    }
    const prior = rows.querySelector('[aria-current]')
    if (prior) {
      prior.removeAttribute('aria-current')
      prior.tabIndex = -1
    }
    const i = matches[pos],
      el = $('#call-' + i)
    el.tabIndex = 0
    el.setAttribute('aria-current', 'true')
    if (focus) el.focus()
    const row = el.getBoundingClientRect(),
      scroll = rows.getBoundingClientRect()
    if (row.top < scroll.top) rows.scrollTop += row.top - scroll.top - 4
    else if (row.bottom > scroll.bottom) rows.scrollTop += row.bottom - scroll.bottom + 4
    showRecord(events, i, !!previousResults)
  }
  function follow(i) {
    if (matches.includes(i)) select(matches.indexOf(i))
    else {
      const snapshot = {
        kind,
        query: search.value,
        agent: source.value,
        state: state.value,
        repeats: repeats.checked,
        index: matches[cursor],
      }
      reset('all', i)
      previousResults = snapshot
      showRecord(events, i, true)
    }
    $('#record').focus({ preventScroll: true })
  }
  filters.forEach(
    (b) =>
      (b.onclick = () => {
        kind = kind === b.dataset.kind ? '' : b.dataset.kind
        filter()
      }),
  )
  shortcuts.forEach(
    (b) =>
      (b.onclick = () => {
        reset(b.dataset.metric)
        if (matchMedia('(max-width:710px)').matches) {
          const first = rows.querySelector('[aria-current]') || rows
          first.scrollIntoView({ block: 'center' })
          first.focus({ preventScroll: true })
        } else $('.agent-controls').scrollIntoView({ block: 'nearest' })
      }),
  )
  $('#all').onclick = () => reset()
  search.oninput = () => filter()
  search.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (matches.length) select(0, true)
    }
  }
  for (const el of [source, state, repeats]) el.onchange = () => filter()
  $('#page-back').onclick = () => select(offset - batch, true)
  $('#page-forward').onclick = () => select(offset + batch, true)
  $('#agent-back').onclick = () => select(cursor - 1)
  $('#agent-forward').onclick = () => select(cursor + 1)
  rows.onclick = (e) => {
    const target = e.target.closest('button[data-event]')
    if (!target) return
    select(matches.indexOf(+target.dataset.event))
    if (matchMedia('(max-width:710px)').matches) $('.inspector-nav').scrollIntoView({ block: 'start' })
  }
  rows.onkeydown = (e) => {
    const keys = { ArrowUp: cursor - 1, ArrowDown: cursor + 1, Home: 0, End: matches.length - 1 }
    if (Object.hasOwn(keys, e.key)) {
      e.preventDefault()
      select(keys[e.key], true)
    }
  }
  $('#record').onclick = (e) => {
    if (e.target.closest('#returnResults') && previousResults) {
      const prior = previousResults
      kind = prior.kind
      search.value = prior.query
      source.value = prior.agent
      state.value = prior.state
      repeats.checked = prior.repeats
      filter(prior.index)
      const current = rows.querySelector('[aria-current]')
      current?.focus()
      current?.scrollIntoView({ block: 'center' })
      return
    }
    const link = e.target.closest('[data-related]')
    if (link) follow(+link.dataset.related)
    if (e.target.closest('#back-to-call')) select(cursor, true)
  }
  reset()
}

function showRecord(events, i, canReturn = false) {
  const e = events[i]
  function jump(target, label) {
    return target == null
      ? ''
      : `<button class="related" data-related="${target}">${icon('RefreshCw', 14)}${label} #${events[target].line}</button>`
  }
  const nextTest =
    e.state === 'Failed' && e.kind === 'Test' && e.nextRepeat === undefined
      ? events.findIndex((other, k) => k > i && other.kind === 'Test')
      : -1
  const status = e.resultLine ? 'Result #' + e.resultLine : 'Result missing'
  const message =
    e.state === 'Unconfirmed'
      ? 'No matching result was recorded.'
      : e.state === 'Result only'
        ? 'Output is present. The log does not establish success.'
        : ''
  $('#record').innerHTML = `<div class="record-body">
 ${canReturn ? '<button class="link" id="returnResults">' + icon('ArrowLeft') + ' Return to results</button><small>Showing the full timeline for this linked call.</small>' : ''}
 <div class="eyebrow">${esc(e.source)} · ${esc(e.time || 'time unknown')}</div>
 <h2>${esc(e.name)} · #${e.line}</h2><pre tabindex="0">${esc(e.label)}</pre>
 <h3 class="record-title ${statusTone(e.state)}">${status} · ${e.state}</h3>
 ${message ? '<p>' + message + '</p>' : ''}${e.resultLine ? '<pre tabindex="0">' + esc(e.excerpt || 'No output text recorded.') + '</pre>' : ''}
 <div class="row evidence-links">${jump(e.previousRepeat, 'Previous match')}${jump(e.nextRepeat, 'Next repeat')}${nextTest >= 0 ? jump(nextTest, 'Next test') : ''}<button class="link" id="back-to-call">Show #${e.line} in timeline</button></div>
 </div>`
}
