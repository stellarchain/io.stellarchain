// Shared by the browser worker and Node acceptance tests. No dependencies.
export function analyseViews(views,hash,version) {
  const result=analyseCode(views.code,hash,version), raw=views.sdk;
  if(!raw || typeof raw.complete!=="boolean" || !Array.isArray(raw.functions) || raw.functions.length>1024 || (raw.code!==null && typeof raw.code!=="string"))throw Error("Invalid SDK coverage report.");
  const functions=raw.functions.map(f=>{
    if(!f || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(f.name)||typeof f.recovered!=="boolean"||(f.recovered?f.reason!==null:typeof f.reason!=="string"||!f.reason.trim()||f.reason.length>16384))throw Error("Invalid SDK method coverage.");
    return {name:f.name,recovered:f.recovered,reason:f.reason};
  });
  const recovered=functions.filter(f=>f.recovered);
  if(new Set(functions.map(f=>f.name)).size!==functions.length||raw.complete!==(functions.length>0&&recovered.length===functions.length)||(raw.code===null)!==(recovered.length===0))throw Error("Inconsistent SDK coverage.");
  const analysis=raw.code===null?null:analyseCode(raw.code,hash,version);
  // Generated SDK source can include private storage decoders. Coverage and the
  // entry-point picker must still match every public recovered ABI method.
  const sdkLines=raw.code?.split("\n")??[];
  const sdkSymbols=analysis?.symbols.filter(s=>/^\s*pub\s+fn\s+/.test(sdkLines[s.line-1])).map(s=>{
    // Include the retained context when jumping to a documented method. Author
    // text is never parsed as code, exports or reconstruction diagnostics.
    let start=s.line-2;
    while(start>=0 && /^\s*\/\/ \|(?: |$)/.test(sdkLines[start]))start--;
    return start>=0 && sdkLines[start].trim()==="// Deployed interface docs (unverified author text):" ? {...s,line:start+1} : s;
  })??[];
  if(analysis && (sdkSymbols.length!==recovered.length||recovered.some(f=>!sdkSymbols.some(s=>s.name===f.name))))throw Error("SDK source does not match its method coverage.");
  const sdk={code:raw.code,complete:raw.complete,functions,symbols:sdkSymbols,lines:analysis?.lines??0};
  if(raw.error!==undefined){if(typeof raw.error!=="string"||raw.error.length>16384)throw Error("Invalid SDK error.");sdk.error=raw.error;}
  return {...result,sdk};
}
export function analyseCode(code, hash, engineVersion) {
  if (typeof code !== "string" || !code.trim() || code.length > 2097152)
    throw new Error(
      "The generated result is empty or exceeds the viewing limit.",
    );
  if (!/^[a-f0-9]{64}$/.test(hash) || typeof engineVersion !== "string")
    throw new Error("Invalid decompilation identity.");
  const lines = code.split("\n"),
    symbols = [],
    exportedSymbols = [],
    diagnostics = [];
  let exportedName,
    originalFunction,
    readableNames = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/^\s*\/\/ \|(?: |$)/.test(line)) continue;
    const origin = line.match(
      /^\s*\/\/\/? Original export "[A-Za-z_][A-Za-z0-9_]*" -> function index (\d+)$/,
    );
    if (origin) originalFunction = "func" + origin[1];
    const readable = line.match(
      /^\s*\/\/\/? Rust function: ([A-Za-z_][A-Za-z0-9_]*)$/,
    );
    if (readable) {
      originalFunction = readable[1];
      readableNames = true;
    }
    const exported = line.match(/export_name\s*=\s*"([A-Za-z_][A-Za-z0-9_]*)"/);
    if (exported) exportedName = exported[1];
    const fn = line.match(
      /^\s*(?:pub\s+)?(?:unsafe\s+)?(?:extern\s+"[^"]+"\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/,
    );
    if (fn) {
      const symbol = {
        name: exportedName ?? fn[1],
        line: index + 1,
      };
      if (exportedName)
        exportedSymbols.push({ ...symbol, target: originalFunction });
      else symbols.push(symbol);
      exportedName = undefined;
      originalFunction = undefined;
    }
    const todo = line.match(/\/\*\s*TODO:\s*([^*]+)\*\//);
    const indirect = line.match(/unimplemented!\(\s*"([^"]*)"/);
    const pending = line.includes("decompilation pending");
    if (todo || indirect || pending)
      diagnostics.push({
        line: index + 1,
        message:
          todo?.[1].trim() ??
          indirect?.[1] ??
          "Function reconstruction is incomplete",
      });
  }
  const targets = new Set(exportedSymbols.map((s) => s.target).filter(Boolean));
  const exports = exportedSymbols.map(({ name, line, target }) => ({
    name,
    line: symbols.find((s) => s.name === target)?.line ?? line,
  }));
  return {
    code,
    hash,
    engineVersion,
    lines: lines.length,
    symbols: readableNames
      ? exports
      : [...exports, ...symbols.filter((s) => !targets.has(s.name))],
    diagnostics,
    experimental: true,
  };
}

