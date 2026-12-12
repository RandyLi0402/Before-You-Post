import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reviewRegions, buildConnections } from "../dist/engine.js";

const box = (x = 0.1, y = 0.1, w = 0.4, h = 0.04) => ({ x, y, w, h });
const text = (id, value, y = 0.1, x = 0.1) => ({ id, kind: "text", text: value, confidence: 90, bbox: box(x, y) });
const categories = (review) => new Set(review.clues.map((c) => c.category));

test("empty detections yield no invented clues or connections", () => {
  const review = reviewRegions([], { width: 1200, height: 800 });
  assert.deepEqual(review.clues, []);
  assert.deepEqual(review.connections, []);
  assert.equal(review.counts.validRegions, 0);
});

test("ordinary amounts, dates, counts and prose are not automatically private", () => {
  const review = reviewRegions([
    text("a", "Total: HK$1,234.50\nInvoice: 6123 4567\n2026-12-12\n12:30\n12345678"),
    text("b", "Our employee benefits are improving. Password required."),
    text("c", "Sales grew 12% and 12000000 units shipped."),
  ]);
  assert.deepEqual(review.clues, []);
});

test("contact rules find email, HK formatted and labelled international numbers", () => {
  const review = reviewRegions([
    text("email", "Email: alex.chan@example.com"),
    text("hk", "+852 6123 4567", 0.3),
    text("us", "Telephone: (415) 555-0123", 0.5),
    text("handle", "Instagram: @alex.chan", 0.7),
  ]);
  assert.deepEqual([...categories(review)].sort(), ["email", "phone", "username"]);
  assert.equal(review.clues.filter((c) => c.category === "phone").length, 2);
  assert.equal(review.clues.filter((c) => c.category === "username").length, 1);
});

test("meeting evidence across adjacent OCR lines forms a coverage-aware connection", () => {
  const review = reviewRegions([
    text("join", "https://meet.google.com/abc-defg-hij", 0.1),
    text("code", "Passcode: 729481", 0.16),
  ]);
  assert.equal(review.connections.length, 1);
  const connection = review.connections[0];
  assert.equal(connection.kind, "meeting_access");
  assert.equal(connection.status, "visible");
  const firstCovered = buildConnections(review.clues, [connection.clueIds[0]])[0];
  assert.equal(firstCovered.status, "partially_covered");
  assert.equal(firstCovered.remainingClueIds.length, 1);
  assert.deepEqual(firstCovered.coverage, { covered: 1, total: 2 });
  const bothCovered = buildConnections(review.clues, new Set(connection.clueIds))[0];
  assert.equal(bothCovered.status, "covered");
  assert.deepEqual(bothCovered.remainingClueIds, []);
  assert.equal(bothCovered.id, connection.id);
  assert.equal(review.connections[0].status, "visible", "coverage update must not mutate original review");
});

test("meeting homepages, lookalike hosts, lone codes and distant fields do not imply access", () => {
  assert.equal(reviewRegions([text("home", "https://zoom.us/about")]).clues.length, 0);
  assert.equal(reviewRegions([text("fake", "https://zoom.us.evil.example/j/123456")]).clues.length, 0);
  assert.equal(reviewRegions([text("code", "Passcode: 123456")]).connections.length, 0);
  const distant = reviewRegions([
    text("join", "https://zoom.us/j/123456789", 0.05),
    text("code", "Passcode: 123456", 0.85),
  ]);
  assert.equal(distant.connections.length, 0);
});

test("schemeless canonical meeting URLs work; unknown services require local context", () => {
  for (const value of ["meet.google.com/abc-defg-hij", "zoom.us/j/123456789", "acme.zoom.us/j/123456789"]) {
    const review = reviewRegions([text("link", value)]);
    assert.equal(review.clues[0].category, "meeting_link");
    assert.equal(review.clues[0].basis, "direct");
  }
  const generic = [text("link", "meet.provider.example/room-817", 0.1), text("code", "Passcode: 493821", 0.16)];
  const review = reviewRegions(generic);
  assert.equal(review.clues.find((c) => c.category === "meeting_link").basis, "contextual");
  assert.equal(review.connections[0].kind, "meeting_access");
  assert.equal(reviewRegions([generic[0]]).clues.length, 0, "unknown meeting-shaped URL needs context");
  assert.equal(reviewRegions([text("shop", "https://store.example/products/817"), generic[1]]).connections.length, 0);
  assert.equal(reviewRegions([generic[0], text("code", "Passcode: 493821", 0.85)]).connections.length, 0);
});

