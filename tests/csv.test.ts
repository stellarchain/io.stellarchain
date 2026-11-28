import assert from "node:assert/strict";
import { test } from "node:test";
import { CSV_BOM, csvCell, csvComment, csvFileName, csvText, csvTimestamp, exportNotes, toCsv, type CsvColumn } from "../src/lib/csv";

/** A minimal RFC 4180 reader, to prove the output round-trips. */
function parse(csv: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [], field = "", quoted = false;
  for (let index = 0; index < csv.length; index++) {
    const char = csv[index];
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { record.push(field); field = ""; }
    else if (char === "\r" && csv[index + 1] === "\n") { record.push(field); records.push(record); record = []; field = ""; index++; }
    else field += char;
  }
  assert.equal(field, "", "the file ends with a line break");
  assert.deepEqual(record, []);
  return records;
}

test("plain text is written as it is", () => {
  assert.equal(csvText("GABC"), "GABC");
  assert.equal(csvText(""), "");
  assert.equal(csvText("two words"), "two words");
  // Leading and trailing spaces are part of the field.
  assert.equal(csvText(" padded "), " padded ");
});

test("commas, quotes and line breaks are quoted with doubled quotes (RFC 4180)", () => {
  assert.equal(csvText("a,b"), '"a,b"');
  assert.equal(csvText('say "hi"'), '"say ""hi"""');
  assert.equal(csvText("line one\nline two"), '"line one\nline two"');
  assert.equal(csvText("carriage\r\nreturn"), '"carriage\r\nreturn"');
  assert.equal(csvText('"'), '""""');
});

test("text that a spreadsheet would run as a formula is neutralised with an apostrophe", () => {
  for (const attack of ["=HYPERLINK(\"http://x\",\"y\")", "+1+1", "-2+3", "@SUM(A1)", "=cmd|' /C calc'!A0", "\t=1+1", "\r=1+1", "  =1+1", "\n@x", "\tplain", "\rplain"]) {
    const cell = csvText(attack);
    const text = parse(cell + "\r\n")[0][0];
    assert.equal(text, "'" + attack, `neutralised: ${JSON.stringify(attack)}`);
    assert.ok(!/^[\t\r\n ]*[=+\-@]/.test(text) && !/^[\t\r]/.test(text));
  }
});

test("harmless text is never altered: triggers only count at the start", () => {
  for (const safe of ["a=b", "1+1", "user@example", "x - y", "#=1", "'=already", "0", "GALAXY-VOID"]) assert.equal(csvText(safe), safe);
});

test("a number column keeps exact decimal strings, character for character", () => {
  for (const exact of ["0", "0.0000001", "922337203685.4775807", "-12.5000000", "100", "000123.4500", "-0"]) assert.equal(csvCell(exact, "number"), exact);
  // Nothing is parsed: precision beyond a double survives.
  assert.equal(csvCell("9223372036854775807", "number"), "9223372036854775807");
});

test("a negative amount stays numeric, but only in a number column", () => {
  assert.equal(csvCell("-12.5", "number"), "-12.5");
  // The same characters as text (a memo) are untrusted and neutralised.
  assert.equal(csvCell("-12.5", "text"), "'-12.5");
  assert.equal(csvCell("-12.5"), "'-12.5");
});

test("a number column does not trust what is not an exact decimal", () => {
  assert.equal(csvCell("=1+1", "number"), "'=1+1");
  assert.equal(csvCell("-1+1", "number"), "'-1+1");
  assert.equal(csvCell("+5", "number"), "'+5");
  assert.equal(csvCell("-", "number"), "'-");
  assert.equal(csvCell("1,5", "number"), '"1,5"');
  assert.equal(csvCell("—", "number"), "—");
  assert.equal(csvCell("1e5", "number"), "1e5");
  assert.equal(csvCell("", "number"), "");
});

test("empty, boolean and numeric values", () => {
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
  assert.equal(csvCell(true), "true");
  assert.equal(csvCell(false), "false");
  assert.equal(csvCell(65704188), "65704188");
  assert.equal(csvCell(-3), "-3");
  assert.equal(csvCell(0), "0");
  assert.equal(csvCell(Number.NaN), "");
  assert.equal(csvCell(Number.POSITIVE_INFINITY), "");
});

interface Row { id: string; memo: string | null; amount: string; ok: boolean }
const columns: CsvColumn<Row>[] = [
  { header: "id", value: (row) => row.id },
  { header: "memo", value: (row) => row.memo },
  { header: "amount", type: "number", value: (row) => row.amount },
  { header: "successful", value: (row) => row.ok },
];

