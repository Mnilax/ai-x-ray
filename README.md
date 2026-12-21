<p align="center">
  <img src="public/mark.svg" width="56" alt="">
</p>
<h1 align="center">AI X-Ray</h1>
<p align="center">Check what an AI upload might miss. Repair files and inspect recorded tool activity in your browser.</p>
<p align="center">
  <strong><a href="https://mnilax.github.io/ai-x-ray/">Open AI X-Ray ↗</a></strong> &nbsp; · &nbsp;
  <a href="GUIDE.md">User guide</a> &nbsp; · &nbsp;
  <a href="https://github.com/Mnilax/ai-x-ray/releases/latest">Offline download</a>
</p>

[![AI X-Ray comparing the original chart with a forecast for a 101-page PDF](evidence/files-720.png)](https://mnilax.github.io/ai-x-ray/)

## Try it in a minute

1. **[Open the app](https://mnilax.github.io/ai-x-ray/)** in Chrome. A sample PDF loads automatically. No installation, account or API key is required.
2. **Switch from 101 to 100 pages.** The extra page is blank. Watch the chart on page one change in the Claude upload forecast. Choose **Compare** to see how the OpenAI Responses profile differs.
3. **Switch back to 101** and choose **Create fix pack → Recheck all**. The app opens both parts and checks the 101 source pages in order. Download the ZIP or select a part to inspect it.

The left pane shows the original. The right pane applies [documented processing rules](SOURCES.md). A forecast cannot confirm what a model received or understood.

## Use your own files

| Task | What to open | What to do |
| --- | --- | --- |
| [Inspect a document](GUIDE.md#files) | PDF, PPTX, DOCX | Drop it on **Files**. Select a profile and click a flagged location. Export a fix pack with page ranges or reconstructed previews. |
| [Split a table](GUIDE.md#what-gets-exported) | XLSX, UTF-8 CSV | Choose **Responses API**. Jump to row 1001 and export CSV parts. Repeated headers provide context. Exact JSON preserves the original parsed strings. |
| [Compare a batch](GUIDE.md#batch-review) | Up to 20 files | Select **Batch**. Filter with **Needs review only**, then click a count to open that document. Click **Batch** again to return. |
| [Replay video events](GUIDE.md#video) | Browser-playable clip and matching JSON or JSONL | In **Video**, open both files. Select a request, then a returned frame to seek the original. A missing output and an unrequested interval are tracked separately. |
| [Audit an agent](GUIDE.md#agents) | Codex or Claude Code JSONL or JSON | In **Agents**, open an exported log. Filter failed calls, search by record number such as `#8`, and follow repeated calls to their results. |

| Video trace | Agent audit |
| --- | --- |
| [![Source video, returned frame and coverage timeline](evidence/video.png)](evidence/video.png) | [![Tool timeline with evidence and usage totals](evidence/agents.png)](evidence/agents.png) |
| Try request 2 at **2.25 s** in the sample. | Select **Failed**, then **Next test**. |

<details>
<summary><strong>See batch review and repair verification</strong></summary>

| Compare forecasts | Reopen and verify parts |
| --- | --- |
| ![Batch review with four test files](evidence/batch.png) | ![Local check of two PDF parts](evidence/rechecked.png) |

</details>

## Privacy and limits

- **Processing stays in the tab.** GitHub Pages serves the app, fonts, examples and processing code. AI X-Ray reads selected files with browser workers. It has no upload endpoint, analytics or model calls. [Published-site test](evidence/pages.txt)
- **Choose the right export.** **Export card** saves a PNG of fixed labels and totals. Fix packs contain source material. Video reports and profile comparisons can contain identifiers or labels. Review them before sharing.
- **Clear a session** with the trash icon or reload the page. Downloads remain on your device.
- **Limits** are 32 MiB per document or log, 128 MiB per batch and 1 GiB per video. Office previews approximate layout. Scanned pages have no OCR. [Full limits](GUIDE.md#privacy-and-limits)

## Run offline or build from source

For offline use, extract the [release ZIP](https://github.com/Mnilax/ai-x-ray/releases/latest). With Node.js 24 installed, run `start.cmd` on Windows or `node tools/server.js` from the extracted directory. Open the address printed in the terminal.

<details>
<summary><strong>Build, test and verify GitHub Pages</strong></summary>

Use Node.js 24 and current Chrome.

```sh
git clone https://github.com/Mnilax/ai-x-ray.git
cd ai-x-ray
npm ci
npm run build
npm start
```

Open [localhost](http://127.0.0.1:46172/). In a second terminal, run `npm run verify` for unit tests, browser flows, accessibility and UI component checks.

`npm run pages` stages the static site in the directory printed by the command. GitHub Pages serves the root of the `gh-pages` branch. Run `node tools/check-pages.js` to exercise the published app with synthetic files and compare the published assets with your build.

</details>

[User guide](GUIDE.md) · [Rule sources and licenses](SOURCES.md) · [Test results](evidence/verification.txt)
