//! Formatting and evidence-backed identifiers only. No expression rewrites or
//! inferred business logic: the instruction lifter remains the semantic source.
use super::Model;
use proc_macro2::{Group, Ident, TokenStream, TokenTree};
use std::collections::{HashMap, HashSet};
use stellar_xdr::curr::{Limited, Limits, ReadXdr, ScSpecEntry};
use syn::{parse::Parser, visit::Visit, visit_mut::VisitMut, Attribute, FnArg, Pat};

fn doc(text: &str) -> Attribute {
    Attribute::parse_outer
        .parse_str(&format!("#[doc = {:?}]", format!(" {text}")))
        .expect("Generated documentation is escaped Rust text")
        .remove(0)
}

#[derive(Default)]
struct Identifiers(HashSet<String>);
impl<'ast> Visit<'ast> for Identifiers {
    fn visit_ident(&mut self, ident: &'ast Ident) {
        self.0.insert(ident.to_string());
    }
}

fn unique(preferred: &str, fallback: &str, used: &mut HashSet<String>) -> String {
    let mut name = if syn::parse_str::<Ident>(preferred).is_ok() && !used.contains(preferred) {
        preferred.to_string()
    } else {
        fallback.to_string()
    };
    while syn::parse_str::<Ident>(&name).is_err() || used.contains(&name) {
        name.push('_');
    }
    used.insert(name.clone());
    name
}

fn rename(ident: &mut Ident, names: &HashMap<String, String>) {
    if let Some(name) = names.get(&ident.to_string()) {
        *ident = Ident::new(name, ident.span());
    }
}

fn tokens(stream: TokenStream, names: &HashMap<String, String>) -> TokenStream {
    stream
        .into_iter()
        .map(|token| match token {
            TokenTree::Ident(mut ident) => {
                rename(&mut ident, names);
                TokenTree::Ident(ident)
            }
            TokenTree::Group(group) => {
                let mut next = Group::new(group.delimiter(), tokens(group.stream(), names));
                next.set_span(group.span());
                TokenTree::Group(next)
            }
            token => token,
        })
        .collect()
}

struct Locals(HashMap<String, String>);
impl VisitMut for Locals {
    fn visit_pat_ident_mut(&mut self, pat: &mut syn::PatIdent) {
        rename(&mut pat.ident, &self.0);
        syn::visit_mut::visit_pat_ident_mut(self, pat);
    }
    fn visit_expr_path_mut(&mut self, expression: &mut syn::ExprPath) {
        if expression.qself.is_none() && expression.path.segments.len() == 1 {
            rename(&mut expression.path.segments[0].ident, &self.0);
        }
        syn::visit_mut::visit_expr_path_mut(self, expression);
    }
    fn visit_macro_mut(&mut self, value: &mut syn::Macro) {
        value.tokens = tokens(value.tokens.clone(), &self.0);
    }
}

struct Readable {
    names: HashMap<String, String>,
    arguments: HashMap<String, Vec<String>>,
    docs: HashMap<String, Vec<String>>,
}
impl Readable {
    fn signature(&self, signature: &syn::Signature) -> HashMap<String, String> {
        let Some(names) = self.arguments.get(&signature.ident.to_string()) else {
            return HashMap::new();
        };
        let old: Vec<_> = signature
            .inputs
            .iter()
            .filter_map(|arg| match arg {
                FnArg::Typed(arg) => match arg.pat.as_ref() {
                    Pat::Ident(pat) => Some(pat.ident.to_string()),
                    _ => None,
                },
                _ => None,
            })
            .collect();
        if old.len() != names.len() {
            return HashMap::new();
        }
        old.into_iter().zip(names.iter().cloned()).collect()
    }
    fn document(&self, name: &Ident, attrs: &mut Vec<Attribute>) {
        if let Some(lines) = self.docs.get(&name.to_string()) {
            attrs.extend(lines.iter().map(|line| doc(line)));
        }
    }
}
impl VisitMut for Readable {
    fn visit_ident_mut(&mut self, ident: &mut Ident) {
        rename(ident, &self.names);
    }
    fn visit_macro_mut(&mut self, value: &mut syn::Macro) {
        value.tokens = tokens(value.tokens.clone(), &self.names);
        syn::visit_mut::visit_macro_mut(self, value);
    }
    fn visit_item_fn_mut(&mut self, function: &mut syn::ItemFn) {
        let args = self.signature(&function.sig);
        self.document(&function.sig.ident, &mut function.attrs);
        Locals(args).visit_item_fn_mut(function);
        syn::visit_mut::visit_item_fn_mut(self, function);
    }
    fn visit_impl_item_fn_mut(&mut self, function: &mut syn::ImplItemFn) {
        let args = self.signature(&function.sig);
        self.document(&function.sig.ident, &mut function.attrs);
        Locals(args).visit_impl_item_fn_mut(function);
        syn::visit_mut::visit_impl_item_fn_mut(self, function);
    }
    fn visit_trait_item_fn_mut(&mut self, function: &mut syn::TraitItemFn) {
        let args = self.signature(&function.sig);
        self.document(&function.sig.ident, &mut function.attrs);
        Locals(args).visit_trait_item_fn_mut(function);
        syn::visit_mut::visit_trait_item_fn_mut(self, function);
    }
    fn visit_foreign_item_fn_mut(&mut self, function: &mut syn::ForeignItemFn) {
        let args = self.signature(&function.sig);
        self.document(&function.sig.ident, &mut function.attrs);
        Locals(args).visit_foreign_item_fn_mut(function);
        syn::visit_mut::visit_foreign_item_fn_mut(self, function);
    }
}

