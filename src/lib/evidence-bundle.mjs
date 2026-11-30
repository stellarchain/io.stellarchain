/** @typedef {null | boolean | number | string | Json[] | {[key: string]: Json}} Json */
/** @typedef {{name: string, state: 'recorded' | 'partial' | 'unavailable', path?: string, representation?: 'json' | 'xdr', data?: unknown, detail?: string}} EvidenceSection */
/** @typedef {'transaction' | 'payment' | 'watch'} EvidenceKind */
/** @typedef {{network: 'mainnet' | 'testnet' | 'futurenet', history: string | null, kind: EvidenceKind, subject: string, sections: readonly EvidenceSection[]}} EvidenceInput */
/** @typedef {ReturnType<typeof evidencePayload>} EvidencePayload */
/** @typedef {{name: string, sha256: string}} EvidenceAttachment */
/** @typedef {{format: typeof LEGACY_FORMAT, payload: EvidencePayload, sha256: string, receiptId?: never, receiptSubject?: never, attachments?: never}} LegacyEvidenceBundle */
/** @typedef {{format: typeof RECEIPT_BUNDLE_FORMAT, payload: EvidencePayload, sha256: string, receiptId: string, receiptSubject: string, attachments: EvidenceAttachment[]}} ReceiptEvidenceBundle */
/** @typedef {LegacyEvidenceBundle | ReceiptEvidenceBundle} EvidenceBundle */

const LEGACY_FORMAT = "stellar-explorer-evidence/v1";
const RECEIPT_BUNDLE_FORMAT = "stellar-explorer-evidence/v2";
const RECEIPT_ID_FORMAT = "stellar-explorer-receipt/v1";
const ATTACHMENT_ID_FORMAT = "stellar-explorer-evidence-attachment/v1";
export const MAX_EVIDENCE_BUNDLE_BYTES = 2 * 1024 * 1024;
export const TRANSACTION_RECORD_EVIDENCE_SECTION = "Transaction record";
const encoder = new TextEncoder();
const digestFormat = /^[a-f0-9]{64}$/;
const pathFormat = /^\/(?!\/)[\x21-\x7E]{1,511}$/;

/** @param {unknown} kind @param {unknown} subject */
function validSubject(kind, subject) {
  if (typeof subject !== "string") return false;
  if (kind === "transaction") return digestFormat.test(subject);
  if (kind === "watch") return /^C[A-Z2-7]{55}$/.test(subject);
  return kind === "payment" && /^[1-9]\d{0,19}$/.test(subject) && BigInt(subject) <= BigInt("18446744073709551615");
}

