import test, { before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { request, Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const project = fileURLToPath(new URL('../', import.meta.url));
const dist = join(project, 'dist');
const json = async path => JSON.parse(await readFile(join(project, path), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let server, base, signalHandler;

before(async () => {
  // Run the real static routes in-process; only choose an available loopback port.
  // This also works where creating a child Node process is prohibited.
  const listen = Server.prototype.listen;
  const previousSignals = new Set(process.listeners('SIGINT'));
  const hook = mock.method(Server.prototype, 'listen', function (...args) {
    server = this;
    return Reflect.apply(listen, this, [0, '127.0.0.1', args.at(-1)]);
  });
  try { await import('../scripts/serve.mjs?files-tests'); }
  finally { hook.mock.restore(); }
  signalHandler = process.listeners('SIGINT').find(handler => !previousSignals.has(handler));
  if (!server.listening) await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  base = `http://127.0.0.1:${server.address().port}/`;
});

after(async () => {
  if (signalHandler) process.removeListener('SIGINT', signalHandler);
  if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

function http(path, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const req = request(new URL(base), { path, method, timeout: 5000, headers: body === undefined ? {} : { 'Content-Length': Buffer.byteLength(body) } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('Local static request timed out')));
    req.end(body);
  });
}

test('bundled model and library bytes match every manifest hash', async () => {
  const manifest = await json('docs/vendor-manifest.json');
  const seen = new Set();
  for (const entry of manifest.files) {
    assert.match(entry.file, /^(?:vendor|models)\/[a-zA-Z0-9_./-]+$/);
    assert.ok(!entry.file.split('/').includes('..'), `unexpected path: ${entry.file}`);
    assert.ok(!seen.has(entry.file), `duplicate manifest entry: ${entry.file}`); seen.add(entry.file);
    const bytes = await readFile(join(dist, entry.file));
    assert.equal(bytes.length, entry.bytes, entry.file);
    assert.equal(hash(bytes), entry.sha256, entry.file);
  }
  const bundled = [];
  async function walk(directory, prefix) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) await walk(join(directory, entry.name), `${prefix}${entry.name}/`);
      else bundled.push(`${prefix}${entry.name}`);
    }
  }
  await walk(join(dist, 'vendor'), 'vendor/'); await walk(join(dist, 'models'), 'models/');
  assert.deepEqual([...seen].sort(), bundled.sort(), 'every runtime dependency must be tracked');
  assert.ok(seen.has('models/eng.traineddata.gz'));
  assert.ok(seen.has('models/blaze_face_short_range.tflite'));
});

test('declared dependency versions agree with the lockfile and bundled manifest', async () => {
  const pkg = await json('package.json'), lock = await json('package-lock.json'), manifest = await json('docs/vendor-manifest.json');
  assert.deepEqual(manifest.libraries, pkg.dependencies);
  for (const [name, version] of Object.entries(pkg.dependencies)) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(lock.packages[`node_modules/${name}`].version, version, name);
    assert.equal(lock.packages[''].dependencies[name], version, name);
  }
});

test('synthetic photo fixtures match their recorded provenance and dimensions', async () => {
  const provenance = await readFile(join(project, 'docs/ASSET_PROVENANCE.md'), 'utf8');
  for (const [name, expected] of Object.entries({
    workday: 'c130444666337febbe547183fa7164e8f3f077531b499161dae412a2b0dada3b',
    weekend: 'ba4298f163468c41de23037dabf11d7a42b990d1a8ec145adfb8f5478802b092',
  })) {
    const bytes = await readFile(join(dist, `assets/${name}.png`));
    assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137,80,78,71,13,10,26,10]));
    assert.equal(bytes.readUInt32BE(16), 1536); assert.equal(bytes.readUInt32BE(20), 1024);
    assert.equal(hash(bytes), expected, name); assert.ok(provenance.includes(expected), name);
  }
  assert.match(provenance, /fictional/i);
  assert.match(provenance, /successful decoding has not been verified/i);
});