test("organization is explicit evidence and is never invented from an email domain", () => {
  const alone = reviewRegions([text("email", "alex@acme.example")]);
  assert.deepEqual([...categories(alone)], ["email"]);
  assert.equal(alone.connections.length, 0);
  const combined = reviewRegions([
    text("org", "Company: ACME Logistics", 0.1),
    text("mail", "alex@acme.example", 0.17),
    text("badge", "VISITOR", 0.23),
    text("name", "Name: Alex Chan", 0.29),
  ]);
  assert.ok(categories(combined).has("badge"));
  assert.ok(categories(combined).has("name"));
  assert.equal(combined.connections.filter((c) => c.kind === "workplace_association").length, 2);
  assert.ok(combined.connections.every((c) => /does not prove employment/.test(c.explanation)));
  const employee = reviewRegions([text("badge", "Company: ACME\nEmployee: Alex Chan")]);
  assert.ok(categories(employee).has("name"));
  assert.equal(employee.connections[0].kind, "workplace_association");
});

test("a location and adjacent timestamp form a qualified single-event inference", () => {
  const review = reviewRegions([
    text("address", "Flat 8A, 12 Queen's Road Central, Hong Kong", 0.1),
    text("time", "SAT12DEC09:30", 0.16),
  ]);
  assert.ok(categories(review).has("address"));
  const timestamp = review.clues.find((c) => c.category === "timestamp");
  assert.equal(timestamp.priority, "low");
  assert.equal(timestamp.basis, "contextual");
  assert.equal(review.connections[0].kind, "when_and_where");
  assert.match(review.connections[0].explanation, /does not establish a repeated routine/);
  assert.equal(reviewRegions([text("time", "2026-12-12 09:30")]).clues.length, 0);
});

test("unlabelled badge names need explicit context and constrained word shapes", () => {
  const review = reviewRegions([
    text("org", "Harbour Design Studio", 0.1),
    text("name", "Jamie Rivera", 0.17),
    text("badge", "VISITOR", 0.23),
  ]);
  const name = review.clues.find((c) => c.category === "name");
  const organization = review.clues.find((c) => c.category === "organization");
  assert.equal(name.basis, "contextual");
  assert.deepEqual(name.regionIds, ["name"], "redaction covers the candidate field, not the whole badge");
  assert.deepEqual(name.contextRegionIds, ["badge"]);
  assert.equal(name.contextEvidence, "VISITOR");
  assert.match(name.detail, /no identity was verified/);
  assert.equal(organization.basis, "contextual");
  assert.equal(review.connections[0].kind, "workplace_association");
  assert.equal(reviewRegions([text("name", "Jamie Rivera"), text("org", "Harbour Design Studio", 0.2)]).clues.length, 0);
  assert.equal(reviewRegions([text("name", "Jamie Rivera", 0.1), text("badge", "VISITOR", 0.85)]).clues.filter((c) => c.category === "name").length, 0);
});

test("badge context does not convert menu items, dates, headings or organisations to names", () => {
  for (const value of ["PROJECT REVIEW", "Pasta Salad", "Orange Juice", "18 EXAMPLE ROAD", "SAT DEC", "09:42", "BUSINESS CLASS", "Harbour Design Studio", "WiFi Password", "AB7C9D", "a i ana"]) {
    const review = reviewRegions([text("candidate", value, 0.1), text("badge", "VISITOR", 0.17)]);
    assert.equal(review.clues.filter((c) => c.category === "name").length, 0, value);
  }
});

test("unlabelled name-shaped text on a boarding pass is explicitly contextual", () => {
  const review = reviewRegions([text("header", "BOARDING PASS", 0.1), text("person", "Taylor Wong", 0.17)]);
  const clue = review.clues.find((c) => c.category === "name");
  assert.ok(clue);
  assert.equal(clue.basis, "contextual");
  assert.deepEqual(clue.contextRegionIds, ["header"]);
  assert.equal(review.connections.length, 0, "no reference was detected, so no booking inference");
});

test("recorded actual OCR regions produce source-backed badge and meeting chains", () => {
  const fixture = JSON.parse(readFileSync(new URL("../docs/actual-ocr-runs.json", import.meta.url), "utf8"));
  const report = fixture.reports.find((entry) => entry.sample === "workday");
  assert.equal(report.mode, "actual_local_OCR_model_run");
  const review = reviewRegions(report.regions);
  const seen = categories(review);
  assert.ok(seen.has("name"));
  assert.ok(seen.has("organization"));
  assert.ok(review.connections.some((c) => c.kind === "workplace_association"));
  assert.ok(review.connections.some((c) => c.kind === "meeting_access"));
  assert.ok(review.connections.some((c) => c.kind === "when_and_where"));
  const regionIds = new Set(report.regions.map((r) => r.id));
  assert.ok(review.clues.every((c) => c.regionIds.every((id) => regionIds.has(id))));
});

