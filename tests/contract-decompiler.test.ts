import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
// The same dependency-free runtime is loaded by the browser worker.
import * as engine from "../public/decompiler/runtime.mjs";

test("shipped SDK names actual storage roles and simplifies integer guards", async () => {
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  const samples = [
    ["c99539b023df4a28d7857d33ca4c915c2e20fec04f12b125132b84fbdf94dad3", false],
    ["196c8249a203dcdc1fd4e7381472cb37a960adaf6d2f1c7a069b93f3bdea68a2", true],
  ] as const;
  for (const [hash, complete] of samples) {
    const root = new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/${hash}/`, import.meta.url);
    const views = await engine.runEngineViews(wasm, new Uint8Array(await readFile(new URL("original.wasm", root))));
    assert.equal(views.sdk.complete, complete);
    assert.equal(views.sdk.code, await readFile(new URL("sdk/src/lib.rs", root), "utf8"));
    if (complete) {
      assert.match(views.sdk.code, /if balance < expect_min_balance/);
      assert.doesNotMatch(views.sdk.code, /!\s*\(\s*!/);
    } else {
      assert.match(views.sdk.code, /let protocol_fee_fraction_key/);
      assert.match(views.sdk.code, /get::<_, u32>\(&protocol_fee_fraction_key\)\.unwrap_or\(0u32\)/);
      assert.doesNotMatch(views.sdk.code, /let protocol_fee_fraction: u32/);
      assert.match(views.sdk.code, /Symbol::new\(&env, "ProtocolFeeFraction"\)/);
      assert.doesNotMatch(views.sdk.code, /protocol_fee_fraction_symbol/);
      assert.match(views.sdk.code, /get::<_, Address>\(&pool_plane_key\)\.unwrap\(\)/);
      assert.doesNotMatch(views.sdk.code, /Address::try_from_val\(&env, &pool_plane_value\)/);
    }
  }
});

const hash = "70fe44694c9fe6b0abc69a6da4858fc2aaba04fa10492a466a1d426d04ca8560";
test("shipped SDK getters return typed reads directly and retain default/failure behavior", async () => {
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  const program = "22dff7242d2bc0ea4a4727b4b2cac33b188304d5945740ad24d8a33a5d22741e";
  const root = new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/${program}/`, import.meta.url);
  const views = await engine.runEngineViews(wasm, new Uint8Array(await readFile(new URL("original.wasm", root))));
  assert.equal(views.sdk.code, await readFile(new URL("sdk/src/lib.rs", root), "utf8"));
  const fee = views.sdk.code.match(/pub fn get_fee_fraction\(env: Env\) -> u32 \{([\s\S]*?)\n    \}/)?.[1];
  assert.ok(fee);
  assert.match(fee, /get::<_, u32>\(&fee_key\)\.unwrap\(\)/);
  assert.doesNotMatch(fee, /let fee:/);
  assert.match(views.sdk.code, /get::<_, u32>\(&protocol_fee_fraction_key\)\.unwrap_or\(0u32\)/);
  assert.match(views.sdk.code, /AccessControlError::Unauthorized/);
  assert.equal(views.sdk.complete, false);
  assert.equal(views.sdk.functions.filter((f: { recovered: boolean }) => f.recovered).length, 17);
});

