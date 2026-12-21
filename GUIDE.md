# AI X-Ray user guide

[Open the app](https://mnilax.github.io/ai-x-ray/) · [Files](#files) · [Batch](#batch-review) · [Video](#video) · [Agents](#agents) · [Limits](#privacy-and-limits)

## Batch review

Choose **Batch** or drop multiple documents onto Files. Compare the Claude chat and OpenAI Responses forecasts for up to 20 files, 32 MiB each and 128 MiB combined. Each file opens in a separate worker. An unreadable file gets its own row and the scan continues.

Filter with **Needs review only**. Select a count to inspect that file with the corresponding profile. Choose **Batch** again to return. The JSON download includes every row in selection order with counts and status, without filenames or contents. **Clear list** releases the batch while keeping the open document. Use the trash icon to reset the whole tab.

## Run the packaged app

Use Node.js 24 and current desktop Chrome. Extract the complete ZIP and run `start.cmd` on Windows or `node tools/server.js` in the extracted folder. Open the link printed in the terminal. Keep the terminal open while using the app. Press Ctrl+C to stop the server. No npm install is needed in the release. Opening index.html directly will bypass the local server and break workers.

## Build from source

Run in this directory with Node.js 24 and npm. The first dependency install needs access to npm. The lockfile pins the dependencies. All runtime assets, fonts, samples and WebAssembly are served locally.

```sh
npm ci
npm run build
npm start
```

An alternate port can be set for the process with `$env:PORT=46175` in PowerShell. Use a separate terminal for tests. The browser test suite uses 46173 and the release smoke test uses 46174.

## Workspace controls

- The four tiles at the top are interactive. Choose a tile to jump to evidence, filter events or build a repair pack.
- **Ctrl K** or **⌘ K** opens Quick actions. Type to filter, use arrows to select and press Enter. The trash icon clears the tab after confirmation. The browser's reduced-motion preference disables the scan sweep, tile entrances and animated transitions.
- **Export card** previews a 1200 × 630 PNG of the current analysis. It uses an allowlist of fixed labels and numeric totals, without source snippets, paths, event IDs, user names or frames. Counts describe the full input, even with a filter active. Other exports have different privacy properties.

## Files

1. Start on Northline-101.pdf. The left page has a revenue chart. September reaches 97 million. Those values exist only in the image. Select the orange area to see the reason and bounds. Choose **100** in the toolbar to remove a blank page from the sample. The 100/101 switch keeps the current page and zoom where possible. The same image now falls inside the documented visual range. The Sample badge downloads the original document.
2. Select **Open file** or drop a PDF, PPTX, DOCX, XLSX or UTF-8 CSV on Files. The profile selector switches among Claude chat uploads, OpenAI Responses API input_file and a local inspection. For the sample deck, select Responses API and inspect slide 2. For Orders.xlsx, jump to row 1001 on each sheet.
3. Use page numbers, the page map or arrow keys while the comparison is focused. **Text** shows the local text layer. Use the slider to zoom and the two-rectangles button to switch layouts. For compatible PDF views, drag the boundary to compare two layers.
4. **Compare** places the Claude and OpenAI forecasts side by side. Select one to apply it or download the comparison JSON. That file can include sheet names and object labels. The magnifier in the document toolbar searches across extracted text and table values, returning up to 100 matching locations. Select a match to jump there.
5. **Create fix pack** builds a local ZIP. For PDFs of up to 100 pages, this optional action is labelled **Export pack**. Select **Recheck** on a part, or download, extract and open the saved part through the file picker. **Reopen fix pack** returns to the list. Switch profiles before creating a new pack if the destination changes.

### Verify the generated parts

Choose **Recheck all** in the pack dialog. The app extracts the PDF and CSV parts from the generated archive, opens each in a fresh worker and checks contiguous source ranges. A progress indicator and cancellation control appear during the run. Use **Back to original** after opening an individual part. Replacing the document clears the old pack.

- For source PDFs the app compares SHA-256 digests of the local text and ordered graphic object types on each page. This cannot prove pixel fidelity.
- For CSV parts the app compares the parsed fields with the intended protected strings. Repeated context rows are included in the comparison and excluded from the unique row count.
- For reconstructed Office PDFs the check covers page count and image presence. Verify chart values and layout yourself. Separate images, JSON and text sidecars are outside the part check.
- **Save check results** downloads the ranges, counts, method and results as JSON. It is separate from the original ZIP. The source and part flags are forecasts. A zero count cannot establish delivery or comprehension.

### What gets exported

- PDF parts have up to 100 pages and retain original page content. The selected page also gets a PNG. Each part's first and last original positions are in `report.json`. Original page number equals the part's first page plus the one-based local page number minus one.
- Office previews include a PDF of reconstructed page images, PNG and text per unit, supported embedded pictures and chart caches where available. For final layout fidelity, export from the original editor. Send plain text alongside the preview where needed.
- Tables are split by sheet. Part 1 has up to 1,000 records. Each later part repeats source row 1 for context and contains up to 999 new records. Skip that context row when joining. The inclusive first and last fields refer to unique source rows. Headerless tables follow the same convention. Quoted newlines stay within a record.
- CSV is quoted UTF-8 with a BOM. Potential formulas receive an apostrophe. Strict negative decimal numbers stay numeric. Import untrusted files as text with formula evaluation disabled. Each `unit-N-exact.json` preserves the parsed row arrays once, without the safety prefix or repeated headers. These arrays contain parsed strings, not native Excel formatting or executable formulas.
- `report.json` contains local findings, rule source, date, predicted risks, original positions and check questions. `CHECK.txt` gives handling notes. Rechecking verifies local structure. Only a separate provider run can establish actual provider behavior.

## Video

Drop a browser-playable video and its matching client JSON or JSONL together, or open them in either order. If you drop a log alone in Files, choose Video or Agents when prompted. Loading personal data clears the synthetic counterpart. Replacing a personal clip or trace keeps the other input. Confirm that both refer to the same recording.

Use the numbered calls to seek the original. Select a thumbnail to seek its logged timestamp. **Browse frames** lists all timestamps with their call and frame numbers. A purple tick lets you choose between frames with the same timestamp. Request and result record numbers refer to the imported log. Selecting an unrequested gap clears the previous frame selection and seeks the source. The sample has a brief orange flash at 2.25 seconds. Request 1 misses it and request 2 includes it. Blue bars show requested spans, orange indicates overlapping requests, ticks mark returned frame timestamps and green spans use decoded audio duration. Empty request spans are reported below the tracks. The report also includes intervals with no measured audio. A missing result remains unknown.

Select the coverage tiles to review intervals, logged frames, audio or gaps. Covered time uses the union of requested intervals, so repeats add no duplicate seconds. Overlaps and missing outputs have separate controls. A missing output is different from an unrequested gap. Use Left, Right, Home and End on the frame strip to seek the original. The offset compares playback time with the selected frame timestamp.

The importer accepts a JSON array, an events wrapper, JSONL, or recorded response output and request input arrays. Pair client `video_read_call` and `video_read_call_output` by `call_id`. Retain the requested start_seconds, end_seconds, modalities, frames options and the returned output.frames with timestamp_seconds and inline JPEG/PNG image_url. Audio uses output.audio.start_seconds and inline WAV/M4A audio_url. String outputs preserve the client message. [Signal.json](public/samples/Signal.json) is a synthetic example generated from the local clip. The ZIP contains the same examples under dist/samples.

Results describe client records. They cannot establish delivery, attention or what the model inferred. The video report omits media and can still include identifiers and client messages. Review it before sharing. AI X-Ray never calls an API. A separate live client can transmit fragments covering your entire recording and incur charges. See [sources](SOURCES.md).

## Agents

Open an exported Codex or Claude Code log in JSONL or JSON. Click a category and a call to inspect an excerpt and its result. Numbers are JSONL line numbers or one-based array positions. Cmd and tool classification is heuristic. Repeats require the same agent family, tool name and known serialized arguments. Filter by agent, operation, status or repeats. Search call text and output excerpts, or type #8 to find the corresponding call or result record. Use Up, Down, Home and End in the list. Follow matching calls from Evidence. When a linked call is outside your filters, **Return to results** restores the query, filters and original selection. A Next test link is only a navigation aid and does not establish a retry. A command returning zero establishes the recorded status only. Unmatched calls, missing exit evidence and unclassified records remain visible.

Codex support includes response_item payloads, function and custom tool calls, output records, exec_command_end, patch_apply_end and cumulative token_count. Claude Code uses message.content tool_use and tool_result blocks. Usage sums the last available counters per message ID. The sample combines two synthetic excerpts. The anonymous report exports counts and usage only. No raw fields, commands, excerpts, file names, event IDs, timestamps or hashes are exported. Counts can still distinguish unusual sessions.

## Privacy and limits

- Only files you select or drop are processed. GitHub Pages serves static assets. It receives ordinary requests for the app, fonts, examples and processing code. File contents and filenames are handled in your tab. The optional local server accepts only GET and HEAD requests. The app has no provider integrations that send data, telemetry, browser database or session history. Reload to clear in-memory state. Downloads persist on your device. Source links open external documentation only when clicked.
- Document and log limit is 32 MiB each. Video limit is 1 GiB. Work runs in disposable browser workers with 25-second job and 60-second packing timeouts. Office ZIP entries are limited to 3,000, with 64 MB total expansion and 24 MB per entry. XML document types, detected VBA projects, invalid documents and locked PDFs are rejected. No scripts, Office macros or formulas are executed by the app. A split PDF can retain source annotations or links. A fix pack is **not a sanitizer**.
- Up to 1,500 PDF pages locally. PDFium groups vector paths by page. Form objects can contain text. Decorative paths, scanned pages, font substitution, transparency and clipping can affect estimates. No OCR. The comparison illustrates the documented rule, not a reconstruction of a provider's internal prompt. The text drawer is limited to 100,000 characters per page. Up to 100 regions are highlighted per view and the sidebar lists the first 300 findings.
- DOCX uses body sections, not original pagination. Themes, master slides, rotations, SmartArt, headers, comments, notes, linked media and complex layouts may be omitted. Chart previews use up to 80 points of the first cached series. The pack includes available series data. Office preview packs support up to 100 units. Total export capacity is 600 source items or 96 MB before compression.
- Tables allow up to 100,000 rows per sheet, 4,096 columns and 800,000 cell positions per input. The preview shows 40 rows, up to 40 columns and 500 characters per cell. XLSX uses stored values, raw date serials and a marked fallback for uncached formula text. No calculation or styling. Row positions count blanks. The predicted window is an upper bound.
- Video uses one video ID per log, up to 500 calls, 3,000 frame records and 50,000 input records. Remote media is ignored. Decoding depends on browser codecs. With no source clip, the timeline ends at the furthest logged or measured timestamp. Agent logs allow up to 5,000 calls. Only supported events can be correlated. Excerpts are truncated.
- Chrome on Windows was tested. Mobile checks use emulated viewport sizes, without physical device certification. No paid provider request or live agent session was used.

## Reproduce the checks

```sh
npm run verify
npm run release
node tools/release-smoke.js
```

The source checkout includes Playwright tests for the installed Chrome channel, axe scans, network checks, original synthetic fixtures and SL receipts. `npm test` runs Node tests alone. `npm run e2e` needs a built dist. `node tools/sl-audit.js` verifies exported source hashes and recorded DOM receipts. Regenerate them after browser tests with `node tools/sl-audit.js PATH_TO_SL_UI_1_3_1`. See [evidence](evidence/) for test logs and screenshots in the source checkout.

The fixtures are already included. To recreate equivalent samples on Windows, install the packages from tools/requirements.txt into .cache/fixtures, create .cache if needed, put FFmpeg with drawtext on PATH and run `python tools/fixtures.py`. Arial is used for generated chart labels. File metadata and encoded bytes may vary. Tests check content.

[Source notes and licenses](SOURCES.md) · [Third-party notices](https://mnilax.github.io/ai-x-ray/NOTICES.txt)
