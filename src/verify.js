import { predict } from './rules.js'

export async function digest(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
}

// For PDFs compare the extracted text and ordered object kinds on each page.
// For tables compare every parsed field after the documented CSV safety transform.
export async function inspectPart(doc, ext, meta, profile) {
  const rows = ext === 'csv',
    length = rows ? doc.units[0].rows : doc.units.length
  const expected = meta.last - meta.first + 1 + Number(!!meta.repeatedContextRow)
  const result = predict(profile, { ext, units: doc.units })
  const correctLength = length === expected
  const matches = meta.proof
    ? (await doc.proof(1, length)) === meta.proof
    : doc.units.every((u) => u.regions.some((r) => r.kind === 'Image'))
  return {
    length,
    ok: correctLength && matches,
    risks: result.risks.length,
    blocked: result.blocked,
    issue: !correctLength ? 'Unexpected length' : !matches ? 'Content mismatch' : '',
  }
}

export function summarize(plan, checks) {
  const count = plan.totals.map(() => 0)
  let flags = 0
  if (checks.length !== plan.parts.length || !checks.length) throw Error('Missing part checks.')
  let verified = true
  for (const [i, p] of plan.parts.entries()) {
    const c = checks[i],
      k = p.index
    const context = Boolean(p.repeatedContextRow)
    const valid =
      Number.isInteger(count[k]) &&
      p.first === count[k] + 1 &&
      p.last >= p.first &&
      (plan.kind !== 'rows' || (p.first === 1 ? !context : p.repeatedContextRow === 1)) &&
      c.ok &&
      c.length - Number(context) === p.last - p.first + 1
    if (!valid) verified = false
    else count[k] = p.last
    flags += c.risks || 0
  }
  const complete = verified && count.every((n, i) => n === plan.totals[i])
  return {
    complete,
    flags,
    total: count.reduce((sum, n) => sum + n, 0),
    checks,
    kind: plan.kind,
    sourceRisks: plan.sourceRisks,
    profile: plan.profile,
    parts: plan.parts.length,
  }
}
export function lookup(doc, query) {
  const needle = query.trim().toLowerCase()
  if (!needle || needle.length > 180) return []
  const hits = []
  for (let i = 0; i < doc.units.length; i++) {
    for (const [row, text] of doc.searchable(i)) {
      const pos = text.toLowerCase().indexOf(needle)
      if (pos < 0) continue
      hits.push({
        i,
        row,
        snippet:
          (pos > 28 ? '…' : '') +
          text.slice(Math.max(0, pos - 28), pos + needle.length + 55).replace(/\s+/g, ' ') +
          (text.length > pos + needle.length + 55 ? '…' : ''),
      })
      if (hits.length === 100) return hits
    }
  }
  return hits
}