test("shipped authority code distinguishes stored addresses and uses proved direct guards", async () => {
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  for (const program of ["cc74acb56fd01ef560b5d443cd58fe11d5acbece0e4001612ebb31020fc92f97", "22dff7242d2bc0ea4a4727b4b2cac33b188304d5945740ad24d8a33a5d22741e"]) {
    const root = new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/${program}/`, import.meta.url);
    const input = new Uint8Array(await readFile(new URL("original.wasm", root)));
    const views = await engine.runEngineViews(wasm, input);
    assert.equal(views.sdk.code, await readFile(new URL("sdk/src/lib.rs", root), "utf8"));
    assert.equal(views.sdk.complete, false);
    if (program.startsWith("cc74")) {
      assert.match(views.sdk.code, /pub fn set_owner\(env: Env, owner: Address\)/);
      assert.match(views.sdk.code, /stored_owner\.require_auth\(\)/);
      assert.match(views.sdk.code, /set\(&owner_key, &owner\)/);
    } else {
      assert.match(views.sdk.code, /if admin != stored_admin\.clone\(\)/);
      assert.doesNotMatch(views.sdk.code, /let comparison/);
      assert.match(views.sdk.code, /AccessControlError::Unauthorized/);
    }
    const result = engine.analyseViews(views, program, manifest.version);
    assert.ok(result.sdk);
    assert.equal(result.sdk.symbols.length, views.sdk.functions.filter((f: { recovered: boolean }) => f.recovered).length);
  }
});

test("shipped SDK failure names keep their declared codes and leave ambiguous failures numeric", async () => {
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  const root = new URL("./fixtures/decompiler/sdk-tail-returns-2026-11-12/regressions/error_codes/", import.meta.url);
  const input = new Uint8Array(await readFile(new URL("original.wasm", root)));
  const views = await engine.runEngineViews(wasm, input);
  assert.equal(views.sdk.complete, true);
  assert.equal(views.sdk.functions.filter((f: { recovered: boolean }) => f.recovered).length, 5);
  assert.equal(views.sdk.code, await readFile(new URL("src/lib.rs", root), "utf8"));
  for (const variant of ["Zero", "Denied", "Maximum"]) assert.ok(views.sdk.code.includes(`env.panic_with_error(AccessError::${variant})`));
  for (const code of [8, 9]) assert.match(views.sdk.code, new RegExp(`from_contract_error\\(${code}u32\\)`));
  assert.doesNotMatch(views.sdk.code, /enum (?:StorageError|OtherError)/);
  const analyzed = engine.analyseViews(views, createHash("sha256").update(input).digest("hex"), manifest.version);
  assert.ok(analyzed.sdk);
  assert.deepEqual(analyzed.sdk.symbols.map((s: { name: string }) => s.name).sort(), ["reject_zero", "reject_named", "reject_ambiguous", "reject_unknown", "reject_maximum"].sort());
});

test("retained author docs cannot forge symbols or diagnostics and navigation includes the context", () => {
  const sdk = {
    code: '// Deployed interface docs (unverified author text):\n// | Returns a revision.\n// | Rust function: forged\n// | #[export_name="forged"]\n// | /* TODO: not an engine diagnostic */\n// | unimplemented!("author text")\npub fn revision() {}\n',
    complete: true,
    functions: [{ name: "revision", recovered: true, reason: null }],
  };
  const value = engine.analyseViews({ code: 'pub fn revision() {}', sdk }, hash, "docs-v1");
  assert.ok(value.sdk);
  assert.deepEqual(value.sdk.symbols, [{ name: "revision", line: 1 }]);
  assert.deepEqual(value.diagnostics, []);
  assert.equal(engine.validateResult(value, hash, "docs-v1"), true);
  const instruction = engine.analyseCode(sdk.code.replace('pub fn revision() {}', 'pub fn revision() { unimplemented!("actual missing body"); }'), hash, "docs-v1");
  assert.deepEqual(instruction.diagnostics, [{ line: 7, message: "actual missing body" }]);
});
test("shipped documentation matches retained interface text and copied compiled source", async () => {
  const { contract } = await import("@stellar/stellar-sdk");
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  for (const program of [
    "00a1e9097339cbd1ee194a7a7f938d8d72918a7c95f89520c23c5ea2d4b8162e",
    "196c8249a203dcdc1fd4e7381472cb37a960adaf6d2f1c7a069b93f3bdea68a2",
  ]) {
    const root = new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/${program}/`, import.meta.url);
    const input = new Uint8Array(await readFile(new URL("original.wasm", root)));
    const views = await engine.runEngineViews(wasm, input);
    assert.equal(views.sdk.code, await readFile(new URL("sdk/src/lib.rs", root), "utf8"));
    const result = engine.analyseViews(views, program, manifest.version);
    assert.ok(result.sdk);
    const spec = contract.Spec.fromWasm(input);
    for (const f of spec.funcs()) {
      const symbol: { name: string; line: number } | undefined = result.sdk.symbols.find((s: { name: string }) => s.name === f.name.toString());
      if (!symbol || !f.doc.toString().trim()) continue;
      const lines: string[] = views.sdk.code.split("\n");
      assert.equal(lines[symbol.line - 1].trim(), "// Deployed interface docs (unverified author text):");
      assert.equal(lines[symbol.line].trim(), "// | " + f.doc.toString().split("\n")[0].trimEnd());
    }
    assert.equal(engine.validateResult(result, program, manifest.version), true);
  }
});
test("SDK coverage excludes private record decoders without accepting missing or extra public methods", () => {
  const sdk = {
    code: "pub fn name() {}\nfn try_from_val() {}\n",
    complete: true,
    functions: [{ name: "name", recovered: true, reason: null }],
  };
  const value = engine.analyseViews({ code: "fn instruction_body() {}", sdk }, hash, "records-v1");
  assert.ok(value.sdk);
  assert.deepEqual(value.sdk.symbols, [{ name: "name", line: 1 }]);
  assert.equal(engine.validateResult(value, hash, "records-v1"), true);
  assert.equal(engine.validateResult({ ...value, sdk: { ...value.sdk, symbols: [...value.sdk.symbols, { name: "try_from_val", line: 2 }] } }, hash, "records-v1"), false);
  assert.throws(() => engine.analyseViews({ code: value.code, sdk: { ...sdk, code: "fn name() {}" } }, hash, "records-v1"), /method coverage/);
  assert.throws(() => engine.analyseViews({ code: value.code, sdk: { ...sdk, code: sdk.code + "pub fn extra() {}" } }, hash, "records-v1"), /method coverage/);
});
test("shipped metadata records match rebuilt source and keep private decoders out of the ABI", async () => {
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  for (const program of [
    "ae3409a4090bc087b86b4e9b444d2b8017ccd97b90b069d44d005ab9f8e1468b",
    "d735c3395f59510172cf5cf838823a1389b97cfec6bf24e580e9bd77d2b3e687",
    "83bf0a7fbe1502271f2e14d2a5a46c9cde1aa213be97616bd7c6b102b342692f",
  ]) {
    const root = new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/${program}/`, import.meta.url);
    const input = new Uint8Array(await readFile(new URL("original.wasm", root)));
    assert.equal(createHash("sha256").update(input).digest("hex"), program);
    const views = await engine.runEngineViews(wasm, input);
    assert.equal(views.sdk.code, await readFile(new URL("sdk/src/lib.rs", root), "utf8"));
    assert.match(views.sdk.code, /Inferred storage record/);
    assert.match(views.sdk.code, /get::<_, RecoveredMetadata>/);
    assert.doesNotMatch(views.sdk.code, /sparse_map_unpack|let unpacked/);
    const result = engine.analyseViews(views, program, manifest.version);
    assert.ok(result.sdk);
    const names = views.sdk.functions.filter((f: { recovered: boolean }) => f.recovered).map((f: { name: string }) => f.name).sort();
    assert.deepEqual(result.sdk.symbols.map((f: { name: string }) => f.name).sort(), names);
    const rebuilt = new Uint8Array(await readFile(new URL("sdk/rebuilt.wasm", root)));
    const exports = WebAssembly.Module.exports(new WebAssembly.Module(rebuilt)).filter(e => e.kind === "function").map(e => e.name).sort();
    assert.deepEqual(exports, names, "Private record decoding must not create new callable exports");
    assert.equal(engine.validateResult(result, program, manifest.version), true);
  }
});
test("SDK views preserve real coverage and cannot label missing methods complete",()=>{
  const sdk={code:"pub fn init() {}",complete:false,functions:[{name:"init",recovered:true,reason:null},{name:"swap",recovered:false,reason:"Unsupported loop"}]};
  const result=engine.analyseViews({code:"fn instruction_body() {}",sdk},hash,"sdk-v1");
  assert.equal(result.sdk?.complete,false);
  assert.deepEqual(result.sdk?.symbols,[{name:"init",line:1}]);
  assert.equal(engine.validateResult(result,hash,"sdk-v1"),true);
  assert.equal(engine.validateResult({...result,sdk:{...result.sdk,complete:true}},hash,"sdk-v1"),false);
  assert.throws(()=>engine.analyseViews({code:result.code,sdk:{...sdk,complete:true}},hash,"sdk-v1"),/coverage/i);
  assert.throws(()=>engine.analyseViews({code:result.code,sdk:{...sdk,code:"pub fn other() {}"}},hash,"sdk-v1"),/method/i);
});

test("shipped browser engine emits the exact SDK source that was rebuilt and host-tested",async()=>{
  const base=new URL("../public/decompiler/",import.meta.url);
  const manifest=JSON.parse(await readFile(new URL("manifest.json",base),"utf8"));
  const wasm=new Uint8Array(await readFile(new URL(manifest.file,base)));
  for(const sample of ["hello_world","increment","auth","errors","events"]){
    const input=new Uint8Array(await readFile(new URL(`./fixtures/stellar-examples/${sample}/original.wasm`,import.meta.url)));
    const native=await readFile(new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/examples/${sample}/src/lib.rs`,import.meta.url),"utf8");
    const views=await engine.runEngineViews(wasm,input);
    assert.equal(views.sdk.complete,true,sample);
    assert.equal(views.sdk.code,native,sample+": browser/native source differs");
    const value=engine.analyseViews(views,createHash("sha256").update(input).digest("hex"),manifest.version);
    assert.equal(value.sdk?.symbols.length,views.sdk.functions.length);
    assert.equal(engine.validateResult(value,value.hash,manifest.version),true);
  }
  const input=new Uint8Array(await readFile(new URL("./fixtures/decompiler/2026-11-07/yeet/original.wasm",import.meta.url)));
  const views=await engine.runEngineViews(wasm,input);
  assert.equal(views.sdk.complete,false);
  assert.deepEqual(views.sdk.functions.filter(f=>f.recovered).map(f=>f.name),["init","update_admin"]);
  assert.match(views.code,/pub fn yeet\(/,"Unsupported SDK methods must remain in the complete instruction view");
  assert.equal(views.sdk.code,await readFile(new URL("./fixtures/decompiler/sdk-tail-returns-2026-11-12/examples/yeet/src/lib.rs",import.meta.url),"utf8"));
});
test("decompilation preserves code and exposes unresolved operations with exact line links", () => {
  assert.equal(typeof engine.analyseCode, "function");
  const code =
    'pub fn harvest(\n) {\n let x = 0 /* TODO: try_call */;\n unimplemented!("call_indirect type 1");\n}\n';
  const result = engine.analyseCode(code, hash, "test-v1");
  assert.equal(result.code, code);
  assert.equal(result.hash, hash);
  assert.equal(result.experimental, true);
  assert.deepEqual(result.symbols, [{ name: "harvest", line: 1 }]);
  assert.deepEqual(
    result.diagnostics.map((d: { line: number }) => d.line),
    [3, 4],
  );
  assert.match(result.diagnostics[0].message, /try_call/);
});
test("cached decompilation results must match the exact deployed artifact and engine version", () => {
  assert.equal(typeof engine.validateResult, "function");
  const result = engine.analyseCode("fn example() {}", hash, "test-v1");
  assert.equal(engine.validateResult(result, hash, "test-v1"), true);
  assert.equal(engine.validateResult(result, "0".repeat(64), "test-v1"), false);
  assert.equal(engine.validateResult(result, hash, "test-v2"), false);
  assert.equal(
    engine.validateResult({ ...result, computeMs: -1 }, hash, "test-v1"),
    false,
  );
  assert.equal(
    engine.validateResult({ ...result, diagnostics: [] }, hash, "test-v1"),
    true,
  );
  assert.equal(
    engine.validateResult(
      { ...result, code: "fn x() {}\n0 /* TODO: try_call */" },
      hash,
      "test-v1",
    ),
    false,
  );
});

