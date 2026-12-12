# BeforeYouPost — portfolio description

## Short description

**Browser-local photo privacy review with evidence-backed findings and editable redaction.**

BeforeYouPost helps people review small disclosures in a photo before sharing it. Pretrained English OCR and face models run locally in the browser, while an inspectable rule engine highlights details and qualified combinations, such as a meeting URL with a nearby passcode. Users can inspect source evidence, add opaque covers, re-scan the edited pixels and export a new PNG. No cloud inference service or API key is required.

## CV bullets

- Built **BeforeYouPost**, a browser-local photo review application integrating pretrained English OCR and face detection with evidence-backed findings, user-controlled redaction and PNG export.
- Implemented rules for possible multi-clue disclosures and a protected-pixel re-scan workflow; verified the development snapshot with **50 automated tests** and a real browser walkthrough on fictional photo fixtures.

## Application paragraph

I built BeforeYouPost to make photo privacy review understandable and actionable. The application combines pretrained browser-based OCR and face detection with source-backed review rules, editable opaque covers and a re-scan of the protected pixels. Each suggestion is tied to visible evidence, and users can see how combinations of clues may reveal more than individual details. The project demonstrates my approach to AI products: define a clear user decision, choose suitable models, make their output inspectable and verify the complete workflow.

## Technical explanation

Tesseract reads English text and BlazeFace locates faces. The review engine uses text patterns and nearby context to suggest details, then combines supporting clues into possible disclosures. For example, a meeting-access connection requires a visible link and a nearby code; an organisation is not inferred from an email domain alone. Users can cover either supporting detail and see the connection's coverage update. The models then re-scan the edited pixels, and canvas renders the solid covers into a new PNG.

The separation between recognition, rules and editing keeps each step inspectable. The app does not call an LLM or identify people. Contextual names and affiliations remain suggestions, and a zero-result re-scan does not guarantee privacy.

## Product decisions to discuss

- **Local processing:** images and OCR results stay in browser memory; bundled models load from the application's host.
- **Evidence over scores:** users can inspect the text and image area behind each suggestion instead of interpreting an unexplained risk percentage.
- **User control:** automatic findings can be covered individually, with manual covers available for missed details.
- **Verification loop:** re-scanning uses protected pixels, while earlier findings remain available for review.

For AI product, consulting or financial-services roles, the transferable skills are model integration, evidence presentation, sensitive-data handling, exception states and workflow verification. This project demonstrates those skills through a consumer photo tool.

The observed results and verification limits are recorded in [VERIFICATION.md](VERIFICATION.md). The demo photos are fictional, AI-generated fixtures; see [asset provenance](ASSET_PROVENANCE.md).
