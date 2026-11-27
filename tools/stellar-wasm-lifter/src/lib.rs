//! Stellar WASM-to-Rust translation; input modules are never executed here.
//! The semantic lifter is wasm2rs. This module adds the real Stellar ABI and
//! virtual-to-physical memory adapter without changing contract instructions.
use serde_json::Value;
use std::{collections::HashMap, fmt::Write};
use wasm_encoder::{
    reencode::{Reencode, RoundtripReencoder},
    EntityType, ImportSection, Module, RawSection,
};
use wasmparser::{
    ExternalKind, FuncType, KnownCustom, MemoryType, Name, Parser, Payload, TypeRef, ValType,
    Validator, WasmFeatures,
};
mod readable;
mod sdk;
mod sdk_clean;

#[derive(Clone, Debug)]
pub struct SdkFunction {
    pub name: String,
    pub recovered: bool,
    pub reason: Option<String>,
}
#[derive(Clone, Debug)]
pub struct SdkReport {
    pub code: Option<String>,
    pub complete: bool,
    pub functions: Vec<SdkFunction>,
}
impl SdkReport {
    pub fn json(&self) -> serde_json::Value {
        serde_json::json!({"code":self.code,"complete":self.complete,"functions":self.functions.iter().map(|f|serde_json::json!({"name":f.name,"recovered":f.recovered,"reason":f.reason})).collect::<Vec<_>>()})
    }
}
pub fn lift_sdk_report(bytes: &[u8]) -> Result<SdkReport, String> {
    let model = inspect(bytes, &mut |_, _, _| {})?;
    let injected = injected_memory(bytes, &model)?;
    let rust = wasm2rs::transpile_with_options(
        &injected,
        &wasm2rs::TranspileOptions {
            unsafe_memory: false,
            jobs: 1,
            ..Default::default()
        },
    )
    .map_err(err)?;
    sdk::recover_report(bytes, &rust, &model)
}

struct Import {
    module: String,
    name: String,
    ty: u32,
    definition: Value,
}
struct Export {
    name: String,
    index: u32,
}
struct Model {
    types: Vec<FuncType>,
    functions: Vec<u32>,
    imports: Vec<Import>,
    exports: Vec<Export>,
    memory: Option<MemoryType>,
    host_memory_available: bool,
    has_state: bool,
    function_names: HashMap<u32, String>,
    custom: Vec<(String, Vec<u8>)>,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn rs_type(ty: ValType) -> Result<&'static str, String> {
    match ty {
        ValType::I32 => Ok("i32"),
        ValType::I64 => Ok("i64"),
        _ => Err("Only integer Stellar value types are supported".into()),
    }
}

