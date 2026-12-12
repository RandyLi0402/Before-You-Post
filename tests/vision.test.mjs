import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeImage, normalizeBox, regionsFromOCR, regionsFromFaces } from '../dist/vision.js';
import { reviewRegions } from '../dist/engine.js';

// All examples are invented text and geometry; these tests persist no uploads.
const box = { x: 20, y: 10, w: 40, h: 20 };
const line = (text = 'alex.morgan@example.com', bbox = { x0: 20, y0: 10, x1: 60, y1: 30 }, confidence = 90) => ({ text, bbox, confidence });
const ocr = (...lines) => ({ blocks: [{ paragraphs: [{ lines }] }] });
const face = (score = .8, boundingBox = { originX: 20, originY: 10, width: 40, height: 20 }) => ({ boundingBox, categories: [{ score }] });
const near = (actual, expected) => {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-12, `${key}: ${actual[key]} != ${expected[key]}`);
};
const freeze = value => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};

test('pixel coordinates are normalized without changing the source object', () => {
  const original = freeze({ ...box });
  near(normalizeBox(original, 200, 100), { x: .1, y: .1, w: .2, h: .2 });
  assert.deepEqual(original, box);
});

test('padding expands both endpoints and clips to the actual image', () => {
  near(normalizeBox({ x: 1, y: 2, w: 97, h: 45 }, 100, 50, 3), { x: 0, y: 0, w: 1, h: 1 });
  near(normalizeBox({ x: -5, y: -3, w: 15, h: 10 }, 100, 100), { x: 0, y: 0, w: .1, h: .07 });
});

test('fully off-image and zero-area boxes do not become cover suggestions', () => {
  for (const value of [
    { x: -50, y: 0, w: 20, h: 10 }, { x: 100, y: 0, w: 5, h: 5 },
    { x: 0, y: 100, w: 5, h: 5 }, { x: 0, y: -50, w: 5, h: 5 },
    { ...box, w: 0 }, { ...box, h: -1 },
  ]) assert.equal(normalizeBox(value, 100, 100), null);
});

test('coordinate validation rejects non-numbers and non-finite values', () => {
  for (const key of ['x', 'y', 'w', 'h']) {
    for (const value of [NaN, Infinity, -Infinity, '20', true, null, undefined]) {
      assert.equal(normalizeBox({ ...box, [key]: value }, 100, 100), null, `${key}=${String(value)}`);
    }
  }
  assert.equal(normalizeBox(null, 100, 100), null);
});

test('invalid image dimensions or padding are rejected before conversion', () => {
  for (const dimension of [0, -1, NaN, Infinity, '100', true, undefined]) {
    assert.equal(normalizeBox(box, dimension, 100), null);
    assert.equal(normalizeBox(box, 100, dimension), null);
  }
  assert.equal(normalizeBox(box, 100, 100, NaN), null);
  assert.equal(normalizeBox(box, 100, 100, Infinity), null);
});

test('overflowing endpoint arithmetic cannot manufacture an on-image region', () => {
  assert.equal(normalizeBox({ x: -Number.MAX_VALUE, y: 10, w: Number.MAX_VALUE, h: 10 }, 100, 100, Number.MAX_VALUE), null);
});

test('negative padding is rejected rather than silently shrinking evidence', () => {
  assert.equal(normalizeBox(box, 100, 100, -2), null);
});

test('OCR line boxes include a three-pixel safety margin and normalized confidence', () => {
  const result = regionsFromOCR(ocr(line('  Email: alex.morgan@example.com  ')), 200, 100);
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'text');
  assert.equal(result[0].id, 'text-0');
  assert.equal(result[0].text, 'Email: alex.morgan@example.com');
  assert.equal(result[0].confidence, .9);
  near(result[0].bbox, { x: .085, y: .07, w: .23, h: .26 });
});

test('OCR preserves line ordering across blocks and paragraphs without combining text', () => {
  const data = { blocks: [
    { paragraphs: [{ lines: [line('First')] }, { lines: [line('Second')] }] },
    { paragraphs: [{ lines: [line('Third')] }] },
  ] };
  const result = regionsFromOCR(data, 200, 100);
  assert.deepEqual(result.map(r => [r.id, r.text]), [['text-0', 'First'], ['text-1', 'Second'], ['text-2', 'Third']]);
});

