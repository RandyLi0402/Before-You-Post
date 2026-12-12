# Third-party components

The root MIT license covers this project's authored application code and synthetic examples. It does not relicense the bundled third-party components below. Their licenses and notices remain with the distribution.

| Component | Version / source | License and files |
|---|---|---|
| Tesseract.js | 7.0.0, [official repository](https://github.com/naptha/tesseract.js) | Apache-2.0; `dist/vendor/tesseract/LICENSE.md` and worker notices |
| Tesseract.js-core | Resolved by the pinned lockfile; [official repository](https://github.com/naptha/tesseract.js-core) | Apache-2.0; `dist/vendor/tesseract-core/LICENSE` |
| English traineddata distribution | @tesseract.js-data/eng 1.0.0, `4.0.0_best_int`; [source](https://github.com/naptha/tessdata) | Package declares MIT. Upstream Tesseract traineddata is distributed under Apache-2.0; both license texts accompany this project. |
| MediaPipe Tasks Vision | 1.4.0, [official project](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 and bundled third-party notices; `dist/vendor/mediapipe/LICENSE` and `NOTICE` |
| BlazeFace short-range | float16 version 1, [official model card](https://storage.googleapis.com/mediapipe-assets/MediaPipe%20BlazeFace%20Model%20Card%20%28Short%20Range%29.pdf) | Apache-2.0; distributed with the MediaPipe license and notices |

The bundled JavaScript and WebAssembly files are upstream distribution artifacts, not application source written for this project. Exact byte hashes and the official model URL are recorded in [vendor-manifest.json](docs/vendor-manifest.json). Rebuilding from the pinned package lock preserves the dependency versions; an upstream model URL's contents should still be checked against the recorded hash.

Sample photos were generated with AI specifically for this project. Their complete prompts, hashes and fictional contents are documented in [ASSET_PROVENANCE.md](docs/ASSET_PROVENANCE.md). No scraped personal photos or real customer records are included. The QR-like pattern in the weekend image is decorative and is not represented as a functioning QR code.