test('application source has local model paths and disables OCR persistence', async () => {
  const vision = await readFile(join(dist, 'vision.js'), 'utf8');
  assert.match(vision, /workerPath\s*:\s*asset\(['"]\.\/vendor\//);
  assert.match(vision, /corePath\s*:\s*asset\(['"]\.\/vendor\//);
  assert.match(vision, /langPath\s*:\s*asset\(['"]\.\/models['"]\)/);
  assert.match(vision, /modelAssetPath\s*:\s*asset\(['"]\.\/models\//);
  assert.match(vision, /cacheMethod\s*:\s*['"]none['"]/);
  for (const source of ['app.js', 'vision.js', 'engine.js']) {
    const code = await readFile(join(dist, source), 'utf8');
    // This is a source-level regression guard, not a browser network audit.
    assert.doesNotMatch(code, /\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)\b/, source);
    for (const [, specifier] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)['"]([^'"]+)['"]/g)) assert.ok(specifier.startsWith('./'), `${source}: ${specifier}`);
  }
});

test('HTML and CSS do not load external scripts, fonts, images or styles', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  const css = await readFile(join(dist, 'styles.css'), 'utf8');
  assert.doesNotMatch(html, /(?:src|href|action)\s*=\s*['"]\s*(?:https?:)?\/\//i);
  assert.doesNotMatch(css, /(?:@import\s*|url\s*\(\s*)['"]?\s*(?:https?:)?\/\//i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
});

test('actual HTTP routes serve app and local ML assets with usable MIME types', async () => {
  for (const [path, mime] of [
    ['/', 'text/html'], ['/app.js', 'text/javascript'], ['/vision.js', 'text/javascript'],
    ['/vendor/tesseract/worker.min.js', 'text/javascript'],
    ['/models/eng.traineddata.gz', 'application/gzip'],
    ['/models/blaze_face_short_range.tflite', 'application/octet-stream'],
    ['/vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'application/wasm'],
    ['/assets/workday.png', 'image/png'],
  ]) {
    const res = await http(path, 'HEAD');
    assert.equal(res.status, 200, path); assert.ok(res.headers['content-type'].startsWith(mime), path);
    assert.equal(res.body.length, 0, path); assert.ok(Number(res.headers['content-length']) > 0, path);
    assert.equal(res.headers['cache-control'], 'no-store', path);
    assert.equal(res.headers['x-content-type-options'], 'nosniff', path);
    assert.equal(res.headers['referrer-policy'], 'no-referrer', path);
  }
});

test('static server refuses upload methods and does not expose project metadata', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await http('/', method, 'fictional-test-only');
    assert.equal(res.status, 405, method);
  }
  for (const path of ['/.env', '/package.json', '/tests/fixtures/workday-ocr.json', '/tests/files.test.mjs', '/%2e%2e%5cpackage.json', '/%00']) {
    const res = await http(path);
    assert.equal(res.status, 404, path);
    assert.equal(res.body.toString(), 'Not found', path);
  }
});

async function appHarness(document = {}) {
  // Exercise the shipped functions without auto-initializing a browser UI.
  // Imports and the single startup call are excluded; no function bodies are rewritten.
  const source = (await readFile(join(dist, 'app.js'), 'utf8')).replace(/^import[^\n]+\n/gm, '').replace(/^initialize\(\);\s*$/m, '');
  const context = { document, Blob, URL, Date, setTimeout };
  runInNewContext(source + '\n globalThis.api={state,renderCanvas,coveredIds,pointerPoint,dragBox,downloadSummary,captureDownloads(){download=(blob,filename)=>{globalThis.downloaded={blob,filename};};}};', context);
  return { ...context.api, context };
}

test('protected rendering burns opaque manual masks into original-resolution pixels', async () => {
  const { state, renderCanvas } = await appHarness();
  state.image = { naturalWidth: 2000, naturalHeight: 1000 };
  state.view = 'original';
  state.manual = [{ id: 'manual-1', bbox: { x: .1234, y: .2345, w: .0567, h: .0789 } }];
  const calls = [];
  const ctx = { clearRect: (...args) => calls.push(['clear', ...args]), drawImage: (...args) => calls.push(['image', ...args]), fillRect: (...args) => calls.push(['fill', ...args]) };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  renderCanvas(canvas, true);
  assert.equal(canvas.width, 2000); assert.equal(canvas.height, 1000);
  assert.equal(ctx.fillStyle, '#111f2e', 'six-digit CSS colour is fully opaque');
  const fill = calls.find(call => call[0] === 'fill');
  assert.deepEqual(fill, ['fill', 246, 234, 115, 80]);
  assert.ok(fill[1] <= .1234 * 2000 && fill[1] + fill[3] >= (.1234 + .0567) * 2000);
  assert.ok(fill[2] <= .2345 * 1000 && fill[2] + fill[4] >= (.2345 + .0789) * 1000);
  calls.length = 0; renderCanvas(canvas, false);
  assert.equal(calls.some(call => call[0] === 'fill'), false, 'original preview can hide covers without changing protected export');
});

test('manual coverage requires complete containment rather than any overlap', async () => {
  const { state, coveredIds } = await appHarness();
  state.clues = [
    { id: 'inside', bbox: { x: .2, y: .2, w: .1, h: .1 } },
    { id: 'partial', bbox: { x: .4, y: .4, w: .2, h: .2 } },
    { id: 'outside', bbox: { x: .7, y: .7, w: .1, h: .1 } },
  ];
  state.manual = [{ id: 'manual-1', bbox: { x: .1, y: .1, w: .4, h: .4 } }];
  assert.deepEqual(Array.from(coveredIds()), ['inside']);
});

test('manual drag coordinates map from the displayed image into normalized space', async () => {
  const { pointerPoint, dragBox } = await appHarness({ getElementById: () => ({ getBoundingClientRect: () => ({ left: 200, top: 100, width: 500, height: 250 }) }) });
  const start = pointerPoint({ clientX: 650, clientY: 300 });
  const end = pointerPoint({ clientX: 250, clientY: 125 });
  const box = dragBox(start, end);
  assert.ok(Math.abs(box.x - .1) < 1e-12 && Math.abs(box.y - .1) < 1e-12);
  assert.ok(Math.abs(box.w - .8) < 1e-12 && Math.abs(box.h - .7) < 1e-12);
  assert.equal(pointerPoint({ clientX: -10, clientY: 500 }).x, 0);
  assert.equal(pointerPoint({ clientX: -10, clientY: 500 }).y, 1);
});

test('the explicit review-summary download excludes filename and OCR evidence', async () => {
  const { state, downloadSummary, captureDownloads, context } = await appHarness();
  state.scanned = true; state.name = 'fictional-sensitive-filename.png';
  state.clues = [{ id: 'email', category: 'email', title: 'Email', evidence: 'fictional-private@example.com', bbox: { x: .1, y: .1, w: .2, h: .1 } }];
  state.engines = [{ name: 'Text recognition', status: 'error' }];
  state.lastScanNote = 'One flagged detail. Inspect the image.';
  captureDownloads(); downloadSummary();
  const summary = await context.downloaded.blob.text();
  assert.equal(context.downloaded.filename, 'beforeyoupost-review.txt');
  assert.ok(summary.includes('Text recognition: error'));
  assert.ok(summary.includes('Flagged details: 1'));
  assert.ok(!summary.includes(state.name));
  assert.ok(!summary.includes('fictional-private@example.com'));
});