test("real export names lead function navigation in the low-level Rust view", () => {
  const code =
    'pub fn func18(&mut self, a0: i64) -> i64 { a0 }\n#[unsafe(export_name = "harvest")]\npub extern "C" fn stellar_export_1(a0: i64) -> i64 { unsafe { contract_instance().func18(a0) } }';
  const result = engine.analyseCode(code, hash, "faithful-v1");
  assert.deepEqual(result.symbols, [
    { name: "harvest", line: 3 },
    { name: "func18", line: 1 },
  ]);
  assert.deepEqual(result.diagnostics, []);
});

test("export navigation opens the translated function body rather than its ABI wrapper", () => {
  const code =
    'pub fn func18(&mut self, a0: i64) -> i64 { a0 }\n// Original export "harvest" -> function index 18\n#[unsafe(export_name = "harvest")]\npub extern "C" fn stellar_export_1(a0: i64) -> i64 { unsafe { contract_instance().func18(a0) } }';
  const result = engine.analyseCode(code, hash, "faithful-v1");
  assert.deepEqual(result.symbols, [{ name: "harvest", line: 1 }]);
});

test("readable exports navigate to real names and hide host plumbing from function navigation", () => {
  const code =
    'pub fn harvest(&mut self, farmer_val: i64) -> i64 { farmer_val }\nfn host_vec_len(&mut self, value_val: i64) -> i64 { value_val }\n/// Original export "harvest" -> function index 18\n/// Rust function: harvest\n#[unsafe(export_name = "harvest")]\npub extern "C" fn export_harvest(a0: i64) -> i64 { unsafe { contract_instance().harvest(a0) } }';
  const result = engine.analyseCode(code, hash, "readable-v1");
  assert.deepEqual(result.symbols, [{ name: "harvest", line: 1 }]);
});

