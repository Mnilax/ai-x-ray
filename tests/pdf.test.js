import test from 'node:test'
import assert from 'node:assert/strict'
import { openPDF } from '../src/pdf.js'
import { readFileSync as file } from 'node:fs'
const load = (b) => openPDF(b, file('node_modules/@embedpdf/pdfium/dist/pdfium.wasm'))
test('PDFium imports actual pages and keeps the chart', async () => {
  const doc = await load(file('public/samples/Northline-101.pdf'))
  assert.equal(doc.units.length, 101)
  assert.equal(doc.units[0].regions.length, 1)
  const part = await load(doc.part(1, 100))
  assert.equal(part.units.length, 100)
  assert.deepEqual(part.units[0], doc.units[0])
  assert.match(part.withPage(99, part.read), /NL-100/)
  assert.equal((await load(doc.part(101, 101))).units.length, 1)
})
test('locked PDFs refused', async () =>
  await assert.rejects(load(file('tests/locked.pdf')), /Encrypted/))
