# Synthetic photo asset provenance

Created on 2026-12-12 for BeforeYouPost.

## Generation mode

Both scenes were generated from scratch with the built-in `image_gen__imagegen` tool, using the imagegen skill's default built-in mode. The weekend draft was then reframed using the same built-in tool's image-edit mode. No API key, CLI fallback, paid application API call, externally sourced reference photograph, or uploaded personal image was used. The selected final tool outputs were copied into the project without further pixel editing.

The scenes, document contents, organization labels, contact information, booking reference and badge portrait were authored as fictional demo material. The pictured adult is generated and is not intended to depict an identified real person. A fictional name may coincidentally match a real person's name; this fixture does not identify or make claims about any such person. `example.com` addresses are illustrative.

## Files

| File | Actual dimensions | Bytes | SHA-256 |
|---|---:|---:|---|
| `dist/assets/workday.png` | 1536 × 1024 | 2444642 | `c130444666337febbe547183fa7164e8f3f077531b499161dae412a2b0dada3b` |
| `dist/assets/weekend.png` | 1536 × 1024 | 3208433 | `ba4298f163468c41de23037dabf11d7a42b990d1a8ec145adfb8f5478802b092` |

The initial weekend prompt requested 1024 × 1024 and returned 1254 × 1254. A subsequent built-in edit produced the selected 1536 × 1024 landscape version. The initial draft is not bundled in the project.

## Licensing and redistribution

These are original, project-authored synthetic assets intended to be distributed with BeforeYouPost under the project's license. No third-party stock image or independently licensed photograph was incorporated. This provenance record does not claim that generated outputs are unique or that they depict identifiable real people. Retain the synthetic-content disclosure when using the demo assets.

## Visual inspection

Both saved project files were opened with `view_image` after copying. The workday photograph visibly contains:

- Badge: `NORTHSTAR STUDIO`, `ALEX MORGAN`, `VISITOR`, plus a generated adult male portrait.
- Receipt: `HARBOUR COFFEE`, `18 EXAMPLE ROAD`, `SAT 12 DEC 09:42`.
- Laptop: `Project review`, `meet.example.com/room-842`, `Passcode: 842619`, `alex.morgan@example.com`.

The weekend photograph visibly contains:

- `WEEKEND DAY PASS`
- `MAPLE PIER`
- `ALEX MORGAN`
- `BOOKING REF: J7K8P9`
- `DEPARTS 15:10`

The weekend code-like square is generated decoration. No working QR payload was specified, and successful decoding has not been verified. Do not represent it as a known valid QR-code test fixture.

These are visual checks of authored image contents, not measured OCR, face-detection or barcode accuracy. No detector results, recall, privacy clearance, real-person identity or real location are claimed by this provenance record.

## Metadata inspection

A read-only PNG chunk scan found `IHDR`, `IDAT`, `IEND` and `caBX` in each file. No `eXIf`, `tEXt`, `zTXt` or `iTXt` chunks were found. The `caBX` content-credentials chunk was retained and was not semantically parsed. No actual GPS coordinates or EXIF information were supplied as generation inputs. This limited inspection is not a guarantee that every possible metadata field has been examined.

## Workday generation prompt

```text
Use case: photorealistic-natural.
Asset type: original synthetic photo fixture for a local social-photo privacy-review application.
Create ONE 1536x1024 landscape photograph of a warm cafe workday desk: pale oak tabletop, a ceramic latte near the upper left, a small closed notebook and pen, an open unbranded laptop on the right, a large visitor badge lying flat at lower left, and a large coffee receipt in the upper middle. Camera is almost overhead with only mild perspective. The badge, receipt, and laptop screen must all be in sharp focus and mostly front-facing to the viewer. This is a believable casually composed social post, not a graphic/UI mockup. Warm soft daylight, realistic paper grain, metal laptop and natural shadows.
The privacy clues must be unusually clear, high contrast, printed in large straight typeset letters with generous spacing. Make the three text-bearing rectangles occupy most of the image; no tiny text. No objects overlap the text.
Badge exact text, each on its own line: "NORTHSTAR STUDIO" / "ALEX MORGAN" / "VISITOR". Add a small but clear photo portrait of a wholly fictional adult man on the right of this badge, not based on any real person; the text remains large and readable.
Receipt exact text, each on its own line: "HARBOUR COFFEE" / "18 EXAMPLE ROAD" / "SAT 12 DEC 09:42". Use plain black sans serif or thermal-print lettering on light paper. No other text on the receipt.
Laptop screen: a simple white project document with large dark text and no branded application chrome. Exact text, each on its own line: "Project review" / "meet.example.com/room-842" / "Passcode: 842619" / "alex.morgan@example.com".
Render every character accurately, especially the domain, digits and colon. All of this is authored fictional demo data using reserved example.com addresses. Do not introduce any real company logos, real addresses, other legible text, actual social-media UI, captions, QR codes, detection rectangles, redaction boxes, watermarks or location coordinates.
```

## Weekend generation prompt

```text
Use case: photorealistic-natural.
Asset type: original synthetic photo fixture for a social-photo privacy-review app.
Create ONE 1024x1024 square photograph of a relaxed weekend picnic on a pale wooden waterside table. A large cream-colored day-pass ticket lies flat, nearly front-facing and sharp in the foreground, with a folded plain napkin, a small pastry and an unbranded drink nearby. At the very top edge, a soft out-of-focus glimpse of calm blue water and a simple wooden pier gives a casual travel-post feel. Warm natural daylight, believable shadows, paper grain and realistic materials.
The ticket must occupy at least half the photograph. Its printed text is high-contrast, straight, generously spaced and LARGE enough for OCR. Exact text, each on its own line:
"WEEKEND DAY PASS"
"MAPLE PIER"
"ALEX MORGAN"
"BOOKING REF: J7K8P9"
"DEPARTS 15:10"
These names and the location are entirely fictional demo content; use no real business logo, address or actual personal data. Put a small black-and-white decorative square code pattern in the lower right of the ticket, without embedding or claiming any working QR payload.
Composition should look like a real photo someone might share, not a webpage, collage, advertising mockup or infographic. Do not put detection boxes, redaction rectangles, captions, browser chrome, watermarks, coordinates, any other legible text, or real people anywhere in the scene. Preserve the exact booking reference J7K8P9 and time 15:10.
```

## Weekend built-in edit prompt

```text
Use case: precise-object-edit.
Edit target: the provided synthetic weekend picnic photo.
Change ONLY the canvas framing/aspect ratio to a 1536x1024 landscape image. Preserve the same natural photorealistic tabletop, drink, pastry, napkin, water and pier. Extend the scene on the left and right as needed and fit the full existing ticket inside the frame. Keep the ticket nearly front-facing, sharp and large enough to read. Do not crop or cover any ticket text. Keep all text EXACTLY as it is, each on its own line: "WEEKEND DAY PASS", "MAPLE PIER", "ALEX MORGAN", "BOOKING REF: J7K8P9", "DEPARTS 15:10". Keep the small black-and-white decorative code-like square without implying a valid QR payload. No people, real personal data, logos, new writing, detection boxes, redaction marks or watermarks. Requested output dimensions: precisely 1536 pixels wide by 1024 pixels high.
```