export function validateResult(value, hash, version) {
  try {
    if (
      value &&
      "computeMs" in value &&
      (!Number.isFinite(value.computeMs) || value.computeMs < 0)
    )
      return false;
    if (
      !value ||
      value.hash !== hash ||
      value.engineVersion !== version ||
      value.experimental !== true
    )
      return false;
    const expected = value.sdk===undefined ? analyseCode(value.code,hash,version) : analyseViews({code:value.code,sdk:value.sdk},hash,version);
    return (
      value.lines === expected.lines &&
      JSON.stringify(value.symbols) === JSON.stringify(expected.symbols) &&
      JSON.stringify(value.diagnostics) === JSON.stringify(expected.diagnostics) && JSON.stringify(value.sdk) === JSON.stringify(expected.sdk)
    );
  } catch {
    return false;
  }
}

export async function runEngineViews(engineBytes, input, onProgress = () => {}) {
  if (
    !(input instanceof Uint8Array) ||
    !input.length ||
    input.length > 3 * 1024 * 1024
  )
    throw new Error("Contract input exceeds the supported 3 MiB limit.");
  // Validate contract bytes without instantiating them. Only the trusted
  // decompiler below is instantiated; contract code is never executed.
  if (!WebAssembly.validate(input))
    throw new Error("The deployed artifact is not valid WebAssembly.");
  const { instance } = await WebAssembly.instantiate(engineBytes, {
    env: {
      report_progress: (stage, completed, total) =>
        onProgress({ stage, completed, total }),
    },
  });
  const api = instance.exports;
  if (
    !(api.memory instanceof WebAssembly.Memory) ||
    typeof api.decompile_alloc !== "function" ||
    typeof api.decompile_run !== "function" ||
    typeof api.decompile_free !== "function"
  )
    throw new Error("Decompiler engine has an unsupported interface.");
  const ptr = api.decompile_alloc(input.length);
  if (!ptr)
    throw new Error("Decompiler could not allocate the contract input.");
  new Uint8Array(api.memory.buffer, ptr, input.length).set(input);
  const packed = api.decompile_run(ptr, input.length);
  const outPtr = Number(packed & 0xffffffffn),
    outLen = Number(packed >> 32n);
  if (
    outLen > 8 * 1024 * 1024 ||
    outPtr + outLen > api.memory.buffer.byteLength
  )
    throw new Error("Generated output exceeds the browser viewing limit.");
  let result;
  try {
    result = JSON.parse(
      new TextDecoder().decode(
        new Uint8Array(api.memory.buffer, outPtr, outLen),
      ),
    );
  } finally {
    api.decompile_free(outPtr, outLen);
  }
  if (!result.ok)
    throw new Error(result.error || "This contract could not be decompiled.");
  return {code:result.code,sdk:result.sdk};
}
export async function runEngine(engineBytes,input,onProgress=()=>{}) {
  return (await runEngineViews(engineBytes,input,onProgress)).code;
}
