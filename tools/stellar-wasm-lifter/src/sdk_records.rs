//! Recover the exact dense token-metadata record, including validation of fields
//! a getter does not return. This deliberately does not use `#[contracttype]`:
//! newer SDK derives use sparse unpacking and accept different map shapes.
use super::*;
use std::collections::{BTreeMap, HashSet};

fn named(stmt: &Stmt) -> Option<(&syn::Local, syn::Ident)> {
    let Stmt::Local(l) = stmt else { return None };
    if !l.attrs.is_empty() || l.init.as_ref()?.diverge.is_some() {
        return None;
    }
    let Pat::Type(p) = &l.pat else { return None };
    let Pat::Ident(p) = p.pat.as_ref() else {
        return None;
    };
    (p.mutability.is_none() && p.by_ref.is_none() && p.subpat.is_none())
        .then(|| (l, p.ident.clone()))
}
fn guard(stmt: &Stmt, conversion: &Expr) -> bool {
    let Some(Expr::If(b)) = expr(stmt) else {
        return false;
    };
    if !b.attrs.is_empty() || b.else_branch.is_some() || !panic_block(&b.then_branch) {
        return false;
    }
    if !matches!(b.then_branch.stmts.first(),
        Some(Stmt::Macro(m)) if m.attrs.is_empty())
        && !matches!(b.then_branch.stmts.first(),
            Some(Stmt::Expr(Expr::Macro(m), _)) if m.attrs.is_empty())
    {
        return false;
    }
    let negative: Expr = syn::parse_quote!(#conversion.is_err());
    let positive: Expr = syn::parse_quote!(!#conversion.is_ok());
    same(&b.cond, &negative) || same(&b.cond, &positive)
}
fn field_type(index: usize) -> syn::Type {
    if index == 0 {
        syn::parse_quote!(u32)
    } else {
        syn::parse_quote!(soroban_sdk::String)
    }
}
fn extraction(unpacked: &syn::Ident, index: usize) -> Expr {
    let ty = field_type(index);
    let i = syn::Index::from(index);
    syn::parse_quote!(#ty::try_from_val(&env, &#unpacked[#i]).unwrap())
}
struct Candidate {
    start: usize,
    get: syn::ExprMethodCall,
    decimal: String,
    returned: usize,
}
fn candidate(f: &syn::ImplItemFn) -> Option<Candidate> {
    let stmts = &f.block.stmts;
    for start in 0..stmts.len() {
        if let Some(c) = at(f, start) {
            return Some(c);
        }
    }
    None
}
fn at(f: &syn::ImplItemFn, start: usize) -> Option<Candidate> {
    let stmts = &f.block.stmts;
    let (raw, raw_name) = named(&stmts[start])?;
    let Pat::Type(p) = &raw.pat else { return None };
    if text(&p.ty) != "soroban_sdk :: Val" {
        return None;
    }
    let Expr::MethodCall(unwrap) = raw.init.as_ref()?.expr.as_ref() else {
        return None;
    };
    let Expr::MethodCall(get) = unwrap.receiver.as_ref() else {
        return None;
    };
    let expected: Expr = syn::parse_quote!(env
        .storage()
        .instance()
        .get::<_, soroban_sdk::Val>(&soroban_sdk::symbol_short!("METADATA"))
        .unwrap());
    if !same(&raw.init.as_ref()?.expr, &expected) {
        return None;
    }
    let map_conversion: Expr = syn::parse_quote!(
        <soroban_sdk::Map<soroban_sdk::Val, soroban_sdk::Val>>::try_from_val(&env, &#raw_name)
    );
    if !guard(stmts.get(start + 1)?, &map_conversion) {
        return None;
    }
    let (unpacked, unpacked_name) = named(stmts.get(start + 2)?)?;
    // Read the actual field literals, then require the entire exact generated
    // unpack expression. Unknown statements, attributes or order stay explicit.
    let Expr::Block(b) = unpacked.init.as_ref()?.expr.as_ref() else {
        return None;
    };
    let Some(Expr::MethodCall(unpack)) = b.block.stmts.get(1).and_then(expr) else {
        return None;
    };
    let Expr::Call(call) = unpack.receiver.as_ref() else {
        return None;
    };
    let Some(Expr::Reference(keys)) = call.args.get(2) else {
        return None;
    };
    let Expr::Array(keys) = keys.expr.as_ref() else {
        return None;
    };
    let names = keys
        .elems
        .iter()
        .map(|e| match e {
            Expr::Lit(syn::ExprLit {
                lit: syn::Lit::Str(s),
                ..
            }) => Some(s.value()),
            _ => None,
        })
        .collect::<Option<Vec<_>>>()?;
    if names.len() != 3
        || !["decimal", "decimals"].contains(&names[0].as_str())
        || names[1] != "name"
        || names[2] != "symbol"
    {
        return None;
    }
    let literals = names
        .iter()
        .map(|s| syn::LitStr::new(s, proc_macro2::Span::call_site()))
        .collect::<Vec<_>>();
    let expected_unpack: Stmt = syn::parse_quote! {
        let #unpacked_name: [soroban_sdk::Val; 3] = {
            let mut fields = [soroban_sdk::Val::from(soroban_sdk::Val::VOID); 3];
            soroban_sdk::EnvBase::map_unpack_to_slice(
                &env,
                soroban_sdk::Map::<soroban_sdk::Val, soroban_sdk::Val>::try_from_val(&env, &#raw_name).unwrap().to_object(),
                &[#(#literals),*], &mut fields
            ).unwrap();
            fields
        };
    };
    if !same(&stmts[start + 2], &expected_unpack) {
        return None;
    }
    for i in 0..3 {
        let ty = field_type(i);
        let index = syn::Index::from(i);
        let conversion: Expr = syn::parse_quote!(#ty::try_from_val(&env, &#unpacked_name[#index]));
        if !guard(stmts.get(start + 3 + i)?, &conversion) {
            return None;
        }
    }
    // Only the known checked projections may follow. Never discard a raw escape
    // or a custom effect because a particular public function is named `name`.
    let tail = stmts.get(start + 6..)?;
    let (last, bindings) = tail.split_last()?;
    let mut decoded = BTreeMap::new();
    for statement in bindings {
        let Stmt::Local(l) = statement else {
            return None;
        };
        if !l.attrs.is_empty() || l.init.as_ref()?.diverge.is_some() {
            return None;
        }
        let Pat::Type(p) = &l.pat else { return None };
        let index = (0..3).find(|&i| {
            same(&p.ty, &field_type(i))
                && same(
                    &l.init.as_ref().unwrap().expr,
                    &extraction(&unpacked_name, i),
                )
        })?;
        match p.pat.as_ref() {
            Pat::Wild(_) => (),
            Pat::Ident(p) if p.mutability.is_none() && p.by_ref.is_none() && p.subpat.is_none() => {
                if decoded.insert(p.ident.to_string(), index).is_some() {
                    return None;
                }
            }
            _ => return None,
        }
    }
    let Stmt::Expr(value, None) = last else {
        return None;
    };
    let returned = (0..3)
        .find(|&i| same(value, &extraction(&unpacked_name, i)))
        .or_else(|| match value {
            Expr::Path(p) => decoded.get(&p.path.get_ident()?.to_string()).copied(),
            _ => None,
        })?;
    let syn::ReturnType::Type(_, result) = &f.sig.output else {
        return None;
    };
    if !same(result, &field_type(returned)) {
        return None;
    }
    Some(Candidate {
        start,
        get: get.clone(),
        decimal: names[0].clone(),
        returned,
    })
}
fn record(name: &syn::Ident, decimal: &str) -> Vec<syn::Item> {
    let decimal_name = syn::Ident::new(decimal, proc_macro2::Span::call_site());
    let decimal_literal = syn::LitStr::new(decimal, proc_macro2::Span::call_site());
    vec![
        syn::parse_quote! {
            /// Inferred storage record; field names and strict decoding are recovered from WASM.
            struct #name {
                #decimal_name: u32,
                name: soroban_sdk::String,
                symbol: soroban_sdk::String,
            }
        },
        syn::parse_quote! {
            impl soroban_sdk::TryFromVal<soroban_sdk::Env, soroban_sdk::Val> for #name {
                type Error = soroban_sdk::ConversionError;
                fn try_from_val(env: &soroban_sdk::Env, value: &soroban_sdk::Val) -> Result<Self, Self::Error> {
                    let map = soroban_sdk::Map::<soroban_sdk::Val, soroban_sdk::Val>::try_from_val(env, value)?;
                    let mut fields: [soroban_sdk::Val; 3] = [soroban_sdk::Val::from(soroban_sdk::Val::VOID); 3];
                    soroban_sdk::EnvBase::map_unpack_to_slice(
                        env, map.to_object(), &[#decimal_literal, "name", "symbol"], &mut fields,
                    ).unwrap();
                    Ok(Self {
                        #decimal_name: u32::try_from_val(env, &fields[0])?,
                        name: soroban_sdk::String::try_from_val(env, &fields[1])?,
                        symbol: soroban_sdk::String::try_from_val(env, &fields[2])?,
                    })
                }
            }
        },
    ]
}
pub(super) fn clean(tree: &mut syn::File) {
    struct Names(HashSet<String>);
    impl<'ast> Visit<'ast> for Names {
        fn visit_ident(&mut self, n: &'ast syn::Ident) {
            self.0.insert(n.to_string());
        }
    }
    let mut used = Names(HashSet::new());
    used.visit_file(tree);
    let mut records = BTreeMap::<String, syn::Ident>::new();
    for item in &mut tree.items {
        let syn::Item::Impl(i) = item else { continue };
        for item in &mut i.items {
            let syn::ImplItem::Fn(f) = item else { continue };
            let Some(c) = candidate(f) else { continue };
            let name = records.entry(c.decimal.clone()).or_insert_with(|| {
                let mut n = "RecoveredMetadata".to_string();
                let mut index = 2;
                while used.0.contains(&n) {
                    n = format!("RecoveredMetadata{index}");
                    index += 1;
                }
                used.0.insert(n.clone());
                syn::Ident::new(&n, proc_macro2::Span::call_site())
            });
            let mut get = c.get;
            get.turbofish.as_mut().unwrap().args[1] =
                syn::GenericArgument::Type(syn::parse_quote!(#name));
            let field = match c.returned {
                0 => c.decimal,
                1 => "name".into(),
                _ => "symbol".into(),
            };
            let field = syn::Ident::new(&field, proc_macro2::Span::call_site());
            let binding: Stmt = syn::parse_quote!(let metadata: #name = #get.unwrap(););
            let tail = Stmt::Expr(syn::parse_quote!(metadata.#field), None);
            f.block.stmts.splice(c.start.., [binding, tail]);
        }
    }
    for (decimal, name) in records {
        tree.items.extend(record(&name, &decimal));
    }
}