test("booking links require an actual labelled name and nearby reference", () => {
  const review = reviewRegions([
    text("booking", "Booking reference: AB7C9D", 0.1),
    text("name", "Passenger: CHAN TAI MAN", 0.16),
  ]);
  assert.equal(review.connections[0].kind, "booking_details");
  assert.equal(review.connections[0].clueIds.length, 2);
  assert.equal(reviewRegions([text("ref", "Booking reference: AB7C9D")]).connections.length, 0);
  assert.equal(reviewRegions([text("name", "Name: Alex Chan")]).clues.length, 0);
});

test("financial identifiers need account labels or masked endings with bank context", () => {
  const review = reviewRegions([
    text("acct", "Account number: 123-456789-001", 0.1),
    text("bank", "HSBC", 0.4),
    text("card", "Visa ending 4321", 0.46),
  ]);
  const accounts = review.clues.filter((c) => c.category === "account");
  assert.equal(accounts.length, 2);
  assert.deepEqual(accounts.find((c) => c.title === "Bank and card ending").regionIds, ["card", "bank"]);
  assert.equal(reviewRegions([text("four", "Order 4321\nVisa ending 4321")]).clues.length, 0);
  assert.equal(reviewRegions([text("bank", "HSBC")]).clues.length, 0);
});

test("Wi-Fi secrets are not accidentally linked to an unrelated meeting", () => {
  const review = reviewRegions([
    text("join", "https://zoom.us/j/123456789", 0.05),
    text("wifi", "SSID: HomeNetwork", 0.65),
    text("pw", "Password: guest1234", 0.71),
  ]);
  assert.ok(categories(review).has("wifi_password"));
  assert.equal(review.connections.length, 1);
  assert.equal(review.connections[0].kind, "wifi_access");
});

test("face and undecoded QR findings disclose their recognition limits", () => {
  const review = reviewRegions([
    { id: "face", kind: "face", bbox: box(0.2, 0.2, 0.1, 0.15) },
    { id: "qr", kind: "qr", text: "", bbox: box(0.6, 0.6, 0.1, 0.1) },
  ]);
  assert.deepEqual([...categories(review)], ["face", "qr"]);
  assert.match(review.clues[0].evidence, /no identity recognition/);
  assert.match(review.clues[1].detail, /not been decoded/);
  assert.equal(review.connections.length, 0);
});

test("boxes clamp to image endpoints; invalid, huge and nonfinite inputs are rejected", () => {
  const input = { id: "edge", kind: "face", bbox: box(-0.1, 0.9, 0.3, 0.3) };
  const original = JSON.stringify(input);
  const review = reviewRegions([
    input,
    { id: "nan", kind: "face", bbox: box(NaN) },
    { id: "inf", kind: "face", bbox: box(0, 0, Infinity, 0.1) },
    { id: "outside", kind: "face", bbox: box(2, 0, 0.2, 0.2) },
    { id: "negative", kind: "face", bbox: box(0, 0, -1, 0.2) },
    { id: "bool", kind: "face", bbox: box(true) },
    { id: "overflow", kind: "face", bbox: box(Number.MAX_VALUE, 0, Number.MAX_VALUE, 0.2) },
    { id: "confidence", kind: "face", confidence: NaN, bbox: box() },
  ]);
  assert.equal(review.clues.length, 1);
  assert.equal(review.counts.skippedRegions, 7);
  const result = review.clues[0].bbox;
  assert.equal(result.x, 0);
  assert.ok(Math.abs(result.w - 0.2) < 1e-12);
  assert.ok(Math.abs(result.h - 0.1) < 1e-12);
  assert.equal(JSON.stringify(input), original);
  assert.throws(() => reviewRegions([], { width: Infinity }), TypeError);
  assert.throws(() => reviewRegions([], { height: true }), TypeError);
  assert.throws(() => reviewRegions(null), TypeError);
  assert.equal(reviewRegions([{ id: "unknown-confidence", kind: "face", confidence: null, bbox: box() }]).clues.length, 1);
});

test("connections reject evidence-free fabricated clues and ignore unknown covered IDs", () => {
  const review = reviewRegions([
    text("org", "Company: ACME", 0.1),
    text("email", "alex@example.com", 0.16),
  ]);
  const broken = review.clues.map((c) => ({ ...c, evidence: "" }));
  assert.deepEqual(buildConnections(broken), []);
  assert.equal(buildConnections(review.clues, ["not-a-clue"])[0].status, "visible");
  assert.throws(() => buildConnections(review.clues, "clue-1"), TypeError);
});

test("script-like OCR is retained only as literal evidence, never executed or rendered", () => {
  const payload = '<script>globalThis.__privacyExecuted = true</script> Email: alex@example.com';
  const review = reviewRegions([text("script", payload)]);
  assert.equal(globalThis.__privacyExecuted, undefined);
  assert.equal(review.clues[0].evidence, payload);
  assert.equal(typeof review.clues[0].evidence, "string");
  assert.ok(!("html" in review.clues[0]));
});
