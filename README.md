# BeforeYouPost

**Share the moment. Keep the details.**

A photo can reveal more than its subject: a meeting link on a laptop, a name on a badge, or a location and time on a receipt. BeforeYouPost helps you review those details, see how visible clues can connect, and cover the parts you choose before exporting a new image.

Pretrained text and face models run locally in the browser. An inspectable rule engine connects visible clues, and an editable redaction workflow lets you control what appears in the exported image.

## Try it locally

Run either command from this project directory:

```sh
python -m http.server 8503 --directory dist
```

Or, with Node.js installed:

```sh
npm start
```

Open **http://localhost:8503**. No API key or dependency installation is needed to run the bundled application. Use an HTTP server; opening `index.html` directly does not provide the environment required by the model workers.

1. Try the fictional **Workday** photo, or open a JPG, PNG or WEBP from your device.
2. Select **Reveal the details** to run local text recognition and face detection.
3. Inspect each finding and its source text. **The clues connect** shows qualified combinations, such as a meeting link with a nearby passcode.
4. Cover suggestions or draw your own opaque covers. Switch between **Original** and **Protected**.
5. Select **Re-scan protected photo** to run the detectors again on the covered pixels.
6. Select **Download protected PNG** and inspect the new image before sharing it.

The first scan loads bundled code and model files from the same host serving the app. Those assets total roughly 45 MiB, so the first scan can take longer. The running app uses no external CDN or cloud inference service.

## How it works

| Part | Implementation |
|---|---|
| Read visible English text | Tesseract.js with an English LSTM OCR model |
| Locate faces | MediaPipe with the BlazeFace short-range face detector |
| Suggest details to review | Text patterns and nearby badge, travel, account or location context |
| Connect clues | Rules requiring multiple source-backed clues and compatible positions |
| Update covered / partly covered connections | Geometry and selected-cover state |
| Export | Browser canvas renders the image and solid covers into a new PNG |

The app does not call an LLM. Face detection locates a face-shaped region; it does not recognise a person's identity. A possible name or organisation on a badge is a contextual suggestion, not verified identity or employment.

Dates alone are not automatically treated as private. A nearby date and address can produce a qualified **time and place** connection; a single photo is not evidence of someone's routine. Every connection remains a possible disclosure rather than a probability or risk score.

## Photos and redaction

Uploaded photos, OCR text and detections are processed in browser memory. The app has no image-upload endpoint and does not persist your uploaded photo or OCR results. The local server serves static application and model files. A public deployment should preserve this architecture and avoid adding image uploads or tracking code.

Covers are opaque pixels drawn into the exported image, rather than removable page overlays. Re-encoding from canvas does not copy the source file's original metadata into the new PNG. This is not a metadata audit of the original file. The optional text summary contains review counts and detector status, not the photo or OCR snippets.

## Scope and limits

The current recognition pipeline checks **English text and faces**. It can miss small, blurred, rotated or obscured text and faces. It does not provide general scene understanding, geolocation, identity recognition, QR decoding, handwriting coverage, a multilingual OCR pipeline or a source-metadata audit. The rule engine supports several kinds of visible text, but detecting a particular pattern depends on OCR reading it correctly first.

Manual covers remain available when automatic checks are incomplete. Detector failures are shown; there are no hidden, prewritten detections. Covering all suggestions or obtaining a re-scan with zero findings does not establish that a photo is private.

The two demo photographs are fictional, AI-generated development fixtures. Their clear text was deliberately designed to demonstrate the workflow. See [asset provenance](docs/ASSET_PROVENANCE.md); they are not an accuracy benchmark or real personal information.

## Observed verification

On 2026-12-12, a real integrated browser scan of the Workday fixture produced **9 findings: 8 from OCR-driven review and 1 face**, with **3 source-backed rule connections**. After covering the suggestions, a real scan of the protected pixels returned **0 new findings**. These are observations on one authored fixture, not precision, recall or privacy certification.

The final automated suite passed **50/50 tests**. The browser download handler reported that a protected PNG was downloaded after an automated click; the downloaded file's bytes were not independently inspected. Narrow layout was visually checked at 583 px; wider desktop and portrait-upload layouts were not fully verified. Full scope and remaining checks are recorded in [verification](docs/VERIFICATION.md).

## Development

Use **Node.js 22.8 or later** for the test command's `--test-isolation=none` option.

```sh
npm test
npm run verify
```

The verification command checks the interface's element references, required bundle files and pinned library/model hashes.

The vendored application runs as supplied. To install the pinned development dependencies and regenerate its bundled third-party code and model files:

```sh
npm ci
npm run vendor
```

Those development commands require internet access to package and model sources. They are not required during ordinary use of the supplied bundle. Version and file hashes are recorded in [the vendor manifest](docs/vendor-manifest.json).

| Location | Purpose |
|---|---|
| `dist/` | Complete static application, models, vendor files and fictional photos |
| `dist/vision.js` | Local OCR and face-model adapters |
| `dist/engine.js` | Evidence-backed review rules and coverage-aware connections |
| `dist/app.js` | Image editing, review interface, re-scan and PNG export |
| `tests/` | Rule, adapter and application regression checks |
| `docs/` | Demo, verification, application wording and provenance |

## Static hosting

The complete `dist/` directory can be served by a static HTTPS host; no inference server or API credentials are required. Keep its model, vendor, licence and notice files together.

See the [two-minute interview demo](docs/DEMO.md), [application description and CV wording](docs/APPLICATION.md), [verification record](docs/VERIFICATION.md), and [third-party notices](THIRD_PARTY.md).

## License

Project-authored code and demo assets are offered under the [MIT license](LICENSE). Bundled third-party libraries and model files retain their own licences and notices; the project licence does not replace them.