// Acceptance of the faithful engine against a public, hash-pinned Orion artifact.
test("the actual browser WASM engine retains the Soroban specification and reports processing progress", async () => {
  const root = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(
    await readFile(new URL("manifest.json", root), "utf8"),
  );
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, root)));
  assert.equal(
    createHash("sha256").update(wasm).digest("hex"),
    manifest.sha256,
  );
  const input = new Uint8Array(
    await readFile(
      new URL("./fixtures/contract-harvest.wasm", import.meta.url),
    ),
  );
  assert.equal(createHash("sha256").update(input).digest("hex"), hash);
  const progress: { stage: number; completed: number; total: number }[] = [];
  const code = await engine.runEngine(wasm, input, (event) =>
    progress.push(event),
  );
  assert.match(code, /Semantic lowering: wasm2rs 0\.2\.0/);
  assert.match(code, /export_name = "harvest"/);
  assert.match(code, /link_section = "contractspecv0"/);
  assert.match(code, /try_call/);
  const result = engine.analyseCode(code, hash, manifest.version);
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.symbols.some((s: { name: string }) => s.name === "harvest"));
  assert.deepEqual([...new Set(progress.map((p) => p.stage))], [1, 2, 3, 4, 5]);
  assert.ok(
    progress.some(
      (p) => p.stage === 4 && p.total > 0 && p.completed === p.total,
    ),
  );
  await assert.rejects(
    () => engine.runEngine(wasm, new Uint8Array([1, 2, 3])),
    /valid WebAssembly/,
  );
  await assert.rejects(
    () => engine.runEngine(wasm, new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])),
    /specification|interface/i,
  );
});

