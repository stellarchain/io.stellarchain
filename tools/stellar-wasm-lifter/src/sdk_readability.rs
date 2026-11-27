//! Narrow presentation rewrites over already recovered SDK code. Object wire
//! identities must survive; numeric decoding must never stand in for a raw Val.
use super::*;
#[path = "sdk_idioms.rs"]
mod idioms;

fn is_val(t: &syn::Type) -> bool {
    text(t) == "soroban_sdk :: Val"
}
fn raw_binding(s: &Stmt) -> Option<(&syn::Local, String)> {
    let (l, name) = local(s)?;
    let Pat::Type(p) = &l.pat else {
        return None;
    };
    if !is_val(&p.ty)
        || !l.attrs.is_empty()
        || l.init.as_ref()?.diverge.is_some()
        || !matches!(p.pat.as_ref(),Pat::Ident(p)if p.mutability.is_none() && p.by_ref.is_none())
    {
        return None;
    }
    Some((l, name))
}
fn conversion_guard(s: &Stmt, raw: &str) -> Option<syn::Type> {
    let Expr::If(branch) = expr(s)? else {
        return None;
    };
    if !branch.attrs.is_empty() || branch.else_branch.is_some() || !panic_block(&branch.then_branch)
    {
        return None;
    }
    let Expr::MethodCall(check) = branch.cond.as_ref() else {
        return None;
    };
    if check.method != "is_err" || !check.args.is_empty() {
        return None;
    }
    let Expr::Call(convert) = check.receiver.as_ref() else {
        return None;
    };
    let Expr::Path(function) = convert.func.as_ref() else {
        return None;
    };
    if function.path.segments.last()?.ident != "try_from_val" {
        return None;
    }
    let ty = if let Some(q) = &function.qself {
        *q.ty.clone()
    } else {
        let mut path = function.path.clone();
        path.segments.pop();
        path.segments.pop_punct();
        syn::Type::Path(syn::TypePath { qself: None, path })
    };
    let ty_code = text(&ty);
    let type_name = if ty_code == "()" {
        format!("<{ty_code}>")
    } else {
        ty_code
    };
    let expected: Expr = syn::parse_str(&format!("{type_name}::try_from_val(&env,&{raw})")).ok()?;
    same(&check.receiver, &expected).then_some(ty)
}
fn object_identity(t: &syn::Type) -> bool {
    let syn::Type::Path(p) = t else {
        return false;
    };
    p.qself.is_none()
        && p.path.segments.len() == 2
        && p.path.segments[0].ident == "soroban_sdk"
        && matches!(
            p.path.segments[1].ident.to_string().as_str(),
            "Address" | "Bytes" | "BytesN" | "String" | "Symbol"
        )
}

struct WireUses<'a> {
    raw: &'a str,
    target: &'a str,
    checked_conversion: &'a Expr,
    safe: bool,
}
impl VisitMut for WireUses<'_> {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        if same(e, self.checked_conversion) {
            let target: Expr = syn::parse_str(self.target).unwrap();
            // Each original conversion produced an owned SDK object. Cloning
            // the proved identical object preserves later uses of the binding.
            *e = syn::parse_quote!(#target.clone());
            return;
        }
        if let Expr::MethodCall(m) = e {
            if m.method == "into_val"
                && m.args.len() == 1
                && same(&m.args[0], &syn::parse_str::<Expr>("&env").unwrap())
                && matches!(m.receiver.as_ref(),Expr::Path(p)if p.path.is_ident(self.raw))
            {
                m.receiver = Box::new(syn::parse_str(self.target).unwrap());
                return;
            }
        }
        if matches!(e,Expr::Path(p)if p.path.is_ident(self.raw)) {
            self.safe = false;
        }
        visit_mut::visit_expr_mut(self, e);
    }
    fn visit_pat_ident_mut(&mut self, p: &mut syn::PatIdent) {
        if p.ident == self.raw || p.ident == self.target {
            self.safe = false;
        }
        visit_mut::visit_pat_ident_mut(self, p);
    }
    fn visit_macro_mut(&mut self, m: &mut syn::Macro) {
        fn mentions(tokens: proc_macro2::TokenStream, raw: &str, target: &str) -> bool {
            tokens.into_iter().any(|t| match t {
                proc_macro2::TokenTree::Ident(i) => i == raw || i == target,
                proc_macro2::TokenTree::Group(g) => mentions(g.stream(), raw, target),
                _ => false,
            })
        }
        if mentions(m.tokens.clone(), self.raw, self.target) {
            self.safe = false;
        }
    }
}