test('blank, oversized, absent and invalid OCR evidence is skipped', () => {
  const result = regionsFromOCR(ocr(
    line(' '), line('x'.repeat(1501)), line(4), line('Missing box', null),
    line('Bad geometry', { x0: NaN, y0: 1, x1: 10, y1: 10 }),
    line('Reversed', { x0: 20, y0: 10, x1: 10, y1: 20 }),
    line('Good'),
  ), 200, 100);
  assert.deepEqual(result.map(r => r.text), ['Good']);
  assert.equal(result[0].id, 'text-0');
});

test('OCR confidence is clamped and missing or invalid confidence remains unknown', () => {
  const values = [-10, 150, NaN, Infinity, '90', null];
  assert.deepEqual(regionsFromOCR(ocr(...values.map(v => line('Evidence', undefined, v))), 200, 100).map(r => r.confidence), [0, 1, null, null, null, null]);
});

test('OCR cap has stable unique IDs and does not mutate model output', () => {
  const data = freeze(ocr(...Array.from({ length: 405 }, (_, i) => line(`Fictional line ${i}`))));
  const snapshot = structuredClone(data);
  const result = regionsFromOCR(data, 200, 100);
  assert.equal(result.length, 400);
  assert.equal(new Set(result.map(r => r.id)).size, 400);
  assert.equal(result.at(-1).text, 'Fictional line 399');
  assert.deepEqual(data, snapshot);
});

test('missing OCR output produces no fabricated detections', () => {
  for (const data of [undefined, null, {}, { blocks: [] }, { blocks: [{ paragraphs: [] }] }]) assert.deepEqual(regionsFromOCR(data, 200, 100), []);
});

test('face boxes expand by fifteen percent of their largest dimension', () => {
  const result = regionsFromFaces({ detections: [face()] }, 200, 100);
  assert.equal(result.length, 1);
  assert.deepEqual({ id: result[0].id, kind: result[0].kind, text: result[0].text, confidence: result[0].confidence }, { id: 'face-0', kind: 'face', text: 'Face detected', confidence: .8 });
  near(result[0].bbox, { x: .07, y: .04, w: .26, h: .32 });
});

test('invalid and entirely off-image faces are not displayed', () => {
  const bad = [
    {}, face(.8, { originX: NaN, originY: 1, width: 10, height: 10 }),
    face(.8, { originX: 1, originY: Infinity, width: 10, height: 10 }),
    face(.8, { originX: 1, originY: 1, width: -10, height: 10 }),
    face(.8, { originX: 500, originY: 1, width: 10, height: 10 }),
  ];
  assert.deepEqual(regionsFromFaces({ detections: bad }, 200, 100), []);
});

test('face confidence cannot leak non-finite provider data into the review engine', () => {
  const values = [NaN, Infinity, -Infinity, '0.8', undefined, null];
  for (const score of values) {
    const detection = face(); detection.categories = [{ score }];
    const regions = regionsFromFaces({ detections: [detection] }, 200, 100);
    assert.equal(regions.length, 1);
    assert.equal(regions[0].confidence, null, `confidence ${String(score)} must be unknown`);
    assert.equal(reviewRegions(regions).clues.filter(c => c.category === 'face').length, 1, 'valid face geometry must not disappear due to malformed confidence');
  }
});

test('out-of-range face confidence is clamped like OCR confidence', () => {
  assert.deepEqual(regionsFromFaces({ detections: [face(-.2), face(1.2)] }, 200, 100).map(r => r.confidence), [0, 1]);
});

test('face cap, missing output and immutability preserve the model boundary', () => {
  for (const value of [undefined, null, {}, { detections: [] }]) assert.deepEqual(regionsFromFaces(value, 200, 100), []);
  const data = freeze({ detections: Array.from({ length: 55 }, () => face()) });
  const snapshot = structuredClone(data);
  const result = regionsFromFaces(data, 200, 100);
  assert.equal(result.length, 50);
  assert.equal(result.at(-1).id, 'face-49');
  assert.deepEqual(data, snapshot);
});

test('an already cancelled scan never accesses or snapshots photo pixels', async () => {
  const controller = new AbortController(); controller.abort();
  const image = { get naturalWidth() { throw new Error('pixels accessed'); } };
  await assert.rejects(analyzeImage(image, () => assert.fail('progress after abort'), { signal: controller.signal }), error => error.name === 'AbortError');
});

test('invalid or over-limit image dimensions fail before accessing browser APIs', async () => {
  for (const [width, height] of [[0, 1], [-1, 1], [NaN, 10], [Infinity, 10], [8000, 6000], ['100', 100]]) {
    await assert.rejects(analyzeImage({ width, height }), /under 40 megapixels/);
  }
});