fn inspect(bytes: &[u8], progress: &mut impl FnMut(u32, u32, u32)) -> Result<Model, String> {
    // Mirrors the official Stellar host's integer MVP + mutable globals,
    // sign-extension and bulk-memory instruction set. Reject other proposals
    // instead of silently applying a partial translation.
    let features =
        WasmFeatures::MUTABLE_GLOBAL | WasmFeatures::SIGN_EXTENSION | WasmFeatures::BULK_MEMORY;
    Validator::new_with_features(features)
        .validate_all(bytes)
        .map_err(err)?;
    progress(2, 0, 0);
    let environment: Value =
        serde_json::from_str(include_str!("stellar-env-29.json")).map_err(err)?;
    let mut model = Model {
        types: vec![],
        functions: vec![],
        imports: vec![],
        exports: vec![],
        memory: None,
        host_memory_available: false,
        has_state: false,
        function_names: HashMap::new(),
        custom: vec![],
    };
    for payload in Parser::new(0).parse_all(bytes) {
        match payload.map_err(err)? {
            Payload::TypeSection(reader) => {
                for ty in reader.into_iter_err_on_gc_types() {
                    model.types.push(ty.map_err(err)?);
                }
            }
            Payload::ImportSection(reader) => {
                for im in reader.into_imports() {
                    let im = im.map_err(err)?;
                    let TypeRef::Func(ty) = im.ty else {
                        return Err(
                            "Stellar contracts must define their own memory, table and globals"
                                .into(),
                        );
                    };
                    let definition = environment["modules"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .find(|m| m["export"].as_str() == Some(im.module))
                        .and_then(|m| {
                            m["functions"]
                                .as_array()?
                                .iter()
                                .find(|f| f["export"].as_str() == Some(im.name))
                        })
                        .ok_or_else(|| {
                            format!("Unknown Stellar host import {:?}.{:?}", im.module, im.name)
                        })?
                        .clone();
                    let ft = model
                        .types
                        .get(ty as usize)
                        .ok_or("Missing host import type")?;
                    if ft.params().len()
                        != definition["args"]
                            .as_array()
                            .ok_or("Invalid host definition")?
                            .len()
                        || ft.params().iter().any(|t| *t != ValType::I64)
                        || ft.results() != [ValType::I64]
                    {
                        return Err(format!(
                            "Invalid Stellar host ABI for {:?}.{:?}",
                            im.module, im.name
                        ));
                    }
                    model.functions.push(ty);
                    model.imports.push(Import {
                        module: im.module.into(),
                        name: im.name.into(),
                        ty,
                        definition,
                    });
                }
            }
            Payload::FunctionSection(reader) => {
                for ty in reader {
                    model.functions.push(ty.map_err(err)?);
                }
            }
            Payload::GlobalSection(reader) => model.has_state |= reader.count() > 0,
            Payload::TableSection(reader) => model.has_state |= reader.count() > 0,
            Payload::StartSection { .. } => model.has_state = true,
            Payload::MemorySection(reader) => {
                for memory in reader {
                    if model.memory.is_some() {
                        return Err("Stellar contracts support one linear memory".into());
                    }
                    model.memory = Some(memory.map_err(err)?);
                }
            }
            Payload::ExportSection(reader) => {
                for export in reader {
                    let export = export.map_err(err)?;
                    if export.kind == ExternalKind::Memory
                        && export.name == "memory"
                        && export.index == 0
                    {
                        model.host_memory_available = true;
                    }
                    if export.kind == ExternalKind::Func {
                        model.exports.push(Export {
                            name: export.name.into(),
                            index: export.index,
                        });
                    }
                }
            }
            Payload::CustomSection(reader)
                if ["contractspecv0", "contractenvmetav0"].contains(&reader.name()) =>
            {
                model
                    .custom
                    .push((reader.name().into(), reader.data().to_vec()));
            }
            Payload::CustomSection(reader) => {
                if let KnownCustom::Name(names) = reader.as_known() {
                    // Debug names are optional, untrusted metadata. A malformed
                    // name section must not change executable reconstruction.
                    for subsection in names.flatten() {
                        if let Name::Function(names) = subsection {
                            for name in names.flatten() {
                                if (name.index as usize) < model.functions.len() {
                                    model
                                        .function_names
                                        .entry(name.index)
                                        .or_insert_with(|| name.name.to_string());
                                }
                            }
                        }
                    }
                }
            }
            _ => {}
        }
    }
    if model.exports.is_empty() {
        return Err("No exported callable interface was found".into());
    }
    Ok(model)
}

// Turn the *same* memory into an injected buffer, owned by the generated host
// adapter. No function, instruction, table index or data byte is changed. This
// lets host calls safely borrow virtual memory without raw self-aliasing tricks.
fn injected_memory(bytes: &[u8], model: &Model) -> Result<Vec<u8>, String> {
    let Some(memory) = model.memory else {
        return Ok(bytes.to_vec());
    };
    let mut result = Module::new();
    let mut inserted = false;
    let mut roundtrip = RoundtripReencoder;
    let append =
        |section: &mut ImportSection, reencoder: &mut RoundtripReencoder| -> Result<(), String> {
            section.import(
                "__stellarchain_lift",
                "memory",
                EntityType::Memory(reencoder.memory_type(memory).map_err(err)?),
            );
            Ok(())
        };
    for payload in Parser::new(0).parse_all(bytes) {
        let payload = payload.map_err(err)?;
        if let Payload::ImportSection(reader) = payload {
            let mut imports = ImportSection::new();
            for im in reader.into_imports() {
                let im = im.map_err(err)?;
                imports.import(
                    im.module,
                    im.name,
                    roundtrip.entity_type(im.ty).map_err(err)?,
                );
            }
            append(&mut imports, &mut roundtrip)?;
            result.section(&imports);
            inserted = true;
        } else if matches!(payload, Payload::MemorySection(_)) {
            if !inserted {
                let mut imports = ImportSection::new();
                append(&mut imports, &mut roundtrip)?;
                result.section(&imports);
                inserted = true;
            }
        } else if let Some((id, range)) = payload.as_section() {
            if !inserted && id > 2 {
                let mut imports = ImportSection::new();
                append(&mut imports, &mut roundtrip)?;
                result.section(&imports);
                inserted = true;
            }
            let start = usize::try_from(range.start).map_err(err)?;
            let end = usize::try_from(range.end).map_err(err)?;
            result.section(&RawSection {
                id,
                data: &bytes[start..end],
            });
        }
    }
    Ok(result.finish())
}

fn byte_array(bytes: &[u8]) -> String {
    format!("{:?}", bytes)
}

fn emit_host(code: &mut String, model: &Model) -> Result<(), String> {
    let needs_host = model.memory.is_some() || !model.imports.is_empty();
    if !needs_host {
        return Ok(());
    }
    code.push_str("\n// Original Stellar imports; names below are from the official host ABI.\n#[cfg(target_arch = \"wasm32\")]\nstruct StellarHost { memory: Vec<u8> }\n");
    code.push_str(include_str!("host-memory.rs.txt"));
    for (i, im) in model.imports.iter().enumerate() {
        let params = (0..model.types[im.ty as usize].params().len())
            .map(|n| format!("a{n}: i64"))
            .collect::<Vec<_>>()
            .join(", ");
        writeln!(code, "#[cfg(target_arch = \"wasm32\")]\n#[link(wasm_import_module = {:?})]\nunsafe extern \"C\" {{\n    #[link_name = {:?}]\n    fn stellar_import_{i}({params}) -> i64;\n}}", im.module, im.name).map_err(err)?;
    }
    code.push_str("#[cfg(target_arch = \"wasm32\")]\nimpl Imports for StellarHost {\n");
    if model.memory.is_some() {
        code.push_str("    fn memory(&self) -> &[u8] { &self.memory }\n    fn memory_mut(&mut self) -> &mut Vec<u8> { &mut self.memory }\n");
    }
    for (i, im) in model.imports.iter().enumerate() {
        let args = im.definition["args"]
            .as_array()
            .ok_or("Invalid host argument list")?;
        let mut passed = (0..args.len()).map(|n| format!("a{n}")).collect::<Vec<_>>();
        let params = (0..args.len())
            .map(|n| format!("a{n}: i64"))
            .collect::<Vec<_>>()
            .join(", ");
        let sep = if params.is_empty() { "" } else { ", " };
        writeln!(
            code,
            "    // {}.{} — {}",
            im.module,
            im.name,
            im.definition["name"]
                .as_str()
                .ok_or("Missing host function name")?
        )
        .map_err(err)?;
        // Validate tag/range before translating host pointers. The relocation
        // schema is explicit: a similarly named token parameter is never guessed.
        let rules = if model.host_memory_available {
            memory_rules(im.definition["name"].as_str().unwrap())
        } else {
            vec![]
        };
        if !rules.is_empty() {
            code.push_str("    #[inline(never)]\n");
        }
        writeln!(code, "    fn import{i}(&mut self{sep}{params}) -> i64 {{").map_err(err)?;
        for (r, (pos_name, len_name, width, nested)) in rules.into_iter().enumerate() {
            let pos = args
                .iter()
                .position(|a| a["name"].as_str() == Some(pos_name))
                .ok_or("Missing memory position ABI argument")?;
            let len = args
                .iter()
                .position(|a| a["name"].as_str() == Some(len_name))
                .ok_or("Missing memory length ABI argument")?;
            if nested {
                writeln!(code, "        let mut slices_{r} = self.relocated_slices(a{pos}, a{len});\n        let relocated_{r} = StellarHost::slice_pointer(&mut slices_{r});").map_err(err)?;
            } else {
                writeln!(
                    code,
                    "        let relocated_{r} = self.relocated_pointer(a{pos}, a{len}, {width});"
                )
                .map_err(err)?;
            }
            passed[pos] = format!("relocated_{r}");
        }
        writeln!(
            code,
            "        unsafe {{ stellar_import_{i}({}) }}\n    }}",
            passed.join(", ")
        )
        .map_err(err)?;
    }
    code.push_str("}\n");
    Ok(())
}

type MemoryRule = (&'static str, &'static str, usize, bool);
fn memory_rules(name: &str) -> Vec<MemoryRule> {
    match name {
        "log_from_linear_memory" => vec![
            ("msg_pos", "msg_len", 1, false),
            ("vals_pos", "vals_len", 8, false),
        ],
        "map_new_from_linear_memory"
        | "map_unpack_to_linear_memory"
        | "sparse_map_new_from_linear_memory"
        | "sparse_map_unpack_to_linear_memory" => {
            vec![("keys_pos", "len", 8, true), ("vals_pos", "len", 8, false)]
        }
        "vec_new_from_linear_memory" | "vec_unpack_to_linear_memory" => {
            vec![("vals_pos", "len", 8, false)]
        }
        "symbol_index_in_linear_memory" => vec![("slices_pos", "len", 8, true)],
        "bytes_copy_to_linear_memory"
        | "bytes_copy_from_linear_memory"
        | "bytes_new_from_linear_memory"
        | "string_copy_to_linear_memory"
        | "symbol_copy_to_linear_memory"
        | "string_new_from_linear_memory"
        | "symbol_new_from_linear_memory" => vec![("lm_pos", "len", 1, false)],
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_official_linear_memory_import_has_explicit_pointer_rules() {
        let definition: serde_json::Value =
            serde_json::from_str(include_str!("stellar-env-29.json")).unwrap();
        for module in definition["modules"].as_array().unwrap() {
            for function in module["functions"].as_array().unwrap() {
                let name = function["name"].as_str().unwrap();
                if name.contains("linear_memory") {
                    let rules = super::memory_rules(name);
                    assert!(!rules.is_empty(), "Unadapted linear-memory ABI: {name}");
                    for (position, count, _, _) in rules {
                        for argument in [position, count] {
                            assert!(
                                function["args"]
                                    .as_array()
                                    .unwrap()
                                    .iter()
                                    .any(|a| a["name"] == argument && a["type"] == "U32Val"),
                                "Invalid rule for {name}.{argument}"
                            );
                        }
                    }
                }
            }
        }
    }
}

pub fn lift(bytes: &[u8]) -> Result<String, String> {
    lift_with_progress(bytes, |_, _, _| {})
}

/// Recover SDK-level Rust only when the complete supported operation graph can
/// be represented. Unsupported logic is an error, never an invented body.
pub fn lift_sdk(bytes: &[u8]) -> Result<String, String> {
    let report = lift_sdk_report(bytes)?;
    if !report.complete {
        return Err(report
            .functions
            .iter()
            .find_map(|f| {
                f.reason
                    .as_ref()
                    .map(|reason| format!("{}: {reason}", f.name))
            })
            .unwrap_or_else(|| "SDK source recovery is incomplete".into()));
    }
    report
        .code
        .ok_or_else(|| "No SDK methods were recovered".into())
}

pub struct LiftedViews {
    pub code: String,
    pub sdk: Result<SdkReport, String>,
}
pub fn lift_with_progress(
    bytes: &[u8],
    progress: impl FnMut(u32, u32, u32),
) -> Result<String, String> {
    lift_views_internal(bytes, progress, false).map(|views| views.code)
}
pub fn lift_views_with_progress(
    bytes: &[u8],
    progress: impl FnMut(u32, u32, u32),
) -> Result<LiftedViews, String> {
    lift_views_internal(bytes, progress, true)
}
fn lift_views_internal(
    bytes: &[u8],
    mut progress: impl FnMut(u32, u32, u32),
    with_sdk: bool,
) -> Result<LiftedViews, String> {
    progress(1, 0, 0);
    let model = inspect(bytes, &mut progress)?;
    progress(3, 0, 0);
    let injected = injected_memory(bytes, &model)?;
    let rust = wasm2rs::transpile_with_options(
        &injected,
        &wasm2rs::TranspileOptions {
            unsafe_memory: false,
            jobs: 1,
            ..Default::default()
        },
    )
    .map_err(err)?;
    let sdk = if with_sdk {
        sdk::recover_report(bytes, &rust, &model)
    } else {
        Err("SDK analysis was not requested".into())
    };
    let mut code = String::from("// Reconstructed low-level Rust, not the original contract source.\n// Semantic lowering: wasm2rs 0.2.0; checked memory, no interpreter or omitted calls.\n// WASM build: wasm32v1-none; dlmalloc = { version = \"=0.2.13\", features = [\"global\"] }.\n#![no_std]\n#![allow(dead_code, unused_variables, unused_assignments, unused_mut, unused_parens, unused_imports)]\nextern crate alloc;\nuse alloc::{boxed::Box, vec, vec::Vec};\n");
    if !model.host_memory_available {
        // The compiler's backing memory is an implementation detail. Its
        // default `memory` export can also collide with a real function name.
        let mut name = "__stellarchain_memory".to_string();
        while model.exports.iter().any(|e| e.name == name) {
            name.push('_');
        }
        code.insert_str(0, &format!("// stellarchain-link-memory: {name}\n// Required rustc flag: -C link-arg=--export-memory={name}\n"));
    }
    code.push_str(&rust);
    emit_host(&mut code, &model)?;
    code.push_str(include_str!("wasm-runtime.rs.txt"));
    let needs_host = model.memory.is_some() || !model.imports.is_empty();
    let stateful = needs_host || model.has_state;
    let instance = if needs_host {
        "Instance<StellarHost>"
    } else {
        "Instance"
    };
    let initial_bytes = model.memory.map_or(0, |m| m.initial * 65536);
    let init = if needs_host {
        format!("Instance::new(StellarHost {{ memory: vec![0u8; {initial_bytes}] }})")
    } else {
        "Instance::new()".into()
    };
    progress(4, 0, model.exports.len() as u32);
    if stateful {
        writeln!(code, "#[cfg(target_arch = \"wasm32\")]\nstruct ContractState(core::cell::UnsafeCell<Option<{instance}>>);\n// Stellar guest execution is single-threaded and the host prohibits reentrancy.\n#[cfg(target_arch = \"wasm32\")]\nunsafe impl Sync for ContractState {{}}\n#[cfg(target_arch = \"wasm32\")]\nstatic CONTRACT_STATE: ContractState = ContractState(core::cell::UnsafeCell::new(None));").map_err(err)?;
        // Share initialization across every entry point. Inlining a large module's
        // construction into 100+ exports needlessly inflates code/upload costs.
        writeln!(code, "#[cfg(target_arch = \"wasm32\")]\n#[inline(never)]\nunsafe fn contract_instance() -> &'static mut {instance} {{\n    (&mut *CONTRACT_STATE.0.get()).get_or_insert_with(|| {init})\n}}").map_err(err)?;
    }
    for (n, export) in model.exports.iter().enumerate() {
        let ti = model
            .functions
            .get(export.index as usize)
            .ok_or("Missing exported function")?;
        let ft = model
            .types
            .get(*ti as usize)
            .ok_or("Missing exported function type")?;
        let params = ft
            .params()
            .iter()
            .enumerate()
            .map(|(i, ty)| Ok(format!("a{i}: {}", rs_type(*ty)?)))
            .collect::<Result<Vec<_>, String>>()?
            .join(", ");
        let args = (0..ft.params().len())
            .map(|i| format!("a{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        let ret = match ft.results() {
            [] => String::new(),
            [ty] => format!(" -> {}", rs_type(*ty)?),
            _ => return Err("Stellar exports cannot return multiple values".into()),
        };
        let target = if (export.index as usize) < model.imports.len() {
            format!("imports.import{}", export.index)
        } else {
            format!("func{}", export.index)
        };
        let call = if stateful {
            format!("unsafe {{ contract_instance().{target}({args}) }}")
        } else {
            format!("{target}({args})")
        };
        writeln!(code, "\n// Original export {:?} -> function index {}\n#[cfg(target_arch = \"wasm32\")]\n#[unsafe(export_name = {:?})]\npub extern \"C\" fn stellar_export_{n}({params}){ret} {{\n    {call}\n}}", export.name, export.index, export.name).map_err(err)?;
        progress(4, n as u32 + 1, model.exports.len() as u32);
    }
    for (n, (name, data)) in model.custom.iter().enumerate() {
        // Match the SDK's public link-section statics. `#[used]` would also
        // allocate a second, unnecessary copy in guest linear memory.
        writeln!(code, "\n#[cfg(target_arch = \"wasm32\")]\n#[unsafe(link_section = {name:?})]\npub static ORIGINAL_INTERFACE_{n}: [u8; {}] = {};", data.len(), byte_array(data)).map_err(err)?;
    }
    progress(5, 0, 0);
    readable::format(&code, &model).map(|code| LiftedViews { code, sdk })
}