fn parameter_names(names: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut used = HashSet::new();
    names
        .into_iter()
        .enumerate()
        .map(|(index, name)| {
            unique(
                &format!("{name}_val"),
                &format!("argument_{index}_val"),
                &mut used,
            )
        })
        .collect()
}

fn specifications(model: &Model) -> HashMap<String, Vec<String>> {
    let mut functions = HashMap::new();
    for (_, bytes) in model
        .custom
        .iter()
        .filter(|(name, _)| name == "contractspecv0")
    {
        let mut input = Limited::new(
            std::io::Cursor::new(bytes),
            Limits {
                depth: 64,
                len: 3 * 1024 * 1024,
            },
        );
        for entry in ScSpecEntry::read_xdr_iter(&mut input) {
            let Ok(entry) = entry else {
                break;
            };
            if let ScSpecEntry::FunctionV0(function) = entry {
                let Ok(name) = function.name.to_utf8_string() else {
                    continue;
                };
                let names: Result<Vec<_>, _> = function
                    .inputs
                    .iter()
                    .map(|arg| arg.name.to_utf8_string())
                    .collect();
                if let Ok(names) = names {
                    functions.insert(name, parameter_names(names));
                }
            }
        }
    }
    functions
}

pub(super) fn format(code: &str, model: &Model) -> Result<String, String> {
    let mut tree = syn::parse_file(code)
        .map_err(|error| format!("Generated Rust could not be formatted: {error}"))?;
    let mut identifiers = Identifiers::default();
    identifiers.visit_file(&tree);
    let mut used = identifiers.0;
    let mut readable = Readable {
        names: HashMap::new(),
        arguments: HashMap::new(),
        docs: HashMap::new(),
    };
    let specs = specifications(model);
    // Reserve recovered parameter names before choosing function identifiers,
    // preventing a metadata name from shadowing a renamed free function.
    used.extend(specs.values().flatten().cloned());
    for import in &model.imports {
        if let Some(args) = import.definition["args"].as_array() {
            used.extend(parameter_names(
                args.iter()
                    .map(|arg| arg["name"].as_str().unwrap_or("argument").to_string()),
            ));
        }
    }

    for (index, import) in model.imports.iter().enumerate() {
        let name = import.definition["name"]
            .as_str()
            .ok_or("Missing official host name")?;
        let args = parameter_names(
            import.definition["args"]
                .as_array()
                .ok_or("Missing host arguments")?
                .iter()
                .map(|arg| arg["name"].as_str().unwrap_or("argument").to_string()),
        );
        for (old, preferred) in [
            (format!("import{index}"), format!("host_{name}")),
            (format!("stellar_import_{index}"), format!("stellar_{name}")),
        ] {
            let next = unique(&preferred, &format!("{preferred}_{index}"), &mut used);
            readable.names.insert(old.clone(), next);
            readable.arguments.insert(old.clone(), args.clone());
            readable.docs.insert(
                old,
                vec![format!(
                    "Stellar host: {name} ({}.{}).",
                    import.module, import.name
                )],
            );
        }
    }

    // Exported names take precedence over anonymous internal indices. Shared
    // function aliases retain one body; every original ABI export is preserved.
    for export in &model.exports {
        if (export.index as usize) < model.imports.len() {
            continue;
        }
        let old = format!("func{}", export.index);
        if readable.names.contains_key(&old) {
            continue;
        }
        let next = unique(
            &export.name,
            &format!(
                "contract_{}",
                if syn::parse_str::<Ident>(&export.name).is_ok() {
                    export.name.clone()
                } else {
                    format!("function_{}", export.index)
                }
            ),
            &mut used,
        );
        readable.names.insert(old.clone(), next);
        readable.docs.insert(old.clone(), vec![format!("Contract entry point {:?}. Parameters ending in `_val` are encoded Stellar values.", export.name)]);
        if let Some(args) = specs.get(&export.name) {
            readable.arguments.insert(old, args.clone());
        }
    }
    for index in model.imports.len()..model.functions.len() {
        let old = format!("func{index}");
        if !readable.names.contains_key(&old) {
            let symbol = model.function_names.get(&(index as u32));
            let internal = format!("internal_function_{index}");
            let preferred = symbol
                .filter(|name| !name.starts_with("_ZN") && !name.starts_with("_R"))
                .map(String::as_str)
                .unwrap_or(&internal);
            readable.names.insert(
                old.clone(),
                unique(preferred, &format!("wasm_function_{index}"), &mut used),
            );
            readable.docs.insert(
                old,
                vec![match symbol {
                    Some(symbol) => {
                        format!("Internal WASM function {index}; retained symbol {symbol:?}.")
                    }
                    None => {
                        format!("Internal WASM function {index}; original source name unavailable.")
                    }
                }],
            );
        }
    }
    for (index, export) in model.exports.iter().enumerate() {
        let old = format!("stellar_export_{index}");
        let preferred = format!("export_{}", export.name);
        let next = unique(&preferred, &format!("contract_export_{index}"), &mut used);
        readable.names.insert(old.clone(), next);
        let target = if (export.index as usize) < model.imports.len() {
            format!("import{}", export.index)
        } else {
            format!("func{}", export.index)
        };
        readable.docs.insert(
            old,
            vec![
                format!(
                    "Original export {:?} -> function index {}",
                    export.name, export.index
                ),
                format!(
                    "Rust function: {}",
                    readable.names.get(&target).unwrap_or(&target)
                ),
            ],
        );
    }
    readable.visit_file_mut(&mut tree);

    // syn intentionally discards ordinary comments. Retain machine-readable
    // linker hints and provenance; recovered names use real doc attributes.
    let header = code
        .lines()
        .take_while(|line| line.starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n");
    Ok(format!("{header}\n{}", prettyplease::unparse(&tree)))
}
