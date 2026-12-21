import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agents } from '../src/logs.js'

test('agent results and repeat chains stay in their own source when IDs collide', () => {
  const call = (type, id) => ({ type, name: 'Read', input: { file_path: 'local/fixture.ts' }, id })
  const records = [
    call('function_call', 'overlap'),
    call('tool_use', 'overlap'),
    { type: 'tool_result', tool_use_id: 'overlap', content: 'Claude text', is_error: false },
    { type: 'exec_command_end', call_id: 'overlap', exit_code: 1, aggregated_output: 'Codex text' },
    call('function_call', 'second'),
    call('function_call', 'third'),
    { type: 'exec_command_end', call_id: 'third', exit_code: 0, aggregated_output: 'ok' },
  ]
  const { events, summary } = agents(JSON.stringify(records))
  assert.deepEqual(
    events.map((e) => e.resultLine),
    [4, 3, undefined, 7],
  )
  assert.deepEqual(
    events.map((e) => e.state),
    ['Failed', 'Succeeded', 'Unconfirmed', 'Succeeded'],
  )
  assert.deepEqual(
    events.map((e) => e.previousRepeat),
    [undefined, undefined, 0, 2],
  )
  assert.deepEqual(
    events.map((e) => e.nextRepeat),
    [2, undefined, 3, undefined],
  )
  assert.equal(summary.repeats, 2)
  assert.doesNotMatch(JSON.stringify(summary), /overlap|fixture|Claude text|Codex text|previousRepeat/)
})

test('missing or malformed tool payloads cannot establish a repeat', () => {
  const calls = ['{', '{', undefined, undefined, '{}', '{}'].map((args, index) => ({
    type: 'function_call',
    name: 'exec_command',
    call_id: 'step' + index,
    arguments: args,
  }))
  const { events, summary } = agents(JSON.stringify(calls))
  assert.equal(summary.repeats, 1)
  assert.equal(events.at(-1).previousRepeat, 4)
})