struct TypedObjects;
impl VisitMut for TypedObjects {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let mut i = 0;
        while i + 1 < b.stmts.len() {
            let replacement = (|| {
                let (raw_local, raw) = raw_binding(&b.stmts[i])?;
                let ty = conversion_guard(&b.stmts[i + 1], &raw)?;
                if !object_identity(&ty) {
                    return None;
                }
                let Expr::MethodCall(unwrap) = raw_local.init.as_ref()?.expr.as_ref() else {
                    return None;
                };
                if unwrap.method != "unwrap" || !unwrap.args.is_empty() {
                    return None;
                }
                let Expr::MethodCall(get) = unwrap.receiver.as_ref() else {
                    return None;
                };
                if get.method != "get"
                    || ![
                        "env.storage().instance()",
                        "env.storage().persistent()",
                        "env.storage().temporary()",
                    ]
                    .iter()
                    .any(|s| same(&get.receiver, &syn::parse_str::<Expr>(s).unwrap()))
                {
                    return None;
                }
                let mut consumed = 2;
                let mut target = raw.clone();
                if let Some((decoded, name)) = b.stmts.get(i + 2).and_then(local) {
                    if let Pat::Type(p) = &decoded.pat {
                        let expected: Expr = syn::parse_str(&format!(
                            "{}::try_from_val(&env,&{raw}).unwrap()",
                            text(&ty)
                        ))
                        .ok()?;
                        if decoded.attrs.is_empty()
                            && decoded.init.as_ref()?.diverge.is_none()
                            && same(&p.ty, &ty)
                            && same(&decoded.init.as_ref()?.expr, &expected)
                            && matches!(p.pat.as_ref(),Pat::Ident(p)if p.mutability.is_none()&&p.by_ref.is_none())
                        {
                            target = name;
                            consumed += 1;
                        }
                    }
                }
                let mut rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: b.stmts[i + consumed..].to_vec(),
                };
                let checked_conversion: Expr = syn::parse_str(&format!(
                    "{}::try_from_val(&env,&{raw}).unwrap()",
                    text(&ty)
                ))
                .ok()?;
                let mut uses = WireUses {
                    raw: &raw,
                    target: &target,
                    checked_conversion: &checked_conversion,
                    safe: true,
                };
                uses.visit_block_mut(&mut rest);
                if !uses.safe {
                    return None;
                }
                let mut get = get.clone();
                let args = get.turbofish.as_mut()?;
                if args.args.len() != 2
                    || !matches!(&args.args[1],syn::GenericArgument::Type(t)if is_val(t))
                {
                    return None;
                }
                args.args[1] = syn::GenericArgument::Type(ty.clone());
                // A sole checked extraction in tail position can return the
                // typed read directly. A semicolon still discards its value.
                if matches!(rest.stmts.as_slice(),[Stmt::Expr(Expr::MethodCall(m),None)]
                    if m.method=="clone" && m.args.is_empty() && matches!(m.receiver.as_ref(),Expr::Path(p)if p.path.is_ident(&target)))
                {
                    return Some(vec![Stmt::Expr(syn::parse_quote!(#get.unwrap()), None)]);
                }
                let name = syn::Ident::new(&target, proc_macro2::Span::call_site());
                let binding: Pat = if count_name_uses(&rest, &target) == 0 {
                    syn::parse_quote!(_)
                } else {
                    syn::parse_quote!(#name)
                };
                let mut statements = vec![syn::parse_quote!(let #binding: #ty = #get.unwrap();)];
                statements.extend(rest.stmts);
                Some(statements)
            })();
            if let Some(new) = replacement {
                b.stmts.splice(i.., new);
            }
            i += 1;
        }
    }
}

struct VoidCalls;
impl VisitMut for VoidCalls {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let mut i = 0;
        while i + 1 < b.stmts.len() {
            let replacement = (|| {
                let (l, raw) = raw_binding(&b.stmts[i])?;
                let ty = conversion_guard(&b.stmts[i + 1], &raw)?;
                if text(&ty) != "()" {
                    return None;
                }
                let Expr::MethodCall(call) = l.init.as_ref()?.expr.as_ref() else {
                    return None;
                };
                if call.method != "invoke_contract"
                    || !matches!(call.receiver.as_ref(),Expr::Path(p)if p.path.is_ident("env"))
                {
                    return None;
                }
                let rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: b.stmts[i + 2..].to_vec(),
                };
                if count_name_uses(&rest, &raw) != 0 {
                    return None;
                }
                let mut call = call.clone();
                call.turbofish = None;
                Some(syn::parse_quote!(let _: () = #call;))
            })();
            if let Some(new) = replacement {
                b.stmts.splice(i..i + 2, [new]);
            }
            i += 1;
        }
    }
}

struct Syntax;
impl VisitMut for Syntax {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        let (negative, literal) = match e {
            Expr::Lit(l) => (false, Some(l)),
            Expr::Unary(u) if matches!(u.op, syn::UnOp::Neg(_)) => match u.expr.as_mut() {
                Expr::Lit(l) => (true, Some(l)),
                _ => (false, None),
            },
            _ => (false, None),
        };
        if let Some(syn::ExprLit {
            lit: syn::Lit::Int(n),
            ..
        }) = literal
        {
            if let Ok(value) = n.base10_parse::<u128>() {
                let limit = match (n.suffix(), negative, value) {
                    ("i128", false, x) if x == i128::MAX as u128 => Some("i128::MAX"),
                    ("i128", true, x) if x == 1u128 << 127 => Some("i128::MIN"),
                    ("u128", false, u128::MAX) => Some("u128::MAX"),
                    ("u64", false, x) if x == u64::MAX as u128 => Some("u64::MAX"),
                    ("u32", false, x) if x == u32::MAX as u128 => Some("u32::MAX"),
                    ("i64", false, x) if x == i64::MAX as u128 => Some("i64::MAX"),
                    ("i64", true, x) if x == 1u128 << 63 => Some("i64::MIN"),
                    ("i32", false, x) if x == i32::MAX as u128 => Some("i32::MAX"),
                    ("i32", true, x) if x == 1u128 << 31 => Some("i32::MIN"),
                    _ => None,
                };
                if let Some(path) = limit {
                    *e = syn::parse_str(path).unwrap();
                    return;
                }
                if !negative
                    && value >= 10_000
                    && !n.to_string().starts_with("0x")
                    && !n.to_string().starts_with("0b")
                    && !n.to_string().starts_with("0o")
                {
                    let digits = value.to_string();
                    let mut grouped = String::new();
                    for (i, ch) in digits.chars().enumerate() {
                        if i > 0 && (digits.len() - i) % 3 == 0 {
                            grouped.push('_');
                        }
                        grouped.push(ch);
                    }
                    grouped.push_str(n.suffix());
                    *n = syn::LitInt::new(&grouped, n.span());
                }
            }
        }
        visit_mut::visit_expr_mut(self, e);
        if let Expr::Paren(p) = e {
            if p.attrs.is_empty()
                && matches!(
                    p.expr.as_ref(),
                    Expr::Path(_)
                        | Expr::Lit(_)
                        | Expr::MethodCall(_)
                        | Expr::Call(_)
                        | Expr::Macro(_)
                        | Expr::Field(_)
                        | Expr::Index(_)
                )
            {
                *e = *p.expr.clone();
            }
        }
    }
}

pub(super) fn clean(tree: &mut syn::File) {
    TypedObjects.visit_file_mut(tree);
    VoidCalls.visit_file_mut(tree);
    idioms::clean(tree);
    Syntax.visit_file_mut(tree);
    // Names, checked object types and expression grouping have now settled.
    // Rebuild the binding context rather than using pre-cleanup aliases.
    idioms::clean_comparisons(tree);
}
