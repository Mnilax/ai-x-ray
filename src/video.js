import { $, $$, icon, esc, button, input, sample, modal, client, task, error, report } from './common.js'
import { gaps } from './logs.js'
import { metrics } from './metrics.js'

let trace, clip, logName, clipName, review, sourceSeconds, target
let gapLabel = ''
let active = 0,
  selected = 0,
  demo = false,
  sampleEpoch = 0
const time = (s) => Number(s.toFixed(3)) + 's'
const interval = ([a, b]) => time(a) + '–' + time(b)
const counted = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
const total = (ranges) => ranges.reduce((sum, [a, b]) => sum + b - a, 0)
const initialTime = (c) => c.request?.start ?? c.frames[0]?.t ?? c.audio?.start ?? 0

export function cardData() {
  return trace
    ? {
        calls: trace.calls.length,
        requests: trace.calls.filter((c) => c.request).length,
        outputs: trace.calls.filter((c) => c.output).length,
        frames: trace.calls.reduce((sum, c) => sum + c.frames.length, 0),
        overlaps: trace.calls.filter((c) => c.repeat).length,
        synthetic: demo,
      }
    : null
}

// Measure the union of intervals. A repeated request must not inflate coverage.
// A frame is a point in time and never adds coverage seconds.
function coverage() {
  const { calls } = trace
  const requests = calls.flatMap((c) => (c.request ? [[c.request.start, c.request.end]] : []))
  const audio = calls.flatMap((c) => (c.audio?.end ? [[c.audio.start, c.audio.end]] : []))
  const duration =
    sourceSeconds ??
    Math.max(
      0,
      ...calls.flatMap((c) => [
        c.request?.end || 0,
        c.audio?.end || c.audio?.start || 0,
        ...c.frames.map((f) => f.t),
      ]),
    )
  const unrequested = gaps(requests, duration)
  const noMeasuredAudio = gaps(audio, duration)
  const counts = cardData()
  return {
    duration,
    extent: sourceSeconds != null ? 'clip' : 'log',
    unrequested,
    noMeasuredAudio,
    summary: {
      ...counts,
      requests: requests.length,
      missingResults: calls.filter((c) => c.request && !c.output).length,
      unmatchedOutputs: calls.filter((c) => c.output && !c.request).length,
      inlineFrames: calls.reduce((n, c) => n + c.frames.filter((f) => f.url).length, 0),
      requestedSeconds: duration - total(unrequested),
      measuredAudioSeconds: duration - total(noMeasuredAudio),
      unmeasuredClips: calls.filter((c) => c.audio && !c.audio.end).length,
    },
  }
}

