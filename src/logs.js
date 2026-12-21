export function records(source) {
  let list
  try {
    const obj = JSON.parse(source)
    list = (Array.isArray(obj) ? obj : Array.isArray(obj?.events) ? obj.events : [obj]).map(
      (event, i) => ({ event, line: i + 1 }),
    )
  } catch {
    list = source.split(/\r?\n/).flatMap((s, i) => {
      if (!s.trim()) return []
      try {
        return [{ event: JSON.parse(s), line: i + 1 }]
      } catch {
        return [{ line: i + 1 }]
      }
    })
  }
  if (!list.length || list.length > 50000) throw Error('Use 1–50,000 JSON or JSONL records.')
  return list
}
const str = (x) => (typeof x === 'string' ? x : '')
const second = (x) => Number.isFinite(x) && x >= 0 && x <= 864000
function media(url, type) {
  if (!str(url).startsWith('data:')) return null
  const [mime] = url.slice(0, 40).split(';')
  const ok =
    type === 'image'
      ? /^data:image\/(jpeg|png)$/i.test(mime)
      : /^data:audio\/(wav|x-wav|m4a|mp4)$/i.test(mime)
  return ok && url.startsWith(mime + ';base64,') ? url : null
}
export function gaps(ranges, duration) {
  let cursor = 0
  const missing = []
  for (const [a, b] of ranges.slice().sort((x, y) => x[0] - y[0])) {
    if (a > cursor && cursor < duration) missing.push([cursor, Math.min(a, duration)])
    cursor = Math.max(cursor, b)
  }
  if (cursor < duration) missing.push([cursor, duration])
  return missing
}
export function videos(source) {
  const ids = new Map(),
    ignored = [],
    videos = new Set()
  let order = 0
  let count = 0
  for (const { event, line } of records(source)) {
    const items = Array.isArray(event?.output)
      ? event.output
      : Array.isArray(event?.input)
        ? event.input
        : [event?.item || event]
    for (const e of items) {
      const id = str(e?.call_id)
      if (
        !id ||
        !['video_read_call', 'video_read_call_output'].includes(e.type) ||
        (e.execution && e.execution !== 'client')
      ) {
        ignored.push(line)
        continue
      }
      const rec = ids.get(id) || { id, frames: [], issues: [] }
      if (e.type === 'video_read_call') {
        if (rec.request) {
          rec.issues.push('Repeated call ID or replay at record ' + line)
          continue
        }
        if (!second(e.start_seconds) || !second(e.end_seconds) || e.end_seconds <= e.start_seconds) {
          ignored.push(line)
          continue
        }
        videos.add(e.video_id || 'unknown')
        rec.request = {
          line,
          order: ++order,
          start: e.start_seconds,
          end: e.end_seconds,
          video: str(e.video_id),
          fps: e.frames?.fps,
          modalities: Array.isArray(e.modalities)
            ? e.modalities.filter((m) => ['audio', 'frames'].includes(m))
            : [],
          size: e.frames?.size,
          crop: e.frames?.crop,
          compression: e.compression,
        }
      } else {
        if (rec.output) {
          rec.issues.push('Repeated output ID or replay at record ' + line)
          continue
        }
        rec.output = { line, status: str(e.status) || 'unknown' }
        const result = e.output
        if (typeof result === 'string') rec.issues.push('Client message · ' + result.slice(0, 300))
        if (Array.isArray(result?.frames))
          for (const f of result.frames) {
            if (++count > 3000) throw Error('Use at most 3,000 frame records.')
            if (!second(f?.timestamp_seconds)) {
              rec.issues.push('Invalid frame timestamp')
              continue
            }
            const t = f.timestamp_seconds
            if (rec.frames.at(-1)?.t >= t) rec.issues.push('Frame timestamps out of order')
            rec.frames.push({ t, url: media(f.image_url, 'image') })
          }
        if (second(result?.audio?.start_seconds)) {
          const a = result.audio
          rec.audio = { start: a.start_seconds, url: media(a.audio_url, 'sound') }
        }
      }
      ids.set(id, rec)
    }
  }
  if (!ids.size || ids.size > 500 || videos.size > 1)
    throw Error('Choose a single video with 1–500 client video_read calls or outputs.')
  const calls = [...ids.values()].sort(
    (a, b) => (a.request?.order ?? Infinity) - (b.request?.order ?? Infinity),
  )
  for (const [i, c] of calls.entries()) {
    const r = c.request
    if (!r) c.issues.push('No matching request')
    if (!c.output) c.issues.push('No matching result')
    if (c.output && c.output.status !== 'completed') c.issues.push('Completion unconfirmed')
    if (r) {
      c.repeat = calls
        .slice(0, i)
        .some((p) => p.request && p.request.start < r.end && p.request.end > r.start)
      if (c.frames.some((f) => f.t < r.start || f.t >= r.end)) c.issues.push('Frame outside request')
      if (c.output && r.modalities.includes('frames') && !c.frames.length)
        c.issues.push('No frames logged')
      if (c.output && r.modalities.includes('audio') && !c.audio) c.issues.push('No audio logged')
    }
    if (c.frames.some((f) => !f.url) || (c.audio && !c.audio.url))
      c.issues.push('Media missing or unsupported')
  }
  return { calls, ignored }
}
function classify(name, args) {
  const cmd = str(args.cmd || args.command || args.input)
  const label = str(args.file_path || args.path || args.pattern) || cmd || name
  let kind = 'Other'
  if (
    ['Read', 'read_file'].includes(name) ||
    /^\s*(cat|head|tail|Get-Content|type)\s+[^|;&]+$/i.test(cmd)
  )
    kind = 'Read'
  else if (
    ['Grep', 'Glob', 'search'].includes(name) ||
    /^\s*(rg|grep|Select-String|git grep)\s/i.test(cmd)
  )
    kind = 'Search'
  else if (
    ['Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'apply_patch'].includes(name) ||
    /^\s*(apply_patch|Set-Content|Add-Content)\b/i.test(cmd)
  )
    kind = 'Edit'
  else if (
    /^\s*(npm (run )?test|pnpm (run )?test|yarn test|npx (playwright test|vitest|jest)|pytest|python -m (pytest|unittest)|node --test|cargo test|go test)\b/.test(
      cmd,
    )
  )
    kind = 'Test'
  return { kind, label: label.slice(0, 1000) }
}
function output(e) {
  const data = e.output ?? e.content ?? e.aggregated_output
  const raw = Array.isArray(data)
    ? data.map((v) => str(v?.text)).join('\n')
    : str(data) || str(data?.output)
  const match = raw.match(
    /^(?:(?:Chunk ID: [^\n]*|Wall time: [^\n]*)\r?\n)*(?:Process exited with code|Exit code:)\s*(-?\d+)\b/i,
  )
  const code = e.exit_code ?? data?.exit_code ?? (match ? +match[1] : null)
  const state =
    e.type === 'tool_result'
      ? e.is_error
        ? 'Failed'
        : 'Succeeded'
      : typeof e.success === 'boolean'
        ? e.success
          ? 'Succeeded'
          : 'Failed'
        : code != null
          ? code === 0
            ? 'Succeeded'
            : 'Failed'
          : /^Success\. Updated/.test(raw)
            ? 'Succeeded'
            : 'Result only'
  return { state, excerpt: raw.slice(0, 1200) }
}
export function agents(source) {
  const calls = [],
    results = new Map(),
    unknown = [],
    seen = new Map(),
    usage = new Map()
  let codexTotal
  for (const { event: e, line } of records(source)) {
    if (!e) {
      unknown.push(line)
      continue
    }
    const p = e.payload || e
    if (p.type === 'token_count' && p.info?.total_token_usage) {
      codexTotal = p.info.total_token_usage
      continue
    }
    if (e.message?.usage) usage.set(e.message.id || line, e.message.usage)
    const blocks = Array.isArray(e.message?.content) ? e.message.content : [p]
    let known = !!e.message?.usage
    for (const b of blocks) {
      if (!b) continue
      if (['function_call', 'custom_tool_call', 'tool_use'].includes(b.type)) {
        const id = str(b.call_id || b.id)
        let args = b.input || {}
        let inputsKnown = b.input != null || b.arguments != null
        if (typeof args === 'string') args = { input: args }
        try {
          if (b.arguments != null)
            args = typeof b.arguments === 'string' ? JSON.parse(b.arguments) : b.arguments
        } catch {
          args = {}
          inputsKnown = false
        }
        const name = str(b.name) || 'Unknown'
        const agent = b.type === 'tool_use' ? 'Claude Code' : 'Codex'
        const key = JSON.stringify([agent, name, args])
        const previous = inputsKnown ? seen.get(key) : undefined
        if (previous !== undefined) calls[previous].nextRepeat = calls.length
        calls.push({
          id,
          line,
          time: str(e.timestamp),
          source: agent,
          name,
          ...classify(name, args || {}),
          repeat: previous !== undefined,
          previousRepeat: previous,
        })
        if (inputsKnown) seen.set(key, calls.length - 1)
        known = true
      } else if (
        [
          'function_call_output',
          'custom_tool_call_output',
          'tool_result',
          'exec_command_end',
          'patch_apply_end',
        ].includes(b.type)
      ) {
        const rawId = str(b.tool_use_id || b.call_id)
        const agent = b.type === 'tool_result' ? 'Claude Code' : 'Codex'
        const id = rawId && agent + '/' + rawId
        if (id) {
          const result = { line, ...output(b), explicit: b.exit_code != null || b.success != null }
          if (
            !results.has(id) ||
            result.explicit ||
            (!results.get(id).explicit && result.state !== 'Result only')
          )
            results.set(id, result)
          known = true
        }
      }
    }
    if (!known) unknown.push(line)
  }
  if (!calls.length || calls.length > 5000)
    throw Error('Choose a Codex or Claude Code log with 1–5,000 tool calls.')
  const events = calls.map((c) => {
    const key = c.source + '/' + c.id
    const result = results.get(key)
    results.delete(key)
    return { ...c, state: 'Unconfirmed', ...result, resultLine: result?.line, line: c.line }
  })
  unknown.push(...Array.from(results.values(), (r) => r.line))
  const safe = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0)
  const tokens = {}
  if (codexTotal)
    tokens.codex = {
      input: safe(codexTotal.input_tokens),
      output: safe(codexTotal.output_tokens),
      cached: safe(codexTotal.cached_input_tokens),
    }
  if (usage.size)
    tokens.claude = [...usage.values()].reduce(
      (s, u) => ({
        input: s.input + safe(u.input_tokens),
        output: s.output + safe(u.output_tokens),
        cacheRead: s.cacheRead + safe(u.cache_read_input_tokens),
        cacheWrite: s.cacheWrite + safe(u.cache_creation_input_tokens),
      }),
      { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    )
  const count = (fn) => events.filter(fn).length
  const operations = {}
  for (const kind of ['Read', 'Search', 'Edit', 'Test', 'Other']) {
    const list = events.filter((e) => e.kind === kind)
    operations[kind] = {
      attempts: list.length,
      succeeded: list.filter((e) => e.state === 'Succeeded').length,
    }
  }
  const summary = {
    operations,
    tokens,
    repeats: count((e) => e.repeat),
    failed: count((e) => e.state === 'Failed'),
    missing: count((e) => !e.resultLine),
    unclassifiedRecords: unknown.length,
  }
  return { events, summary, unknown }
}