test("a file is BOM, notes, header and one CRLF record per row, and round-trips", () => {
  const rows: Row[] = [
    { id: "282040464991182849", memo: 'He said "=SUM(1)", twice\nthen left', amount: "-0.0000001", ok: true },
    { id: "281961579325546497", memo: null, amount: "1250.5000000", ok: false },
    { id: "281961197073772545", memo: "=1+1", amount: "0", ok: true },
  ];
  const csv = toCsv({ columns, rows, notes: ["First, note", "Second"] });
  assert.ok(csv.startsWith(CSV_BOM));
  assert.ok(csv.endsWith("\r\n"));
  assert.equal(csv.split(CSV_BOM).length, 2, "one mark, at the start");
  const records = parse(csv.slice(1));
  assert.deepEqual(csv.slice(1).split("\r\n").slice(0, 2), ["# First, note", "# Second"], "notes are plain lines that start with #");
  assert.deepEqual(records, [
    ["# First", " note"],
    ["# Second"],
    ["id", "memo", "amount", "successful"],
    ["282040464991182849", 'He said "=SUM(1)", twice\nthen left', "-0.0000001", "true"],
    ["281961579325546497", "", "1250.5000000", "false"],
    ["281961197073772545", "'=1+1", "0", "true"],
  ]);
});

test("an empty list is still a valid file: notes and a header", () => {
  const records = parse(toCsv({ columns, rows: [] }).slice(1));
  assert.deepEqual(records, [["id", "memo", "amount", "successful"]]);
});

test("a note stays on one line and can never begin a formula", () => {
  assert.equal(csvComment("Filters: none"), "# Filters: none");
  // Never quoted: a quoted line would not start with "#" for a comment-skipping reader.
  assert.equal(csvComment('search "a,b"'), "# search 'a,b'");
  // A crafted link's filter text cannot break out of its line or start a cell.
  assert.equal(csvComment("x\r\n=cmd|'/C calc'!A0"), "# x =cmd|'/C calc'!A0");
  assert.equal(csvComment("  =1+1  "), "# =1+1");
  for (const text of ['a "b"', "c,d", "e\nf", "=g", "\t@h"]) assert.match(csvComment(text), /^# [^"\r\n]*$/);
});

test("timestamps are whole UTC seconds and file names are portable", () => {
  const at = new Date("2026-11-27T21:30:05.678Z");
  assert.equal(csvTimestamp(at), "2026-11-27T21:30:05Z");
  assert.equal(csvFileName(["stellar-mainnet", "account GABC…WXYZ", "payments"], at), "stellar-mainnet_account-GABC-WXYZ_payments_20261127-213005Z.csv");
  assert.equal(csvFileName(["../../etc/passwd", "a/b\\c"], at), "etc-passwd_a-b-c_20261127-213005Z.csv");
  assert.equal(csvFileName([], at), "export_20261127-213005Z.csv");
  assert.equal(csvFileName(["", "..."], at), "export_20261127-213005Z.csv");
  assert.ok(csvFileName(["x".repeat(400)], at).length <= 96 + 22);
  assert.match(csvFileName(["USDC:GA5Z"], at), /^[A-Za-z0-9._-]+$/);
});

test("the notes state scope, filters, row count, time and source", () => {
  const at = new Date("2026-11-27T21:30:05Z");
  const notes = exportNotes({ title: "Transactions", entity: "Account GABC", filters: ["result: failed", 'search: "abc"'], source: "/accounts/GABC/transactions", order: "newest first", more: false }, 50, at);
  assert.deepEqual(notes.slice(0, 9), [
    "StellarChain export",
    "Network: Stellar Mainnet",
    "Content: Transactions",
    "Entity: Account GABC",
    'Filters: result: failed; search: "abc"',
    "Order: newest first",
    "Rows: 50 rows. The list ends here.",
    "Generated at: 2026-11-27T21:30:05Z (UTC)",
    "Source: Orion, https://pubnet.stellarchain.io/accounts/GABC/transactions",
  ]);
  assert.ok(notes.some((note) => note.includes("apostrophe")));
});

test("the notes say when the list is longer than the file", () => {
  const at = new Date("2026-11-27T21:30:05Z");
  const base = { title: "Operations", source: "/operations" };
  assert.match(exportNotes({ ...base, more: true }, 1, at).join("\n"), /Rows: 1 row\. INCOMPLETE: the list continues beyond these rows/);
  assert.match(exportNotes({ ...base, more: "unknown" }, 2, at).join("\n"), /Rows: 2 rows\. Whether the list continues beyond these rows is not known\./);
  assert.match(exportNotes({ ...base, more: true, truncated: "stopped at the 5,000-row cap." }, 5000, at).join("\n"), /Rows: 5000 rows\. INCOMPLETE: stopped at the 5,000-row cap\./);
  assert.match(exportNotes({ ...base, more: false }, 0, at).join("\n"), /Filters: none/);
  assert.ok(!exportNotes({ ...base, more: false }, 0, at).some((note) => note.startsWith("Entity:")));
});