/** @param {unknown} value */
function record(value) {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** @param {unknown} value @param {number} maximum @returns {value is string} */
function shortText(value, maximum) {
  return typeof value === "string" && value.length > 0 && value.length <= maximum && value.isWellFormed();
}

/** @param {unknown} value */
function validPath(value) {
  if (typeof value !== "string" || !pathFormat.test(value)) return false;
  try {
    const decoded = decodeURIComponent(value.split("?")[0]);
    return !value.includes("#") && !decoded.startsWith("//") && !/[\\\s\u0000-\u001f\u007f]/u.test(decoded) &&
      !decoded.split("/").some(segment => segment === "." || segment === "..");
  } catch {
    return false;
  }
}

/** @param {unknown} input @param {{items: number, size: number}} remaining @param {number} depth @returns {Json} */
function exactJson(input, remaining, depth) {
  if (--remaining.items < 0 || depth > 24) throw new Error("Evidence data exceeds its nesting limit.");
  if (input === null || typeof input === "boolean") return input;
  if (typeof input === "string") {
    remaining.size -= encoder.encode(input).byteLength;
    if (remaining.size < 0) throw new Error("Evidence file exceeds its size limit.");
    if (!input.isWellFormed()) throw new Error("Evidence contains invalid text.");
    return input;
  }
  if (typeof input === "number" && Number.isSafeInteger(input)) return input === 0 ? 0 : input;
  if (Array.isArray(input)) {
    if (input.length > remaining.items) throw new Error("Evidence data exceeds its item limit.");
    return Array.from(input, item => exactJson(item, remaining, depth + 1));
  }
  if (record(input)) {
    const entries = Object.entries(/** @type {object} */ (input)).filter(([, value]) => value !== undefined);
    return Object.fromEntries(entries.map(([key, value]) => {
      exactJson(key, remaining, depth + 1);
      return [key, exactJson(value, remaining, depth + 1)];
    }));
  }
  throw new Error("Evidence must use exact JSON. Write decimals and large integers as strings.");
}

/** @param {Json} value @returns {string} */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** JSON parsing discards duplicate keys and rounds numbers before the digest can see them. @param {string} text */
function requireExactJsonTokens(text) {
  /** @type {(Set<string> | null)[]} */
  const containers = [];
  for (let index = 0; index < text.length; index++) {
    const token = text[index];
    if (token === "{" || token === "[") {
      if (containers.length >= 32) throw new Error("Evidence data exceeds its nesting limit.");
      containers.push(token === "{" ? new Set() : null);
    } else if (token === "}" || token === "]") {
      containers.pop();
    } else if (token === '"') {
      const start = index++;
      while (text[index] !== '"') index += text[index] === "\\" ? 2 : 1;
      const object = containers.at(-1);
      let following = index + 1;
      while (following < text.length && /\s/.test(text[following])) following++;
      if (object && text[following] === ":") {
        const key = JSON.parse(text.slice(start, index + 1));
        if (object.has(key)) throw new Error("Evidence contains a duplicate JSON key.");
        object.add(key);
      }
    } else if (token === "-" || /[0-9]/.test(token)) {
      const start = index;
      while (index + 1 < text.length && /[0-9eE.+-]/.test(text[index + 1])) index++;
      if (!/^(?:0|-?[1-9][0-9]*)$/.test(text.slice(start, index + 1))) {
        throw new Error("Evidence must use exact JSON integers. Write decimals as strings.");
      }
    }
  }
}

/** @param {EvidenceInput} input */
function evidencePayload(input) {
  if (!record(input) || Object.keys(input).some(key => !["network", "history", "kind", "subject", "sections"].includes(key)) ||
      !["mainnet", "testnet", "futurenet"].includes(input.network) ||
      !validSubject(input.kind, input.subject) ||
      !Array.isArray(input.sections) || input.sections.length < 1 || input.sections.length > 24) {
    throw new Error("Unsupported evidence format or subject.");
  }
  const witness = typeof input.history === "string" ? /^([1-9]\d{0,9})\.[a-f0-9]{64}$/.exec(input.history) : null;
  if (input.network === "mainnet" ? input.history !== null : !witness || Number(witness[1]) > 4294967295) {
    throw new Error("Evidence requires the correct network history identity.");
  }
  const remaining = { items: 65_536, size: MAX_EVIDENCE_BUNDLE_BYTES };
  const names = new Set();
  const inputSections = /** @type {readonly EvidenceSection[]} */ (input.sections);
  const sections = inputSections.map(section => {
    if (!record(section) || Object.keys(section).some(key => !["name", "state", "path", "representation", "data", "detail"].includes(key)) ||
        !shortText(section.name, 80) || names.has(section.name) || !["recorded", "partial", "unavailable"].includes(section.state) ||
        (section.detail !== undefined && !shortText(section.detail, 500))) {
      throw new Error("Unsupported evidence section format.");
    }
    names.add(section.name);
    if (section.path !== undefined && !validPath(section.path)) throw new Error("Invalid evidence source path.");
    if (section.state === "unavailable" && (section.data !== undefined || section.representation !== undefined)) {
      throw new Error("Unavailable evidence cannot include a value.");
    }
    if (section.state !== "unavailable" && (!section.path || !section.representation || section.data === undefined)) {
      throw new Error("Recorded or partial evidence requires a source path and a value.");
    }
    if (section.representation !== undefined && !["json", "xdr"].includes(section.representation)) {
      throw new Error("Unsupported evidence representation.");
    }
    if (section.representation === "xdr" && (typeof section.data !== "string" ||
        section.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(section.data))) {
      throw new Error("Evidence XDR must be preserved as base64.");
    }
    return /** @type {Omit<EvidenceSection, 'data'> & {data?: Json}} */ (exactJson(section, remaining, 0));
  });
  return { network: input.network, history: input.history, kind: input.kind, subject: input.subject, sections };
}

/** @param {Uint8Array<ArrayBuffer>} bytes */
async function sha256(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** @template {Json} T @param {T} fields */
async function sealBundle(fields) {
  const bytes = encoder.encode(canonicalJson(fields));
  if (bytes.byteLength > MAX_EVIDENCE_BUNDLE_BYTES - 100) throw new Error("Evidence file exceeds its size limit.");
  return { ...fields, sha256: await sha256(bytes) };
}

/** @param {ReturnType<typeof evidencePayload>} payload */
function coreReceiptSubject(payload) {
  if (payload.kind !== "transaction") return payload.subject;
  const recordSection = payload.sections.find(({ name, state, representation }) =>
    name === TRANSACTION_RECORD_EVIDENCE_SECTION && state === "recorded" && representation === "json");
  const data = recordSection?.data;
  if (!record(data) || Array.isArray(data) || !Object.hasOwn(data, "requestedHash")) return payload.subject;
  // The admitted record identifies the outer transaction for fee-bump alias lookups.
  const hash = data.hash;
  if (data.requestedHash !== payload.subject || typeof hash !== "string" || !digestFormat.test(hash)) {
    throw new Error("The core receipt subject does not match the evidence record.");
  }
  return hash;
}

/** @param {EvidenceInput} input @returns {Promise<EvidenceBundle>} */
export async function createEvidenceBundle(input) {
  const payload = evidencePayload(input);
  const { network, history, kind } = payload;
  if (kind === "watch") return sealBundle({ format: LEGACY_FORMAT, payload });

  const receiptSubject = coreReceiptSubject(payload);
  const identity = { format: RECEIPT_ID_FORMAT, network, history, kind, subject: receiptSubject };
  const receiptId = await sha256(encoder.encode(canonicalJson(identity)));
  const attachments = await Promise.all(payload.sections.filter(section => section.state !== "unavailable").map(async section => ({
    name: section.name,
    sha256: await sha256(encoder.encode(canonicalJson({ format: ATTACHMENT_ID_FORMAT, receiptId, section }))),
  })));
  return sealBundle({ format: RECEIPT_BUNDLE_FORMAT, payload, receiptId, receiptSubject, attachments });
}

/** @param {string} text @returns {Promise<EvidenceBundle>} */
export async function verifyEvidenceBundle(text) {
  if (typeof text !== "string" || text.length > MAX_EVIDENCE_BUNDLE_BYTES || encoder.encode(text).byteLength > MAX_EVIDENCE_BUNDLE_BYTES) {
    throw new Error("Evidence file exceeds its size limit.");
  }
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("Evidence file is not valid JSON.");
  }
  requireExactJsonTokens(text);
  if (!record(file) || typeof file.sha256 !== "string" || !digestFormat.test(file.sha256)) {
    throw new Error("Unsupported evidence file format.");
  }
  /** @type {EvidenceBundle} */
  let expected;
  if (file.format === LEGACY_FORMAT && Object.keys(file).length === 3) {
    expected = await sealBundle({ format: LEGACY_FORMAT, payload: evidencePayload(file.payload) });
  } else if (file.format === RECEIPT_BUNDLE_FORMAT && Object.keys(file).length === 6 &&
      typeof file.receiptSubject === "string" && typeof file.receiptId === "string" && digestFormat.test(file.receiptId) &&
      Array.isArray(file.attachments) && file.attachments.length <= 24 &&
      file.attachments.every(attachment => record(attachment) && Object.keys(attachment).length === 2 &&
        shortText(attachment.name, 80) && typeof attachment.sha256 === "string" && digestFormat.test(attachment.sha256))) {
    expected = await createEvidenceBundle(file.payload);
    if (expected.receiptSubject !== file.receiptSubject) throw new Error("The core receipt subject does not match the evidence record.");
    if (expected.receiptId !== file.receiptId) throw new Error("The core receipt identity digest does not match.");
    if (!expected.attachments || canonicalJson(file.attachments) !== canonicalJson(expected.attachments)) {
      throw new Error("An evidence attachment digest does not match its section.");
    }
  } else {
    throw new Error("Unsupported evidence file format.");
  }
  if (expected.sha256 !== file.sha256) throw new Error("The evidence file digest does not match its contents.");
  return expected;
}

/** @param {EvidenceBundle} bundle */
export function summarizeEvidenceBundle(bundle) {
  const { format, sha256, receiptId, receiptSubject, attachments } = bundle;
  const { network, history, kind, subject, sections } = bundle.payload;
  return { format, network, history, kind, subject, sha256,
    ...(receiptId && { receiptId, receiptSubject, attachments }),
    sections: sections.map(({ name, state, path }) => ({ name, state, ...(path && { path }) })) };
}