export function enter() {
  $('#actions').innerHTML =
    button('vdemo', 'Sample', 'Play') +
    button('clip', 'Open video', 'Clapperboard') +
    button('log', 'Open log', 'Braces', 'primary')
  $('#log').onclick = () => input('.json,.jsonl,.ndjson', (f) => load(f))
  $('#clip').onclick = () => input('video/*', (f) => movie(f))
  $('#vdemo').onclick = example
  if (!trace && !clip) example()
}
export function leave() {
  sampleEpoch++
  $('#player')?.pause()
  $('#audio')?.pause()
}
async function example() {
  const epoch = ++sampleEpoch
  try {
    const [f, v] = await Promise.all([sample('Signal.json'), sample('Signal.mp4')])
    if (epoch === sampleEpoch) await load(f, true, v)
  } catch (e) {
    if (epoch === sampleEpoch) error(e)
  }
}
function clearVideo() {
  if (clip) URL.revokeObjectURL(clip)
  clip = null
  clipName = null
  sourceSeconds = null
}
function movie(file, isDemo = false) {
  sampleEpoch++
  if (!file.size || file.size > 2 ** 30)
    return error(Error('Choose a browser-playable video up to 1 GiB.'))
  error(null)
  if (!isDemo && demo) {
    trace = null
    demo = false
    logName = null
  }
  clearVideo()
  clip = URL.createObjectURL(file)
  clipName = file.name
  render()
}
export function drop(files) {
  const logs = files.filter((f) => /\.(jsonl?|ndjson)$/i.test(f.name))
  const clips = files.filter((f) => !logs.includes(f))
  if (logs.length > 1 || clips.length > 1)
    return error(Error('Drop one video and one matching JSON or JSONL log.'))
  if (
    clips.length &&
    !clips[0].type.startsWith('video/') &&
    !/\.(mp4|mov|webm|m4v|ogv)$/i.test(clips[0].name)
  )
    return error(Error('Expected a video or JSON or JSONL file.'))
  if (logs.length && clips.length) {
    if (!clips[0].size || clips[0].size > 2 ** 30)
      return error(Error('Choose a non-empty video up to 1 GiB.'))
    return load(logs[0], false, clips[0])
  }
  if (logs.length) return load(logs[0])
  error(null)
  movie(clips[0])
}
async function load(file, isDemo = false, video) {
  const epoch = ++sampleEpoch
  const w = client()
  await task(w, async () => {
    try {
      const result = await w.run('videos', { file })
      if (isDemo && epoch !== sampleEpoch) return
      if (demo && !isDemo) clearVideo()
      trace = result
      logName = file.name
      demo = isDemo
      active = 0
      if (video) movie(video, isDemo)
      else render()
      for (const c of result.calls) {
        if (result !== trace) return
        if (c.audio?.url) {
          try {
            const raw = atob(c.audio.url.split(',')[1])
            const bytes = Uint8Array.from(raw, (x) => x.charCodeAt(0))
            const decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes.buffer)
            c.audio.end = c.audio.start + decoded.duration
          } catch {
            c.issues.push('Audio duration unavailable')
          }
        }
      }
      if (trace === result) {
        tracks()
        details()
      }
    } finally {
      w.close()
    }
  })
}
function render() {
  gapLabel = ''
  review = null
  selected = 0
  target = trace ? initialTime(trace.calls[active]) : 0
  $('#video').innerHTML = `<div id="videoMetrics"></div><div class="card" id="traceReview" hidden></div>
 <article class="card videoCard"><div class="tools row"><strong title="${esc(logName)}">${esc(logName || 'No trace loaded')}</strong><span class="tag">${demo ? 'Synthetic sample' : trace ? 'Imported log' : 'Local clip'}</span>${trace ? button('vreport', 'Export report', 'Download', 'bare') : ''}</div>
 <div class="players"><section><div class="row cap">${icon('Clapperboard')} Source · ${esc(clipName || 'No clip')}</div>${clip ? `<video id="player" src="${clip}" controls playsinline preload="auto"></video>` : '<div class="blank">Open the matching video to seek.</div>'}
 <div id="sourceStamp" class="row"></div><div id="traceNote" role="status"></div></section>
 <section id="received"></section></div><div id="tracks"></div></article>
 <div class="row hint">${icon('Info')}${demo ? 'Watch for the orange flash at 2.25s. The second request samples it.' : 'Match the source to the log manually. Inline media comes from the client log.'} A result cannot establish model attention or receipt.</div>`
  if (clip) {
    const player = $('#player')
    player.onloadedmetadata = () => {
      if (player !== $('#player')) return
      if (!Number.isFinite(player.duration) || !player.duration)
        return error(Error('Unknown video duration.'))
      sourceSeconds = player.duration
      tracks()
      seek(target, gapLabel)
    }
    player.onerror = () => {
      if (player !== $('#player')) return
      sourceSeconds = null
      tracks()
      error(Error('Video decoding failed. Try H.264 MP4 or WebM.'))
    }
    player.ontimeupdate = player.onseeked = () => {
      if (player !== $('#player') || !sourceSeconds) return
      if ($('#playhead')) $('#playhead').style.left = (player.currentTime / sourceSeconds) * 100 + '%'
      const stamp = $('#sourceStamp')
      const frame = !gapLabel && trace?.calls[active].frames[selected]
      const delta = frame ? player.currentTime - frame.t : null
      stamp.textContent =
        'Source ' +
        time(player.currentTime) +
        (delta == null ? '' : '   ·   Offset ' + (delta > 0 ? '+' : '') + time(delta))
    }
  }
  if (trace) $('#vreport').onclick = exportTrace
  tracks()
  details()
}
function seek(t, message = '') {
  target = t
  const player = $('#player')
  const outside = sourceSeconds != null && t >= sourceSeconds
  $('#traceNote').textContent = outside ? 'Timestamp outside this source clip.' : message
  if (player && sourceSeconds) {
    player.pause()
    if (!outside) player.currentTime = t
    player.ontimeupdate()
  }
  if ($('#playhead'))
    $('#playhead').style.left =
      Math.min(100, (t / (sourceSeconds || coverage().duration || 1)) * 100) + '%'
}
function showSource() {
  const target = $('#player') || $('#received')
  const rect = target.getBoundingClientRect()
  if (rect.top < 0 || rect.bottom > innerHeight) target.scrollIntoView({ block: 'center' })
}
function chooseGap(span, prefix) {
  gapLabel = prefix + ' · ' + interval(span)
  $$('.calls button').forEach((el) => el.setAttribute('aria-pressed', 'false'))
  $$('#tracks .on').forEach((el) => el.classList.remove('on'))
  $('#timelineSelection').textContent = gapLabel
  details()
  seek(span[0], gapLabel)
  showSource()
}
function select(i, j) {
  gapLabel = ''
  $('#timelineSelection').textContent = ''
  active = i
  selected = j ?? 0
  const c = trace.calls[i]
  details()
  $$('.calls button').forEach((el) =>
    el.setAttribute('aria-pressed', String(+el.dataset.call === active)),
  )
  $$('#tracks .track [data-call]').forEach((el) =>
    el.classList.toggle('on', +el.dataset.call === active),
  )
  seek(j == null ? initialTime(c) : c.frames[j].t)
}
function details() {
  if (!trace) {
    $('#received').innerHTML = '<p>Open a client JSON or JSONL trace to see returned frames.</p>'
    return
  }
  if (gapLabel) {
    $('#received').innerHTML =
      '<div class="gapDetail"><strong>' +
      esc(gapLabel) +
      '</strong><p>' +
      (gapLabel.startsWith('Unrequested')
        ? 'No read request covers this interval.'
        : 'No audio duration was measured here. This does not imply silence.') +
      '</p><button id="backTimeline">Back to timeline</button></div>'
    $('#backTimeline').onclick = () => $('#timelineSelection').focus()
    return
  }
  const c = trace.calls[active],
    r = c.request
  const label = c.output
    ? `Result record #${c.output.line} · ${c.frames.length} ${c.frames.length === 1 ? 'frame' : 'frames'}`
    : 'No output recorded'
  $('#received').innerHTML =
    `<div class="cap row">${icon('Layers')} Call ${active + 1} · ${esc(c.id)} ${c.repeat ? '<span class="tag overlap">Overlap</span>' : ''}</div>
 <div class="meta">${r ? 'Request record #' + r.line + ' · ' + interval([r.start, r.end]) + ' · ' + esc(r.modalities.join(' + ')) + (r.fps ? ' · ' + esc(r.fps) + ' fps' : '') : 'Request unknown'}</div>
 <div class="row frameHeader"><h2 class="returned">${label}</h2>${c.frames.length ? `<div class="row"><button id="prevFrame" aria-label="Previous frame">${icon('ChevronLeft')}</button><span id="frameIndex"></span><button id="nextFrame" aria-label="Next frame">${icon('ChevronRight')}</button></div>` : ''}</div>
 ${c.frames.length ? '<div id="framePreview"></div>' : ''}
 <div class="frames" aria-label="Logged frames">${c.frames.map((f, j) => `<button data-frame="${j}" aria-label="Frame ${j + 1} at ${time(f.t)}">${f.url ? '<img loading="lazy" src="' + esc(f.url) + '" alt="Returned frame">' : 'Unavailable'}${time(f.t)}</button>`).join('')}</div>
 ${c.audio ? `<p>Audio · ${time(c.audio.start)}–${c.audio.end ? time(c.audio.end) : 'unknown end'}</p>${c.audio.url ? `<audio id="audio" controls preload="metadata" src="${esc(c.audio.url)}"></audio>` : ''}` : ''}
 ${c.issues.map((msg) => '<p class="warning">' + esc(msg) + '</p>').join('')}`
  const buttons = $$('#received [data-frame]')
  if (!buttons.length) return
  function show(j, focus = false, seekSource = true) {
    selected = j
    const f = c.frames[j]
    const preview = $('#framePreview')
    preview.innerHTML = `${f.url ? `<img src="${esc(f.url)}" alt="Client frame at ${time(f.t)}">` : '<span>No inline image</span>'}<output>${time(f.t)}</output>`
    if (f.url)
      preview.querySelector('img').onerror = () => {
        preview.innerHTML = '<span>Could not decode the logged image.</span>'
      }
    $('#frameIndex').textContent = j + 1 + ' / ' + buttons.length
    $('#prevFrame').disabled = j === 0
    $('#nextFrame').disabled = j === buttons.length - 1
    buttons.forEach((b, k) => {
      b.classList.toggle('picked', j === k)
      b.setAttribute('aria-pressed', String(j === k))
      b.tabIndex = j === k ? 0 : -1
    })
    if (focus) buttons[j].focus({ preventScroll: true })
    const rail = $('#received .frames')
    rail.scrollLeft = buttons[j].offsetLeft - (rail.clientWidth - buttons[j].offsetWidth) / 2
    if (seekSource) seek(f.t)
  }
  buttons.forEach((el, j) => {
    el.onclick = () => show(j)
    el.onkeydown = (e) => {
      const next = { ArrowLeft: j - 1, ArrowRight: j + 1, Home: 0, End: buttons.length - 1 }[e.key]
      if (!Number.isInteger(next)) return
      e.preventDefault()
      show(Math.max(0, Math.min(next, buttons.length - 1)), true)
    }
  })
  $('#prevFrame').onclick = () => show(selected - 1)
  $('#nextFrame').onclick = () => show(selected + 1)
  show(selected, false, false)
}

