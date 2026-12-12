# Two-minute interview demo

Demonstrate one clear story: **a normal photo contains small details that become more revealing together**.

## Prepare

Start the app locally and open `http://localhost:8503`. Use **Workday**, the fictional cafe photo. Run a scan once before presenting if you need to load the roughly 45 MiB of local model and vendor assets. Reset the review before the live walkthrough, and leave enough time for another real scan.

This demo uses local OCR and face detection. If a model is unavailable, show its status and demonstrate manual covers.

## 0:00–0:20 — The problem

Show the original photograph.

> “This looks like an ordinary cafe work photo. Before posting it, I want a quick way to review the details in the background.”

Select **Reveal the details**.

> “The browser runs an existing English text model and face detector. The photo stays on the device; there is no API key or cloud image upload.”

## 0:20–0:55 — Make the findings understandable

Select a meeting link or passcode finding, then show its source evidence and highlighted area.

> “The model reads the text. The review engine then looks for specific patterns. Each suggestion is connected to something actually visible in the photo.”

Open **The clues connect**.

> “The more interesting part is the combination. A meeting URL beside a passcode may expose access details. An address beside a timestamp may reveal a time and place. A possible name beside an organisation label may reveal an affiliation. These are qualified possibilities, not verified identity or employment.”

The observed Workday run produced 9 findings and 3 connections. Let the live result determine what you show; those counts are not a required result or a benchmark.

## 0:55–1:30 — Give the user control

Cover one supporting clue and show the corresponding connection becoming partly covered. Then use **Cover all suggestions** and compare **Original** with **Protected**.

> “You choose what to hide. The interface tracks which supporting details remain visible, and you can draw a cover over something the models missed.”

Select **Re-scan protected photo**.

> “This runs the detectors again on the edited pixels. It isn't just hiding the old warnings.”

If the result is zero, say **“No new findings in this scan.”** Do not say “The photo is safe now.” Earlier findings remain in the review so the user can inspect what was covered.

## 1:30–2:00 — Output and product judgement

Select **Download protected PNG**, then inspect the exported file if your browser makes it available.

> “The export renders solid covers into a new image. It does not copy the source file's original metadata. I still ask the user to inspect the whole photo because this pipeline checks English text and faces, not every visual disclosure.”

> “I combined pretrained recognition models with an explicit rule layer so users can inspect each suggestion and control the result. The complete workflow runs locally, from recognition through editing and re-scanning.”

## Technical discussion

- **What is the product idea?** Combine source-backed detail review, possible multi-clue disclosures and editable redaction in one local workflow. The user can see why a suggestion appeared and decide what to cover.
- **Which models are used?** Pretrained Tesseract English LSTM OCR and MediaPipe BlazeFace. The connection layer uses explicit text and proximity rules, so its evidence can be inspected separately from model output.
- **How was it checked?** The final development snapshot passed 50 automated tests. Real browser checks exercised OCR, face detection, coverage updates and protected-pixel re-scanning on an authored fixture. This is functional verification, not an accuracy study.
- **What comes next?** Evaluate consented, more varied photos with labelled expected findings; measure misses and false positives; check exported files and browser compatibility. Keep user corrections available rather than presenting a stronger certainty score.
- **Why no LLM?** The current workflow benefits from local text and face detection plus auditable rules. Adding an LLM would need a concrete improvement that justifies extra latency and a new data-handling decision.

See [VERIFICATION.md](VERIFICATION.md) for the exact checks and outstanding limitations, including the observed download-handler result and incomplete export-byte inspection.
