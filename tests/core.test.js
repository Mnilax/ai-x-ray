import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as file } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { predict, ranges } from '../src/rules.js'
import { openOffice } from '../src/office.js'
import { agents, videos, gaps } from '../src/logs.js'
const sample = (n) => file('public/samples/' + n)
const pdf = (n) => ({
  ext: 'pdf',
  units: Array.from({ length: n }, (_, i) => ({
    label: 'Page ' + (i + 1),
    regions: i ? [] : [{ kind: 'Image' }],
  })),
})
test('Claude 100 / 101 / 1000 / 1001, Responses and local are independent', () => {
  for (const n of [1, 99, 100, 101, 999, 1000, 1001]) {
    const rule = predict('claude', pdf(n))
    assert.equal(rule.visual, n <= 100)
    assert.equal(rule.blocked, n > 1000)
    assert.equal(rule.risks.length, n > 1000 ? n : n > 100 ? 1 : 0)
    assert.equal(predict('openai', pdf(n)).visual, true)
    assert.equal(predict('local', pdf(n)).risks.length, 0)
  }
  assert.deepEqual(ranges(201, 100), [
    [1, 100],
    [101, 200],
    [201, 201],
  ])
})
test('Office detection, profile and row boundaries', () => {
  const deck = openOffice(sample('Briefing.pptx'), 'pptx')
  assert.deepEqual(
    deck.units.map((u) => u.regions[0].kind),
    ['Image', 'Chart'],
  )
  assert.equal(predict('claude', { ...deck, ext: 'pptx' }).blocked, true)
  assert.equal(predict('openai', { ...deck, ext: 'pptx' }).risks.length, 2)
  const word = openOffice(sample('Memo.docx'), 'docx')
  assert.equal(word.units[0].regions[0].where, 'Paragraph 3')
  for (const ext of ['xlsx', 'csv']) {
    const data = { ext, units: [999, 1000, 1001].map((rows) => ({ rows, regions: [] })) }
    assert.deepEqual(
      predict('openai', data).risks.map((r) => [r.i, r.row]),
      [[2, 1001]],
    )
    assert.equal(predict('claude', data).risks.length, 0)
  }
})
async function parts(doc) {
  const out = []
  await doc.pack((name, b, map) => out.push({ name, b, map }))
  return out
}
async function rejoin(list) {
  const rows = []
  for (const { b, map } of list) {
    const parsed = openOffice(b, 'csv')
    const count = parsed.units[0].rows
    assert.ok(count <= 1000)
    const chunk = []
    for (let i = 1; i <= count; i += 40) chunk.push(...(await parsed.view(0, i)).rows)
    if (map.repeatedContextRow) assert.deepEqual(chunk.shift(), rows[0])
    assert.equal(map.first, rows.length + 1)
    rows.push(...chunk)
    assert.equal(rows.length, map.last)
  }
  return rows
}
test('XLSX multi-sheet split, row 2001 and embedded image', async () => {
  const doc = openOffice(sample('Orders.xlsx'), 'xlsx')
  assert.deepEqual(
    doc.units.map((u) => u.rows),
    [2001, 1001],
  )
  assert.equal(doc.units[1].regions[0].where, 'R4 C4')
  const out = await parts(doc)
  assert.ok(out.some((x) => x.name.endsWith('png')))
  for (const u of doc.units) {
    const rows = await rejoin(out.filter((x) => x.map.sheet === u.label && x.name.endsWith('.csv')))
    assert.equal(rows.length, u.rows)
    assert.deepEqual(
      rows.slice(1).map((r) => r[0]),
      Array.from({ length: u.rows - 1 }, (_, i) => 'R' + (i + 1)),
    )
  }
})
test('UTF-8 BOM, semicolons, embedded CRLF, escaped quotes, safe cells, signed decimals and exact values', async () => {
  const input =
    '\ufeffid;value;name;note\r\n' +
    Array.from({ length: 1005 }, (_, i) =>
      [
        i + 1,
        -(i + 1),
        '"東京 ""Й""\r\nline 2"',
        ['=1+3', '-3+2', '+12', '@X', '-3,04', '-0.60', '  =2'][i] || '',
      ].join(';'),
    ).join('\r\n') +
    '\r\n'
  const out = await parts(openOffice(strToU8(input), 'csv'))
  const raw = JSON.parse(new TextDecoder().decode(out[0].b))
  const rows = await rejoin(out.slice(1))
  assert.equal(rows.length, 1006)
  assert.equal(
    rows.slice(1).reduce((s, r) => s + Number(r[1]), 0),
    -505515,
  )
  assert.deepEqual(rows[1], ['1', '-1', '東京 "Й"\r\nline 2', "'=1+3"])
  assert.deepEqual(
    rows.slice(2, 8).map((r) => r[3]),
    ["'-3+2", "'+12", "'@X", '-3,04', '-0.60', "'  =2"],
  )
  assert.equal(raw[1][3], '=1+3')
  assert.equal(raw.length, 1006)
})
test('invalid input, broken XML, macro, ZIP expansion limit', () => {
  for (const [b, ext] of [
    [strToU8('a,"broken'), 'csv'],
    [new Uint8Array([255]), 'csv'],
    [strToU8('x'), 'pptx'],
    [zipSync({ 'word/document.xml': strToU8('<!DOCTYPE a><a/>') }), 'docx'],
    [zipSync({ 'xl/vbaProject.bin': new Uint8Array(4) }), 'xlsx'],
    [zipSync({ 'xl/test': new Uint8Array(24000001) }), 'xlsx'],
  ])
    assert.throws(() => openOffice(b, ext))
})
const req = (call_id, start_seconds, end_seconds) => ({
  type: 'video_read_call',
  call_id,
  start_seconds,
  end_seconds,
  modalities: ['frames', 'audio'],
})
const res = (call_id, t) => ({
  type: 'video_read_call_output',
  call_id,
  status: 'completed',
  output: { frames: [{ timestamp_seconds: t, image_url: 'https://example.invalid/a' }] },
})
test('client events are joined in request order, gaps do not imply frames or audio', () => {
  const result = videos(
    [res('b', 2), req('a', 0, 2), req('b', 1, 5), res('a', 2), req('c', 6, 7)]
      .map((x) => JSON.stringify(x))
      .join('\n'),
  )
  assert.deepEqual(
    result.calls.map((c) => [c.id, c.repeat]),
    [
      ['a', false],
      ['b', true],
      ['c', false],
    ],
  )
  assert.ok(result.calls[0].issues.includes('Frame outside request'))
  assert.equal(result.calls[0].frames[0].url, null)
  assert.equal(result.calls[0].audio, undefined)
  assert.equal(result.calls[2].output, undefined)
  assert.deepEqual(
    gaps(
      [
        [0, 2],
        [1, 5],
        [6, 7],
      ],
      9,
    ),
    [
      [5, 6],
      [7, 9],
    ],
  )
  assert.throws(() => videos('[]'))
})
test('sample trace has 9 inline frames and two soundtracks', () => {
  const { calls } = videos(sample('Signal.json').toString())
  assert.equal(calls.flatMap((c) => c.frames).filter((f) => f.url).length, 9)
  assert.equal(calls.filter((c) => c.audio?.url).length, 2)
})
test('mixed agents, actual line numbers, anonymous allowlist', () => {
  const { events, summary } = agents(sample('Session.jsonl').toString())
  assert.equal(events[0].resultLine, 2)
  assert.equal(events[3].state, 'Failed')
  assert.equal(events[7].state, 'Unconfirmed')
  assert.equal(summary.repeats, 1)
  assert.equal(summary.operations.Edit.succeeded, 2)
  assert.equal(summary.tokens.codex.input, 2800)
  assert.doesNotMatch(JSON.stringify(summary), /src|cart|npm|2026|exec_command/)
})
test('explicit status wins over document content, uncertain output stays uncertain', () => {
  const log = [
    { type: 'tool_use', name: 'Read', input: { file_path: 'secret' }, id: 'r' },
    { type: 'tool_result', tool_use_id: 'r', is_error: false, content: 'Exit code: 1' },
    { type: 'function_call', name: 'exec_command', call_id: '1', arguments: '{"cmd":"npm test"}' },
    { type: 'exec_command_end', call_id: '1', exit_code: 0, aggregated_output: 'Error: sample' },
    { type: 'function_call', name: 'exec_command', call_id: '2' },
    { type: 'function_call_output', call_id: '2', output: 'Opened file\nExit code: 1' },
  ]
  assert.deepEqual(
    agents(JSON.stringify(log)).events.map((e) => e.state),
    ['Succeeded', 'Succeeded', 'Result only'],
  )
  assert.throws(() => agents('no events'))
})
