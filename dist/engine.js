/**
 * Evidence-based privacy review of OCR / face / QR detector output.
 * Recognition happens in the adapters. These rules neither identify people nor
 * estimate a probability of harm. All returned text is plain data, never HTML.
 */
export const RULE_VERSION = "1.0.0";

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const clamp = (value) => Math.max(0, Math.min(1, value));

function cleanBox(box) {
  if (!box || ![box.x, box.y, box.w, box.h].every(finite)) return null;
  if (box.w <= 0 || box.h <= 0) return null;
  // Clamp endpoints separately: a partly off-image detection remains usable.
  const x = clamp(box.x), y = clamp(box.y);
  const right = clamp(box.x + box.w), bottom = clamp(box.y + box.h);
  if (!finite(box.x + box.w) || !finite(box.y + box.h)) return null;
  if (right <= x || bottom <= y) return null;
  return { x, y, w: right - x, h: bottom - y };
}

function unionBox(sources) {
  const left = Math.min(...sources.map((r) => r.bbox.x));
  const top = Math.min(...sources.map((r) => r.bbox.y));
  const right = Math.max(...sources.map((r) => r.bbox.x + r.bbox.w));
  const bottom = Math.max(...sources.map((r) => r.bbox.y + r.bbox.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function nearby(a, b) {
  if (a.regionIds && b.regionIds && a.regionIds.some((id) => b.regionIds.includes(id))) return true;
  if (a.id && Array.isArray(b.regionIds) && b.regionIds.includes(a.id)) return true;
  if (b.id && Array.isArray(a.regionIds) && a.regionIds.includes(b.id)) return true;
  const p = a.bbox, q = b.bbox;
  if (!p || !q) return false;
  const dx = Math.max(0, p.x - q.x - q.w, q.x - p.x - p.w);
  const dy = Math.max(0, p.y - q.y - q.h, q.y - p.y - p.h);
  const cx = Math.abs(p.x + p.w / 2 - q.x - q.w / 2);
  const cy = Math.abs(p.y + p.h / 2 - q.y - q.h / 2);
  // Adjacent lines on one card are compatible; opposite sides of a photo are not.
  return dx <= 0.08 && dy <= 0.16 && cx <= 0.45 && cy <= 0.35;
}

function sourceNear(region, clues, categories) {
  return clues.filter((clue) => categories.includes(clue.category) && nearby(region, clue));
}

function meetingLinkBasis(text, hasCredentialContext = false) {
  // OCR often omits the scheme. Unknown services need both a meeting-shaped
  // host/path and explicit local context, rather than treating every URL as secret.
  const urls = text.match(/(?<![\w@.-])(?:https?:\/\/)?(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,24}(?::\d{2,5})?\/[^\s<>"']{1,1800}/gi) || [];
  let contextual = false;
  for (const raw of urls) {
    try {
      const value = raw.replace(/[),.;]+$/, "");
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      const host = url.hostname.toLowerCase();
      const isHost = (domain) => host === domain || host.endsWith(`.${domain}`);
      if ((isHost("zoom.us") || isHost("zoom.com")) && /^\/(?:j|s|my|w)\/[^/]+/i.test(url.pathname)) return "direct";
      if (host === "meet.google.com" && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\/|$)/i.test(url.pathname)) return "direct";
      if ((host === "teams.microsoft.com" || host === "teams.live.com") && /^\/(?:l\/meetup-join|meet)\/[^/]+/i.test(url.pathname)) return "direct";
      if (isHost("webex.com") && /\/(?:meet|join|j\.php)(?:\/|$|\?)/i.test(url.pathname)) return "direct";
      const meetingShaped = /^(?:meet|meeting|meetings|conference|video)\./i.test(host)
        || /^\/(?:meet|meeting|meetings|join|room|rooms)(?:\/|[-_])[A-Z0-9_-]+/i.test(url.pathname);
      const explicitContext = /\b(?:meeting|video\s*call|join\s*(?:link|meeting)|conference)\s*[:：]?/i.test(text);
      if (meetingShaped && (hasCredentialContext || explicitContext)) contextual = true;
    } catch { /* A malformed OCR URL is not promoted to a finding. */ }
  }
  return contextual ? "contextual" : null;
}

function hasPhone(text) {
  // A country prefix or explicit phone label avoids flagging arbitrary amounts,
  // booking references, and unformatted eight-digit account numbers.
  const international = text.match(/(?<![\w])\+\d[\d ().-]{5,24}\d/g) || [];
  if (international.some((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  })) return true;
  const labelled = text.matchAll(/(?:\b(?:phone|telephone|tel|mobile|contact\s*(?:number|no\.?))\b|電話|电话)\s*[:：]?\s*(\+?\d[\d ()-]{5,24}\d|\(\d{2,4}\)[\d ()-]{5,20}\d)/gi);
  for (const match of labelled) {
    const count = match[1].replace(/\D/g, "").length;
    if (count >= 7 && count <= 15) return true;
  }
  // Common HK four-plus-four formatting; a bare 8-digit integer is insufficient.
  return /(?<![\w\d])[235689]\d{3}[ -]\d{4}(?![\w\d])/.test(text)
    && !/\b(?:account|invoice|order|amount|total|reference|ref)\b\s*[:#]?\s*[235689]\d{3}[ -]\d{4}/i.test(text);
}

function secretValue(text) {
  const match = text.match(/(?:^|\n|\s)(?:meeting\s+)?(?:passcode|password|access\s+code|會議密碼|会议密码|密碼|密码)\s*(?:[:：=#]\s*|\s+)([A-Za-z0-9!@#$%&*_.-]{3,64})(?![A-Za-z0-9])/i);
  if (!match || /^(?:required|protected|hidden|unknown|none|enter|your|please|forgot|reset|policy|strength)$/i.test(match[1].replace(/[.!?]+$/, ""))) return null;
  return match[1];
}

function hasAddress(text) {
  return /\b\d{1,6}[A-Za-z]?\s+(?:[A-Za-z0-9.'’_-]+\s+){0,7}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Way|Boulevard|Blvd|Crescent|Cres|Place|Pl|Court|Ct|Terrace)\b/i.test(text)
    || /[\p{Script=Han}]{1,12}(?:道|路|街|里|巷|圍)[中東西南北]?\s*\d{1,5}\s*(?:號|号)/u.test(text)
    || /(?:^|\n)\s*(?:address|location|地址|地點|地点)\s*[:：]\s*(?=[^\n]{5,100})(?=[^\n]*[\p{L}])[^\n]*(?:,|\d)[^\n]*/iu.test(text);
}

function hasPostalCode(text) {
  return /\b(?:postal(?:\s+code)?|zip(?:\s+code)?|postcode)\s*[:：]\s*[A-Z0-9][A-Z0-9 -]{2,11}\b/i.test(text)
    || /\b[A-Z]\d[A-Z][ -]\d[A-Z]\d\b/i.test(text)
    || /\b[A-Z]{1,2}\d[A-Z\d]?\s+\d[A-Z]{2}\b/i.test(text);
}

function hasDateOrTime(text) {
  return /\b(?:19|20)\d{2}[-/]\d{1,2}[-/]\d{1,2}\b/.test(text)
    || /\b\d{1,2}[/-]\d{1,2}[/-](?:\d{2}|\d{4})\b/.test(text)
    || /\b\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(?:19|20)\d{2}\b/i.test(text)
    || /(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[AP]M)?(?!\d)/i.test(text)
    || /\b(?:0?[1-9]|1[0-2])\s*[AP]M\b/i.test(text);
}

function bookingReference(text) {
  const match = text.match(/\b(?:booking\s*(?:reference|ref\.?|code)(?:\s+number)?|reservation\s*(?:reference|code|number)|PNR)\s*[:：#]?\s*([A-Z0-9]{5,12})\b/i);
  return Boolean(match && !/^(?:number|reference|required|available|unknown)$/i.test(match[1]));
}

const BANK = /\b(?:HSBC|Hang\s+Seng|Bank\s+of\s+China|BOCHK|Standard\s+Chartered|Citibank|DBS|Bank\s+of\s+America|Chase|Barclays|Wells\s+Fargo)\b|(?:^|\n)\s*Bank\s*[:：]\s*\S.{2,50}/i;
const MASKED_CARD = /(?:[*•●xX]{3,}[ -]*\d{4}\b)|\b(?:card\s*(?:ending(?:\s+in)?|last\s*4)|(?:Visa|Mastercard|Amex)\s*(?:ending(?:\s+in)?)?)\s*[:：#]?\s*(?:[*•●xX-]+\s*)?\d{4}\b/i;

function hasFullAccount(text) {
  const match = text.match(/\b(?:bank\s+account|account\s*(?:number|no\.?|#)|IBAN)\s*[:：#]?\s*([A-Z]{2}\d{2}[A-Z0-9 -]{10,40}|\d[\d -]{5,40}\d)\b/i);
  if (!match) return false;
  const value = match[1].replace(/[ -]/g, "");
  return /^\d{7,34}$/.test(value) || /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(value);
}

const ORGANIZATION_ENDING = /\b(?:studios?|ltd|limited|corp|corporation|inc|incorporated|university|college|school|institute|labs?|laboratories|technologies|logistics|holdings|consulting|foundation|agency|partners|services|solutions)\.?$/i;
const NOT_NAME_WORDS = new Set((
  "project review meeting visitor employee staff team name passenger traveller traveler boarding departure arrival booking reference reservation flight class economy business first date time seat gate group terminal sample demo pass badge ticket account bank order total menu coffee tea latte cappuccino breakfast lunch dinner room road street avenue drive lane court terrace studio studios ltd limited corp corporation inc incorporated university college school institute lab labs laboratories technologies technology logistics holdings consulting foundation agency partners services solutions company department standard premium vip wifi network password passcode access code please welcome scan here event conference schedule information juice orange pasta salad sandwich soup dessert food drink drinks mon monday tue tuesday wed wednesday thu thursday fri friday sat saturday sun sunday jan feb mar apr jun jul aug sep oct nov dec"
).split(" "));

function shortAlignedContext(region, context) {
  if (!nearby(region, context) || region.bbox.w > 0.65 || region.bbox.h > 0.16) return false;
  const p = region.bbox, q = context.bbox;
  const overlap = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
  return overlap >= Math.min(p.w, q.w) * 0.5 || Math.abs(p.x + p.w / 2 - q.x - q.w / 2) <= 0.08;
}

function looksLikeOrganization(text) {
  const value = text.trim();
  return value.length >= 4 && value.length <= 90 && !/[\d:@/\n]/.test(value)
    && value.split(/\s+/).length >= 2 && value.split(/\s+/).length <= 8
    && /^[\p{L} &.'’\-]+$/u.test(value) && ORGANIZATION_ENDING.test(value);
}

function looksLikeName(text) {
  const value = text.trim();
  const tokens = value.split(/\s+/);
  if (tokens.length < 2 || tokens.length > 4 || value.length > 80) return false;
  if (/\b(?:pier|airport|terminal|station|harbour|harbor|hotel|plaza|mall)$/i.test(value)) return false;
  if (/^(?:Hong Kong|New York|Los Angeles|United Kingdom|United States)$/i.test(value)) return false;
  // Title case / uppercase tokens are only a candidate shape. A separate badge
  // or travel label is still required; this is not named-entity recognition.
  return tokens.every((token) => /^[\p{Lu}][\p{L}'’\-]{1,24}$/u.test(token)
    && !NOT_NAME_WORDS.has(token.toLowerCase()));
}

/**
 * @param {Array<{id:string,kind:'text'|'face'|'qr',text?:string,confidence?:number,bbox:{x:number,y:number,w:number,h:number}}>} regions
 * @returns {{clues:Array,connections:Array,notes:string[],counts:object,ruleVersion:string}}
 */
export function reviewRegions(regions, options = {}) {
  if (!Array.isArray(regions)) throw new TypeError("regions must be an array");
  for (const key of ["width", "height"]) {
    if (options[key] !== undefined && (!finite(options[key]) || options[key] <= 0)) {
      throw new TypeError(`${key} must be a finite positive number`);
    }
  }
  const usedIds = new Set();
  const valid = [];
  for (const [index, input] of regions.entries()) {
    if (!input || !["text", "face", "qr"].includes(input.kind)) continue;
    const bbox = cleanBox(input.bbox);
    if (!bbox || (input.confidence != null && !finite(input.confidence))) continue;
    const id = typeof input.id === "string" && input.id ? input.id : `region-${index}`;
    if (usedIds.has(id)) continue;
    const text = typeof input.text === "string" ? input.text.replace(/\r\n?/g, "\n").trim() : "";
    if (input.kind === "text" && !text) continue;
    usedIds.add(id);
    valid.push({ id, kind: input.kind, text, bbox });
  }

  const clues = [], keys = new Set();
  const add = (category, title, detail, sources, basis = "direct", priority = "medium") => {
    const unique = [...new Map(sources.map((r) => [r.id, r])).values()];
    if (!unique.length) return;
    const key = `${category}:${unique.map((r) => r.id).sort().join("|")}`;
    if (keys.has(key)) return;
    keys.add(key);
    const fallback = category === "face"
      ? "Face region detected; no identity recognition performed."
      : "QR code region detected; content not decoded.";
    const clue = {
      id: `clue-${clues.length + 1}`, category, title, detail,
      bbox: unionBox(unique), regionIds: unique.map((r) => r.id),
      evidence: unique.map((r) => r.text || fallback).join("\n"), basis, priority,
    };
    clues.push(clue);
    return clue;
  };

  const texts = valid.filter((r) => r.kind === "text");
  for (const region of valid) {
    const text = region.text;
    if (region.kind === "face") {
      add("face", "Visible face", "A detected face may make someone identifiable. No identity was inferred.", [region]);
      continue;
    }
    if (region.kind === "qr") {
      add("qr", "QR code", text
        ? "A detected QR code has decoded content. Review the link or identifier before sharing."
        : "A detected QR code may contain a link, ticket or identifier. Its contents have not been decoded.", [region]);
      continue;
    }
    if (/\b[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,190}\.[A-Z]{2,24}\b/i.test(text)) {
      add("email", "Email address", "A visible email address may expose contact details or link this image to an account.", [region]);
    }
    if (hasPhone(text)) add("phone", "Phone number", "A phone-like number is visible. Check whether it should be shared.", [region]);
    const credentialContext = texts.some((other) => secretValue(other.text) && nearby(region, other));
    const meetingBasis = meetingLinkBasis(text, credentialContext);
    if (meetingBasis) add("meeting_link", meetingBasis === "direct" ? "Meeting join link" : "Possible meeting join link",
      meetingBasis === "direct" ? "A visible meeting join link could provide access or identify a private meeting."
        : "A meeting-shaped URL appears beside a labelled code or meeting context. Check whether it is a private join link.", [region], meetingBasis, "high");
    if (/(?:^|[\s(])@[A-Z0-9_][A-Z0-9_.]{1,29}\b/i.test(text)
      || /(?:^|\n)\s*(?:username|user\s*ID|Instagram|Telegram|social\s+handle)\s*[:：]\s*@?[A-Z0-9_.-]{2,40}\b/i.test(text)) {
      add("username", "Account username", "A visible handle or username may link this image to an online account.", [region]);
    }
    if (hasAddress(text)) add("address", "Address or labelled location", "This text appears to include a street address or a labelled location. Check whose location it reveals.", [region]);
    if (hasPostalCode(text)) add("postal_code", "Postal code", "A postal code is visible. It usually identifies an area rather than a specific person.", [region], "direct", "low");
    if (/(?:^|\n)\s*(?:company|employer|organisation|organization|company\s+badge)\s*[:：]\s*\S[^\n]{1,79}/i.test(text)) {
      add("organization", "Organisation label", "An explicitly labelled organisation is visible. It may be relevant when combined with identity details.", [region], "contextual", "low");
    }
    if (/(?:^|\n)\s*(?:employee|visitor|staff)(?:\s+(?:badge|pass|id|card))?\s*$/im.test(text)
      || /(?:^|\n)\s*(?:employee|visitor|staff)(?:\s+(?:name|ID|number|no\.?))?\s*[:：#]\s*\S/im.test(text)) {
      add("badge", "Staff or visitor badge text", "A staff, employee or visitor label appears. A visitor label does not establish employment.", [region], "contextual");
    }
    if (bookingReference(text)) add("booking_reference", "Booking reference", "A labelled booking reference may expose reservation details, especially when paired with a name.", [region], "direct", "high");
    if (hasFullAccount(text)) add("account", "Financial account identifier", "A labelled account number or IBAN appears. Check whether this identifier should be visible.", [region], "direct", "high");
    if (/(?:^|\n)\s*(?:Wi-?Fi(?:\s+(?:SSID|network|name))?|SSID|network\s+name)\s*[:：]\s*\S[^\n]{0,79}/i.test(text)) {
      add("wifi_network", "Wi-Fi network name", "A labelled network name is visible. It may identify a private network or location.", [region]);
    }
  }

  // Unlabelled badge fields need both a constrained text shape and a separately
  // detected badge / travel context. Uppercase words alone are not sufficient.
  const badgeContexts = clues.filter((c) => c.category === "badge");
  const travelContexts = [
    ...clues.filter((c) => c.category === "booking_reference"),
    ...texts.filter((r) => /(?:^|\n)\s*(?:boarding\s+pass|e-?ticket|flight\s+itinerary)\s*$/im.test(r.text)),
  ];
  const annotateContext = (clue, context) => {
    if (!clue || !context) return;
    clue.contextRegionIds = context.regionIds ? [...context.regionIds] : [context.id];
    clue.contextEvidence = context.evidence || context.text;
  };
  for (const region of texts) {
    const badgeContext = badgeContexts.find((context) => shortAlignedContext(region, context));
    if (badgeContext && looksLikeOrganization(region.text)) {
      annotateContext(add("organization", "Possible organisation on badge",
        "An organisation-like label appears beside staff or visitor text. This may indicate an organisation or event affiliation; it does not establish employment.",
        [region], "contextual", "low"), badgeContext);
    }
    const identityContext = badgeContext || travelContexts.find((context) => shortAlignedContext(region, context));
    if (identityContext && looksLikeName(region.text)) {
      annotateContext(add("name", "Possible name on a badge or ticket",
        "Two to four name-shaped words appear near a badge or travel label. Review this potential name; no identity was verified.",
        [region], "contextual"), identityContext);
    }
  }

  // Contextual fields are considered only after their independently visible
  // supporting labels have been collected. Proximity is a heuristic, not proof.
  for (const region of texts) {
    if (secretValue(region.text)) {
      const wifi = sourceNear(region, clues, ["wifi_network"]);
      add(wifi.length ? "wifi_password" : "passcode", wifi.length ? "Wi-Fi password" : "Access code or password",
        wifi.length ? "A password appears near a Wi-Fi network label. Check whether these belong together."
          : "An explicitly labelled code or password is visible. Review it before sharing.", [region], "direct", "high");
    }
    const labelledName = /(?:^|\n)\s*(?:passenger(?:\s+name)?|travell?er(?:\s+name)?|(?:employee|visitor|staff)(?:\s+name)?|name)\s*[:：]\s*\S[^\n]{1,79}/i.test(region.text);
    const nameContext = sourceNear(region, clues, ["booking_reference", "badge", "organization"]);
    if (labelledName && (nameContext.length || /(?:^|\n)\s*(?:passenger|travell?er)(?:\s+name)?\s*[:：]/i.test(region.text))) {
      add("name", "Name on a document", "A labelled name appears in an identity or travel context. This is not identity verification.", [region], "contextual");
    }
    const dateContext = sourceNear(region, clues, ["address", "meeting_link", "booking_reference", "badge"]);
    if (hasDateOrTime(region.text) && (dateContext.length || /\b(?:appointment|boarding|departure|check[ -]?in|meeting\s+(?:date|time))\b/i.test(region.text))) {
      add("timestamp", "Date or time in context", "This date or time could add context to a visible location, meeting or trip. A single photo does not establish a routine.", [region], "contextual", "low");
    }
    if (MASKED_CARD.test(region.text)) {
      const banks = texts.filter((other) => BANK.test(other.text) && nearby(region, other));
      if (banks.length) add("account", "Bank and card ending", "A bank label and a masked card ending appear together. This reveals limited account details, not a complete card number.", [region, banks[0]], "contextual");
    }
  }

  return {
    clues,
    connections: buildConnections(clues),
    notes: [
      "OCR, face and QR detections can be incomplete or wrong. Review the image yourself.",
      "Linked clues use explicit text patterns and proximity rules, not an AI judgement or a probability of harm.",
      "Covering listed findings does not guarantee that an image is safe to publish.",
    ],
    counts: { regions: regions.length, validRegions: valid.length, skippedRegions: regions.length - valid.length },
    ruleVersion: RULE_VERSION,
  };
}

/**
 * Build / update possible inferences. coveredIds contains CLUE IDs, not region
 * IDs. Status describes coverage of supporting clues, not certainty or safety.
 */
export function buildConnections(clues, coveredIds = []) {
  if (!Array.isArray(clues)) throw new TypeError("clues must be an array");
  if (!Array.isArray(coveredIds) && !(coveredIds instanceof Set)) throw new TypeError("coveredIds must be an array or Set");
  const covered = new Set([...coveredIds].filter((id) => typeof id === "string"));
  const valid = [...new Map(clues.filter((c) => c && typeof c.id === "string" && typeof c.category === "string"
    && typeof c.evidence === "string" && c.evidence.trim() && Array.isArray(c.regionIds) && c.regionIds.length && cleanBox(c.bbox))
    .map((c) => [c.id, { ...c, bbox: cleanBox(c.bbox) }])).values()];
  const result = [], seen = new Set();
  const connect = (firstCategory, secondCategories, kind, title, explanation) => {
    for (const first of valid.filter((c) => c.category === firstCategory)) {
      for (const second of valid.filter((c) => secondCategories.includes(c.category))) {
        if (first.id === second.id || !nearby(first, second)) continue;
        const clueIds = [first.id, second.id];
        const key = `${kind}:${[...clueIds].sort().join("|")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const coveredClueIds = clueIds.filter((id) => covered.has(id));
        const remainingClueIds = clueIds.filter((id) => !covered.has(id));
        result.push({
          id: `connection-${kind}-${clueIds.join("-")}`, kind, title, explanation, clueIds,
          status: !coveredClueIds.length ? "visible" : remainingClueIds.length ? "partially_covered" : "covered",
          coveredClueIds, remainingClueIds, coverage: { covered: coveredClueIds.length, total: clueIds.length },
        });
      }
    }
  };
  connect("meeting_link", ["passcode"], "meeting_access", "Meeting access details together",
    "A nearby meeting link and code could be used together to attempt to join. They may belong to different meetings; verify the context.");
  connect("organization", ["email", "name"], "workplace_association", "Identity and organisation can be linked",
    "The organisation label and nearby contact or name could associate someone with that organisation. This does not prove employment.");
  connect("address", ["timestamp"], "when_and_where", "A possible time and place",
    "A nearby location and date or time could reveal when and where this photo or document relates to. One photo does not establish a repeated routine.");
  connect("booking_reference", ["name"], "booking_details", "Name and booking reference together",
    "A nearby name and reservation reference could expose booking details. Whether they allow access depends on the provider.");
  connect("wifi_network", ["wifi_password"], "wifi_access", "Network and password together",
    "A nearby network name and password could enable a connection if they belong together and the password is current.");
  return result;
}