function summaryCards({ duration, summary: s, unrequested, extent }) {
  const scope = extent === 'clip' ? 'source' : 'log extent'
  const data = [
    {
      icon: 'Play',
      label: 'Requested',
      value: duration ? Number(((s.requestedSeconds / duration) * 100).toFixed(1)) + '%' : '—',
      hint: time(s.requestedSeconds) + ' of ' + time(duration) + ' · ' + scope,
      tone: 'blue',
      action: 'requests',
    },
    {
      icon: 'Layers',
      label: 'Frame records',
      value: s.frames,
      hint: counted(s.inlineFrames, 'inline image'),
      tone: 'violet',
      action: 'frames',
    },
    {
      icon: 'Clapperboard',
      label: 'Measured audio',
      value: time(s.measuredAudioSeconds),
      hint: s.unmeasuredClips ? counted(s.unmeasuredClips, 'unknown length') : 'Decoded intervals',
      tone: 'mint',
      action: 'audio',
    },
    {
      icon: 'Scan',
      label: 'Unrequested',
      value: time(total(unrequested)),
      hint:
        unrequested.length +
        (unrequested.length === 1 ? ' gap' : ' gaps') +
        ' · ' +
        counted(s.missingResults, 'missing output'),
      tone: 'amber',
      action: 'gaps',
    },
  ]
  $('#videoMetrics').innerHTML = metrics(data)
  $$('#videoMetrics [data-metric]').forEach(
    (el) =>
      (el.onclick = () => {
        review = review === el.dataset.metric ? null : el.dataset.metric
        showReview()
      }),
  )
  showReview()
}
function showReview() {
  const box = $('#traceReview')
  box.hidden = !review
  $$('#videoMetrics [data-metric]').forEach((el) =>
    el.setAttribute('aria-expanded', String(el.dataset.metric === review)),
  )
  if (!review) {
    box.innerHTML = ''
    return
  }
  const { calls } = trace
  const { unrequested, noMeasuredAudio } = coverage()
  const titles = {
    requests: [
      'Read requests',
      'Overlapping seconds count once. The total includes requests with missing results.',
    ],
    frames: ['Frame records', 'A timestamp marks one sample. It cannot establish continuous coverage.'],
    audio: [
      'Audio intervals',
      'Durations use decoded audio only. Missing measurements do not imply silence.',
    ],
    gaps: [
      'Unrequested intervals',
      'No recorded request covers these spans. A request without an output still counts as a request.',
    ],
    missing: ['Missing outputs', 'These intervals were requested. The log contains no paired result.'],
    repeats: [
      'Overlapping reads',
      'Each read starts before an earlier request ends and shares time with it.',
    ],
  }
  const [heading, description] = titles[review]
  const items = []
  const add = (text, action) => items.push({ text, action })
  const showGap = (span, prefix) => {
    const label = prefix + ' · ' + interval(span) + ' · ' + time(span[1] - span[0])
    add(label, () => chooseGap(span, prefix))
  }
  if (review === 'gaps') unrequested.forEach((span) => showGap(span, 'Unrequested'))
  if (review === 'audio') noMeasuredAudio.forEach((span) => showGap(span, 'No measured audio'))
  calls.forEach((c, i) => {
    const r = c.request
    if (review === 'frames')
      c.frames.forEach((f, j) =>
        add('Call ' + (i + 1) + ' · ' + time(f.t) + (f.url ? '' : ' · No image'), () => select(i, j)),
      )
    if (review === 'audio' && c.audio)
      add(
        'Call ' +
          (i + 1) +
          ' · ' +
          time(c.audio.start) +
          '–' +
          (c.audio.end ? time(c.audio.end) : 'unknown end'),
        () => {
          select(i)
          seek(c.audio.start)
        },
      )
    if (
      r &&
      (review === 'requests' ||
        (review === 'missing' && !c.output) ||
        (review === 'repeats' && c.repeat))
    )
      add(
        'Call ' +
          (i + 1) +
          ' · ' +
          interval([r.start, r.end]) +
          (c.repeat ? ' · Overlap' : '') +
          (!c.output ? ' · Missing output' : ''),
        () => select(i),
      )
  })
  box.innerHTML = `<div class="row"><h2>${heading}</h2><button class="bare" id="closeReview" aria-label="Close trace details">${icon('X')}</button></div>
 <p>${description}</p><div id="traceChoices">${items.map(({ text }, i) => `<button data-choice="${i}">${esc(text)}${icon('ChevronRight', 14)}</button>`).join('') || '<small>No matching intervals or records.</small>'}</div>`
  $('#closeReview').onclick = () => {
    const owner = $('#videoMetrics [data-metric="' + review + '"]') || $('#' + review + 'Calls')
    review = null
    showReview()
    owner?.focus()
  }
  $$('#traceChoices button').forEach(
    (el, i) =>
      (el.onclick = () => {
        items[i].action()
        $$('#traceChoices button').forEach((b) => b.setAttribute('aria-pressed', String(el === b)))
        if (!gapLabel) showSource()
      }),
  )
}
function tracks() {
  const box = $('#tracks')
  if (!trace) {
    box.innerHTML = ''
    return
  }
  const stats = coverage()
  const { duration, extent, summary: s, unrequested } = stats
  const { calls } = trace
  summaryCards(stats)
  const strip = (name, body) => `<div class="track"><span>${name}</span><div>${body}</div></div>`
  function mark(i, a, b, cls, desc, j) {
    if (!duration || a > duration) return ''
    const left = (a / duration) * 100
    const width = Math.max(0, (Math.min(duration - a, b - a) / duration) * 100)
    return `<button tabindex="-1" data-call="${i}" ${j != null ? 'data-tick="' + j + '"' : ''} class="${cls} ${!gapLabel && i === active ? 'on' : ''}" style="left:${left}%;width:${width}%" title="${esc(desc)}" aria-label="${esc(desc)}"></button>`
  }
  const bars = calls
    .map((c, i) =>
      c.request
        ? mark(
            i,
            c.request.start,
            c.request.end,
            (c.repeat ? 'repeat ' : '') + (!c.output ? 'noResult' : ''),
            'Request ' + (i + 1) + (!c.output ? ' · Missing output' : ''),
          )
        : '',
    )
    .join('')
  const gapMarkers = duration
    ? unrequested
        .map(
          ([a, b], i) =>
            `<button class="gapMarker" tabindex="-1" data-gap="${i}" style="left:${(a / duration) * 100}%;width:${((b - a) / duration) * 100}%" title="Unrequested · ${interval([a, b])}" aria-label="Unrequested · ${interval([a, b])}"></button>`,
        )
        .join('')
    : ''
  const frameGroups = new Map()
  calls.forEach((c, i) =>
    c.frames.forEach((f, j) => {
      if (!frameGroups.has(f.t)) frameGroups.set(f.t, [])
      frameGroups.get(f.t).push({ i, j, t: f.t })
    }),
  )
  const frames = Array.from(frameGroups, ([t, group]) => {
    const { i, j } = group[0]
    return mark(
      i,
      t,
      t,
      group.length > 1 ? 'tick coincident' : 'tick',
      time(t) +
        ' · ' +
        (group.length > 1
          ? group.length + ' frames · choose call'
          : 'Call ' + (i + 1) + ' · frame ' + (j + 1)),
      j,
    )
  }).join('')
  function framePicker(group) {
    modal(
      group ? 'Frames at ' + time(group[0].t) : 'Browse frames',
      '<p>Choose the call and frame to compare with the source.</p><div class="frameChoices">' +
        (
          group ||
          Array.from(frameGroups.values())
            .flat()
            .sort((a, b) => a.t - b.t)
        )
          .map(
            ({ i, j, t }) =>
              '<button data-source-call="' +
              i +
              '" data-source-frame="' +
              j +
              '">' +
              time(t) +
              ' · Call ' +
              (i + 1) +
              ' · Frame ' +
              (j + 1) +
              '</button>',
          )
          .join('') +
        '</div>',
    )
    $('.frameChoices').onclick = (e) => {
      const choice = e.target.closest('button')
      if (!choice) return
      $('#modal').close()
      select(+choice.dataset.sourceCall, +choice.dataset.sourceFrame)
      showSource()
    }
  }
  const audio = calls
    .map((c, i) =>
      c.audio?.end ? mark(i, c.audio.start, c.audio.end, 'sound', 'Audio ' + (i + 1)) : '',
    )
    .join('')
  const current = $('#player')?.currentTime ?? target
  box.innerHTML = `<div class="row videoFilters"><strong>Trace timeline</strong>
 ${frameGroups.size ? '<button id="browseFrames">Browse frames</button>' : ''}
 <button id="repeatsCalls" ${s.overlaps ? '' : 'disabled'}>Overlaps · ${s.overlaps}</button>
 <button id="missingCalls" ${s.missingResults ? '' : 'disabled'}>Missing outputs · ${s.missingResults}</button></div>
 <div id="timelineSelection" role="status" tabindex="-1">${esc(gapLabel)}</div><div class="row calls">${calls.map((c, i) => `<button data-call="${i}" aria-pressed="${!gapLabel && i === active}" class="${c.repeat ? 'overlap' : ''} ${!c.output ? 'noResult' : ''}">${i + 1} · ${c.request ? interval([c.request.start, c.request.end]) : 'Output only'}${c.repeat ? ' ↻' : ''}</button>`).join('')}</div>
 <div class="plot">${strip('Requests', bars + gapMarkers)}${strip('Frames', frames)}${strip('Audio', audio)}<div class="cursor"><i id="playhead" style="left:${Math.min(100, (current / (duration || 1)) * 100)}%"></i></div></div>
 <div class="row traceFoot"><span>Unrequested · ${unrequested.map(interval).join(', ') || 'none'}</span><span>${counted(trace.ignored.length, 'other record')} · ${time(duration)} ${extent === 'clip' ? 'source' : 'log extent'}</span></div>`
  if ($('#browseFrames')) $('#browseFrames').onclick = () => framePicker()
  $$('#tracks [data-gap]').forEach(
    (el) =>
      (el.onclick = () => {
        const span = unrequested[+el.dataset.gap]
        chooseGap(span, 'Unrequested')
      }),
  )
  $$('#tracks [data-call]').forEach(
    (el) =>
      (el.onclick = () => {
        const i = +el.dataset.call
        if (el.dataset.tick != null) {
          const group = frameGroups.get(calls[i].frames[+el.dataset.tick].t)
          if (group.length > 1) return framePicker(group)
        }
        select(i, el.dataset.tick == null ? undefined : +el.dataset.tick)
        if (el.classList.contains('sound')) seek(calls[i].audio.start)
        showSource()
      }),
  )
  for (const key of ['repeats', 'missing'])
    $('#' + key + 'Calls').onclick = () => {
      review = key
      showReview()
      $('#traceReview').scrollIntoView({ block: 'nearest' })
      $('#traceChoices button')?.focus({ preventScroll: true })
    }
}
function exportTrace() {
  const payload = {
    synthetic: demo,
    ...coverage(),
    ignored: trace.ignored,
    calls: trace.calls.map((c) => ({
      ...c,
      frames: c.frames.map((f) => ({ timestamp_seconds: f.t, inline: !!f.url })),
      audio: c.audio
        ? { start: c.audio.start, end: c.audio.end ?? null, inline: !!c.audio.url }
        : undefined,
    })),
  }
  const { summary: s } = payload
  modal(
    'Video trace report',
    `<p>${demo ? 'Synthetic sample' : 'Imported trace'} · ${counted(s.requests, 'request')} · ${counted(s.frames, 'frame record')} · ${counted(s.missingResults, 'missing output')}</p>
 <p>Unrequested · ${payload.unrequested.map(interval).join(', ') || 'none'}<br>No measured audio · ${payload.noMeasuredAudio.map(interval).join(', ') || 'none'}</p>
 <p>JSON includes event IDs, request settings, client messages, frame timestamps and measured audio intervals. Inline media is omitted. Review before sharing.</p>`,
    () => report(payload, 'video-trace'),
  )
}