test("browser lowering emits the exact Rust rebuilt and compared in the official host for all six contracts", async () => {
  const root = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(
    await readFile(new URL("manifest.json", root), "utf8"),
  );
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, root)));
  const evidence = JSON.parse(
    await readFile(
      new URL(
        "./fixtures/decompiler/faithful/results.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(evidence.hostConformance.exitCode, 0);
  assert.equal(evidence.samples.length, 6);
  for (const sample of evidence.samples) {
    const input = new Uint8Array(
      await readFile(
        new URL(
          `./fixtures/decompiler/2026-11-07/${sample.label}/original.wasm`,
          import.meta.url,
        ),
      ),
    );
    const code = await engine.runEngine(wasm, input);
    assert.equal(
      createHash("sha256").update(code).digest("hex"),
      sample.sourceSha256,
      sample.label,
    );
    assert.equal(sample.sourceUntouched, true);
    assert.equal(sample.validWasm, true);
    assert.equal(sample.specPreserved, true);
    assert.equal(sample.environmentPreserved, true);
    assert.deepEqual(
      engine.analyseCode(code, sample.inputSha256, manifest.version)
        .diagnostics,
      [],
    );
  }
});

test("the browser engine matches all 24 distinct Orion contract rebuilds", async () => {
  const root = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(
    await readFile(new URL("manifest.json", root), "utf8"),
  );
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, root)));
  const report = JSON.parse(
    await readFile(
      new URL(
        "./fixtures/decompiler/expanded-builds/results.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(report.summary.attempted, 24);
  assert.equal(report.summary.compiled, 24);
  for (const sample of report.samples) {
    const input = new Uint8Array(
      await readFile(
        new URL(
          `./fixtures/decompiler/expanded-inputs/${sample.id}/original.wasm`,
          import.meta.url,
        ),
      ),
    );
    assert.equal(
      createHash("sha256").update(input).digest("hex"),
      sample.inputSha256,
    );
    const code = await engine.runEngine(wasm, input);
    assert.equal(
      createHash("sha256").update(code).digest("hex"),
      sample.sourceSha256,
      sample.id,
    );
    assert.deepEqual(
      engine.analyseCode(code, sample.inputSha256, manifest.version)
        .diagnostics,
      [],
      sample.id,
    );
  }
});

test("published engine URLs remain valid for already-open app versions",async()=>{
    const previous=JSON.parse(await readFile(new URL("./fixtures/decompiler/sdk-pass2-2026-11-07/engine/manifest.json",import.meta.url),"utf8"));
    const bytes=await readFile(new URL("../public/decompiler/"+previous.file,import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"),previous.sha256);
});

test("shipped map recovery matches the exact SDK source compiled and checked in the host", async () => {
  const base = new URL("../public/decompiler/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  const wasm = new Uint8Array(await readFile(new URL(manifest.file, base)));
  for (const name of ["map_field", "map_build", "map_lookup", "struct_result"]) {
    const root = new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/regressions/${name}/`, import.meta.url);
    const input = new Uint8Array(await readFile(new URL("original.wasm", root)));
    const views = await engine.runEngineViews(wasm, input);
    assert.equal(views.sdk.complete, true, name);
    assert.equal(views.sdk.code, await readFile(new URL("src/lib.rs", root), "utf8"), name);
    const identity = createHash("sha256").update(input).digest("hex");
    assert.equal(engine.validateResult(engine.analyseViews(views, identity, manifest.version), identity, manifest.version), true);
  }
});

 test("shipped numeric recovery matches unchanged SDK rebuilds and full production coverage", async () => {
 const base = new URL("../public/decompiler/", import.meta.url);
 const manifest = JSON.parse(await readFile(new URL("manifest.json", base),"utf8"));
 const wasm = new Uint8Array(await readFile(new URL(manifest.file,base)));
 for(const name of ["signed_roundtrip","void_guard","repeated","fresh_predicate"]){
 const root=new URL(`./fixtures/decompiler/sdk-tail-returns-2026-11-12/regressions/${name}/`,import.meta.url);
 const views=await engine.runEngineViews(wasm,new Uint8Array(await readFile(new URL("original.wasm",root))));
 assert.equal(views.sdk.complete,true,name);
 assert.equal(views.sdk.code,await readFile(new URL("src/lib.rs",root),"utf8"),name);
 }
 const root=new URL("./fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/ef337c6514271b15e9844142d99a3a0be19f3cae3b2b171fb9a3286d958a1800/",import.meta.url);
 const views=await engine.runEngineViews(wasm,new Uint8Array(await readFile(new URL("original.wasm",root))));
 assert.equal(views.sdk.complete,true);
 assert.deepEqual(views.sdk.functions.map(f=>[f.name,f.recovered]),[["a",true],["s",true],["__constructor",true]]);
 assert.equal(views.sdk.code,await readFile(new URL("sdk/src/lib.rs",root),"utf8"));
 assert.match(views.sdk.code,/checked_add/);
 assert.match(views.sdk.code,/balance_after\.checked_sub\(balance_before\)\.unwrap\(\)/);
 assert.match(views.sdk.code,/token_client\.balance\(&authorizer\)/);
 assert.match(views.sdk.code,/token_client\.transfer\(&authorizer, &MuxedAddress::from\(&a\), &d\)/);
 assert.doesNotMatch(views.sdk.code,/Vec::from_array|let decoded:|let values:/);
 assert.match(views.sdk.code,/i128::MAX/);
 assert.match(views.sdk.code,/TokenClient::new\(&env, &c\)/);
 assert.match(views.sdk.code,/authorizer\.require_auth\(\)/);
 assert.match(views.sdk.code,/let ledger_sequence: u32/);
 assert.doesNotMatch(views.sdk.code,/<\(\)>::try_from_val|b\.clone\(\)|Address::try_from_val/);
 });
