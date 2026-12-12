# BeforeYouPost

**Share the moment. Keep the details.**

[**Open the live demo**](https://randyli0402.github.io/Before-You-Post/) · No sign-in or API key required.

A photo can reveal more than its subject: a meeting link on a laptop, a name on a badge, or a location and time on a receipt. BeforeYouPost helps you review those details and cover what you choose before sharing a new image.

## Features

- Run English text recognition and face detection directly in the browser.
- Inspect findings with highlighted source regions and supporting evidence.
- See possible disclosures formed by nearby clues, such as a meeting URL beside its passcode.
- Add, move or remove opaque covers, and compare original and protected previews.
- Re-scan the protected pixels and export a new PNG with the covers rendered into it.

Try either fictional sample, select **Reveal the details**, inspect the findings, then choose **Cover all suggestions** or draw your own covers. Select **Re-scan protected photo** to review the edited image before exporting it.

## How it works

| Layer | Implementation |
|---|---|
| Read visible text | Pretrained Tesseract English LSTM OCR |
| Locate faces | MediaPipe BlazeFace short-range model |
| Review and connect clues | Explicit text patterns and spatial/context rules |
| Edit and export | Browser canvas with opaque, editable covers |

The app uses specialised pretrained models, not an LLM. Each connection remains a possible disclosure rather than verified identity, employment or a risk score. Model and library assets load from the same static host; the first scan may take longer while they download.

## Run locally

With Node.js installed:

```sh
npm start
```

Or use Python:

```sh
python -m http.server 8503 --directory dist
```

Open **http://localhost:8503**. The supplied bundle runs without an API key or dependency installation. Serve it over HTTP; opening the HTML file directly does not support the model workers.

## Development

Use Node.js **22.8 or later**:

```sh
npm test
npm run verify
```

The 50 regression tests cover review rules, model adapters, cover geometry and application behaviour. Verification also checks the interface contract and pinned library/model hashes.

To regenerate the vendored dependencies and model bundle:

```sh
npm ci
npm run vendor
```

The complete `dist/` directory supports static HTTPS hosting. Changes to `dist/` on `main` deploy automatically to GitHub Pages; manual deployment is also available in Actions.

## Privacy and limits

Photos, recognised text and detections stay in browser memory. There is no image-upload endpoint, cloud inference service or analytics. Exports render solid covers into a new PNG without copying the original file's metadata.

The pipeline checks English text and faces. It can miss small, blurred or obscured details and does not provide general scene understanding, identity recognition, geolocation, QR decoding, multilingual OCR or an original-file metadata audit. Review suggestions and the whole photo yourself; a scan with no findings is not a privacy guarantee.

Both sample photographs are fictional and AI-generated. They demonstrate the workflow rather than measured accuracy. See [asset provenance](docs/ASSET_PROVENANCE.md).

## License

Project-authored code and sample assets use the [MIT license](LICENSE). Bundled libraries and models retain their own licences and notices; see [third-party components](THIRD_PARTY.md).
