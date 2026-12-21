# Source and integration notes

## Rule review · 2026-12-11

Profiles live in `src/rules.js` with independent tests in `tests/core.test.js`. The scope is a single file under the app's local cap. Context length, organization restrictions, model support, provider updates and multi-file quotas can change outcomes.

| Surface | Applied interpretation | Primary source |
| --- | --- | --- |
| Claude chat file upload | PDF visual processing through page count 100. At 101–1,000 the whole file uses text. More than 1,000 pages are outside the upload limit. Non-PDF documents use extracted text. XLSX depends on code execution and file creation. PPTX is absent from the supported list. | [Claude Help Center](https://support.claude.com/en/articles/8241126-upload-files-to-claude) |
| OpenAI Responses API input_file | PDF text and page images on vision-capable models. Non-PDF documents omit embedded graphics. Spreadsheet handling uses up to 1,000 rows on each sheet and a summary with headers. This profile does not cover ChatGPT or other endpoints. | [File inputs](https://developers.openai.com/api/docs/guides/file-inputs) |
| OpenAI client video_read | Client requests and returned media use separate records. Read windows exclude the end timestamp. Replays can repeat an identifier. A repeated interval with a new identifier counts as another request. | [Video understanding](https://developers.openai.com/api/docs/guides/tools-video-understanding) and [Python example](https://github.com/openai/openai-python/blob/main/examples/responses/client_side_video_understanding/README.md) |

AI X-Ray uses local parsers and an event importer. No live provider responses are presented. The video and agent examples are synthetic. Session JSONL is a subset adapter fixture, without a claim of exhaustive version compatibility.

## SL UI Library

[SLtowl/sl-ui-library](https://github.com/SLtowl/sl-ui-library/tree/f6e89ed76a2642cd0cb14c914ea5b80cb49ea87c) 1.3.1, commit `f6e89ed76a2642cd0cb14c914ea5b80cb49ea87c`. The project used the offline library CLI and [integration guide](https://github.com/SLtowl/sl-ui-library/blob/f6e89ed76a2642cd0cb14c914ea5b80cb49ea87c/docs/integration.md). Complete exports remain under public/sl. The build inserts the original body fragments, loads the original scoped CSS and JS, and applies host styles after those files.

| Component ID | Export variant | Integration |
| --- | --- | --- |
| matte-buttons-compare-toggle-v11 | buttons-compare-toggle-v11 | SLComponent controls side-by-side, vertical and wipe views. The host uses the original animated glyph with a compact button. |
| matte-zoom-slider | zoom-slider | MatteSlider changes the scale of the document panes. The preview art is replaced in the interface by the actual documents. |
| matte-search-input | search-input | MatteSearchInput powers the quick action launcher with a local command list, clear button, keyboard selection and the original lens motion. |
| matte-download | download | MatteDownload hands off generated ZIP and JSON Blobs and resets on dialog close. |

The MIT notice and Instrument Sans SIL OFL files accompany the exports. The SHA-256 receipts and offline source-marker checks are in `evidence/sl-audit.json`. The static audit checks markup. Browser tests separately operate the controls.

## Local runtime

PDFium WebAssembly handles PDF inspection and page import. pdf-lib writes the Office image previews. fflate, saxes and Papa Parse decode local data. Lucide supplies surrounding navigation icons. The build assembles third-party notices into dist/NOTICES.txt, including the [saxes 6.0.0 license](https://github.com/lddubeau/saxes/blob/v6.0.0/LICENSE). No external fonts, web analytics or remote rendering services are required.
