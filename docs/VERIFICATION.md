# Verification record

Development snapshot: **2026-12-12**. This record describes functional checks, their observations and their limits. It is not an accuracy benchmark, security audit or privacy certification.

## Automated checks

The final Node test run passed **50/50 tests**. Use Node.js **22.8 or later**:

```sh
npm test
```

The test runner uses `--test-isolation=none`; this also avoids a child-process spawning restriction observed in the development environment. The tests cover review rules, supporting evidence, coverage states, coordinate validation, false-positive examples, model-adapter output handling and application regressions. Passing these cases does not establish that an arbitrary photo will be read correctly.

## Real model execution

The application bundles Tesseract.js with an English LSTM OCR model and MediaPipe with the BlazeFace short-range face detector. The integrated browser walkthrough ran both real models on the fictional Workday photo. It did not use seeded detections or a prepared LLM response.

The observed result was:

- **9 findings:** 8 derived from OCR-driven review and 1 detected face.
- **3 possible-disclosure connections:** meeting access details, a possible time and place, and a possible name/organisation association.
- After **Cover all suggestions**, a genuine scan of the protected pixels returned **0 new findings**.

The re-scan used a rendered image containing the opaque covers. Earlier findings remained in the interface for review. A zero-result re-scan on one fixture is not evidence that all private information was found or that another model could not infer something from the remaining image.

[actual-ocr-runs.json](actual-ocr-runs.json) separately records actual OCR runs and normalized regions for the two synthetic development photos. Its `faceDetectionEvaluatedHere: false` field applies to that OCR-only record. It does not negate the later integrated browser face-detection check described above. The saved record may reflect an earlier review-rule snapshot; it is principally a record of recognized text and regions, not a benchmark or the source of prewritten UI results.

## Interactive browser checks

| Check | Observation | Limit |
|---|---|---|
| Original Workday scan | Real OCR and face detection completed; findings and source-backed connections appeared | One authored, clear-text landscape fixture |
| Covering suggestions | Protected preview showed opaque covers and connection coverage changed | Not a usability study |
| Protected-photo re-scan | Real detectors returned zero new findings | No assertion of complete privacy |
| Download action | A Playwright click reached the handler and the app displayed its “new PNG downloaded” notice | Native browser accessibility activation had not produced an observed download in the earlier session; downloaded bytes were not independently reopened or inspected |
| Narrow layout | Visually checked at approximately **583 px** and found readable | Full desktop, portrait-upload and cross-browser checks remain incomplete |

The export implementation renders the source pixels and solid covers to a new canvas PNG rather than saving CSS overlays. It does not copy the source file's original metadata. The checks above do **not** establish an independent end-to-end inspection of the downloaded file's pixel contents, dimensions or metadata chunks.

## Data handling and recognition scope

The app's recognition runs in browser memory. Bundled models and worker files load from the same host as the static application; there is no image-upload or cloud-inference endpoint, external runtime CDN, API key or application persistence of uploaded photos/OCR text. Installing dependencies or regenerating the vendor bundle is a separate development operation that contacts package/model sources.

The recognition pipeline is limited to **English OCR and face detection**. Review rules then match explicit text patterns and spatial/contextual relationships. They do not provide an LLM assessment, geolocation, general object/scene understanding, identity recognition, QR decoding, multilingual OCR, handwriting coverage or an original-file metadata audit. A QR-like square in the Weekend fixture is decorative generated content, not a verified valid code.

The contextual name/organisation heuristics require supporting badge or travel context and use constrained text shapes. They can still be wrong. Rules use no probability of harm, employment verification or “safe to post” guarantee. Failed model stages are reported to the user rather than replaced with fabricated findings.

## Fixtures and provenance

Both photos were authored as fictional, AI-generated development fixtures. Their text was deliberately made clear for demonstration. Names may coincidentally match real people; the project makes no identity claims. Generation prompts, file hashes, dimensions and a limited source-PNG metadata inspection are recorded in [ASSET_PROVENANCE.md](ASSET_PROVENANCE.md). Library/model file hashes are in [vendor-manifest.json](vendor-manifest.json).

Do not infer precision, recall, a real-world miss rate or a privacy outcome from these two scenes or from the regression suite.

## Remaining checks before stronger claims

1. Independently open the exported PNG and verify covered pixels, dimensions and metadata contents.
2. Exercise uploads with portrait, wide, rotated, low-light and blurred images across supported browsers and devices.
3. Evaluate a consented, varied dataset with labelled expected findings; report misses and false positives separately.
4. Test realistic failure conditions, including constrained memory, interrupted model loads and repeated scans during image changes.

The project can be presented as a functioning portfolio prototype with the observations above. Public deployment, enterprise readiness, exhaustive browser compatibility and measured accuracy are separate claims that have not been established here.
