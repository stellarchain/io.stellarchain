//! Names come from actual storage-key literals/variants. Public names, wire
//! types, key construction and evaluation order are preserved.
use super::clients::{fresh, identifiers, macro_use, symbol, Rename};
use super::*;
use std::collections::{HashMap, HashSet};

fn generated(name: &str) -> bool {
    let base = name
        .rsplit_once('_')
        .filter(|(_, n)| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
        .map_or(name, |(b, _)| b);
    matches!(
        base,
        "key"
            | "values"
            | "text"
            | "stored"
            | "count"
            | "address"
            | "exists"
            | "authorizer"
            | "decoded"
    )
}
fn snake(value: &str) -> Option<String> {
    let chars = value.chars().collect::<Vec<_>>();
    if !chars.first()?.is_ascii_alphabetic()
        || !chars.iter().all(|c| c.is_ascii_alphanumeric() || *c == '_')
    {
        return None;
    }
    let mut s = String::new();
    for (i, c) in chars.iter().enumerate() {
        if c.is_ascii_uppercase()
            && i > 0
            && chars[i - 1] != '_'
            && (chars[i - 1].is_ascii_lowercase()
                || chars[i - 1].is_ascii_digit()
                || chars.get(i + 1).is_some_and(|c| c.is_ascii_lowercase()))
        {
            s.push('_');
        }
        s.push(c.to_ascii_lowercase());
    }
    (s.len() > 1 && s.len() <= 64).then_some(s)
}
fn storage(receiver: &Expr) -> bool {
    let Expr::MethodCall(scope) = bare(receiver) else {
        return false;
    };
    if !scope.args.is_empty()
        || !matches!(
            scope.method.to_string().as_str(),
            "instance" | "persistent" | "temporary"
        )
    {
        return false;
    }
    let Expr::MethodCall(s) = bare(&scope.receiver) else {
        return false;
    };
    s.method == "storage"
        && s.args.is_empty()
        && matches!(bare(&s.receiver),Expr::Path(p)if p.path.is_ident("env"))
}
fn peel(e: &Expr) -> &Expr {
    match bare(e) {
        Expr::Reference(r) => peel(&r.expr),
        Expr::MethodCall(m) if m.method == "clone" && m.args.is_empty() => peel(&m.receiver),
        e => e,
    }
}
fn key(
    e: &Expr,
    symbols: &HashMap<String, String>,
    keys: &HashMap<String, String>,
) -> Option<String> {
    let e = peel(e);
    if let Some(n) = symbol(e).and_then(|s| snake(&s)) {
        return Some(n);
    }
    match e {
        Expr::Path(p) if p.path.segments.len() == 1 => {
            let n = p.path.get_ident()?.to_string();
            keys.get(&n).or_else(|| symbols.get(&n)).cloned()
        }
        Expr::Path(p) if p.path.segments.len() == 2 && p.path.segments[0].ident == "DataKey" => {
            snake(&p.path.segments[1].ident.to_string())
        }
        Expr::Tuple(t) if t.elems.len() == 1 => key(&t.elems[0], symbols, keys),
        Expr::Call(c) if matches!(c.func.as_ref(),Expr::Path(p)if p.path.segments.len()==2 && p.path.segments[0].ident=="DataKey") =>
        {
            let Expr::Path(p) = c.func.as_ref() else {
                return None;
            };
            snake(&p.path.segments[1].ident.to_string())
        }
        Expr::Call(c)
            if c.args.len() == 2
                && matches!(c.func.as_ref(),Expr::Path(p)if text(p)=="soroban_sdk :: Vec :: from_array") =>
        {
            let Expr::Array(a) = bare(&c.args[1]) else {
                return None;
            };
            if a.elems.len() != 1 {
                return None;
            }
            key(&a.elems[0], symbols, keys)
        }
        _ => None,
    }
}
fn read(e: &Expr) -> Option<&syn::ExprMethodCall> {
    let Expr::MethodCall(m) = bare(e) else {
        return None;
    };
    if matches!(m.method.to_string().as_str(), "unwrap" | "unwrap_or") {
        return read(&m.receiver);
    }
    (matches!(m.method.to_string().as_str(), "get" | "has")
        && m.args.len() == 1
        && storage(&m.receiver))
    .then_some(m)
}
#[derive(Default)]
struct Locals {
    bindings: HashMap<String, (usize, bool)>,
    locals: Vec<(String, syn::Local)>,
    storage_keys: Vec<Expr>,
}
impl<'ast> Visit<'ast> for Locals {
    fn visit_pat_ident(&mut self, p: &'ast syn::PatIdent) {
        let v = self.bindings.entry(p.ident.to_string()).or_default();
        v.0 += 1;
        v.1 |= p.mutability.is_some() || p.by_ref.is_some();
        visit::visit_pat_ident(self, p);
    }
    fn visit_local(&mut self, l: &'ast syn::Local) {
        if let Some((_, n)) = local(&Stmt::Local(l.clone())) {
            self.locals.push((n, l.clone()));
        }
        visit::visit_local(self, l);
    }
    fn visit_expr_method_call(&mut self, m: &'ast syn::ExprMethodCall) {
        if storage(&m.receiver)
            && matches!(
                m.method.to_string().as_str(),
                "get" | "set" | "has" | "remove" | "extend_ttl"
            )
        {
            if let Some(k) = m.args.first() {
                self.storage_keys.push(k.clone());
            }
        }
        visit::visit_expr_method_call(self, m);
    }
}
struct ExplicitFields;
impl VisitMut for ExplicitFields {
    fn visit_field_value_mut(&mut self, f: &mut syn::FieldValue) {
        f.colon_token.get_or_insert_with(Default::default);
        visit_mut::visit_field_value_mut(self, f);
    }
}
fn fields(mut b: syn::Block) -> String {
    ExplicitFields.visit_block_mut(&mut b);
    text(&b)
}
fn names(sig: &syn::Signature, body: &mut syn::Block) {
    let mut info = Locals::default();
    info.visit_signature(sig);
    info.visit_block(body);
    let eligible = |n: &str| info.bindings.get(n) == Some(&(1, false));
    let incoming_addresses = sig
        .inputs
        .iter()
        .filter_map(|input| {
            let syn::FnArg::Typed(input) = input else {
                return None;
            };
            let Pat::Ident(name) = input.pat.as_ref() else {
                return None;
            };
            (text(&input.ty) == "soroban_sdk :: Address").then(|| name.ident.to_string())
        })
        .collect::<HashSet<_>>();
    let mut symbols = HashMap::new();
    let mut keys = HashMap::new();
    for (n, l) in &info.locals {
        if eligible(n) {
            if let Some(v) = l
                .init
                .as_ref()
                .and_then(|i| symbol(&i.expr))
                .and_then(|s| snake(&s))
            {
                symbols.insert(n.clone(), v);
            }
        }
    }
    for (n, l) in &info.locals {
        if eligible(n) && !symbols.contains_key(n) {
            if let Some(k) = l.init.as_ref().and_then(|i| key(&i.expr, &symbols, &keys)) {
                keys.insert(n.clone(), k);
            }
        }
    }
    fn references(e: &Expr) -> Vec<String> {
        struct References(Vec<String>);
        impl<'ast> Visit<'ast> for References {
            fn visit_expr_path(&mut self, p: &'ast syn::ExprPath) {
                if let Some(n) = p.path.get_ident() {
                    self.0.push(n.to_string());
                }
                visit::visit_expr_path(self, p);
            }
        }
        let mut r = References(Vec::new());
        r.visit_expr(e);
        r.0
    }
    let mut queue = info
        .storage_keys
        .iter()
        .flat_map(references)
        .collect::<Vec<_>>();
    let mut observed = HashSet::new();
    while let Some(n) = queue.pop() {
        if !observed.insert(n.clone()) {
            continue;
        }
        if let Some((_, l)) = info.locals.iter().find(|(name, _)| name == &n) {
            if let Some(init) = &l.init {
                queue.extend(references(&init.expr));
            }
        }
    }
    let mut used = HashSet::new();
    identifiers(sig.to_token_stream(), &mut used);
    identifiers(body.to_token_stream(), &mut used);
    let mut plans = Vec::new();
    for (n, l) in &info.locals {
        if !eligible(n) || !generated(n) || macro_use(body, n) {
            continue;
        }
        let role = if let Some(k) = keys.get(n).filter(|_| observed.contains(n)) {
            Some(format!("{k}_key"))
        } else if let Some(k) = symbols.get(n).filter(|_| observed.contains(n)) {
            Some(format!("{k}_symbol"))
        } else if let Some(call) = l.init.as_ref().and_then(|i| read(&i.expr)) {
            key(&call.args[0], &symbols, &keys).map(|k| {
                if call.method == "has" {
                    format!("has_{k}")
                } else if matches!(&l.pat,Pat::Type(t)if text(&t.ty)=="soroban_sdk :: Val") {
                    format!("{k}_value")
                } else if matches!(&l.pat,Pat::Type(t)if text(&t.ty)=="soroban_sdk :: Address")
                    && (incoming_addresses.contains(&k)
                        || incoming_addresses.contains(&format!("new_{k}")))
                {
                    format!("stored_{k}")
                } else {
                    k
                }
            })
        } else {
            None
        };
        if let Some(role) = role.filter(|r| r != n && syn::parse_str::<syn::Ident>(r).is_ok()) {
            plans.push((n.clone(), fresh(&role, &mut used)));
        }
    }
    if plans.is_empty() {
        return;
    }
    let before = body.clone();
    for (old, new) in &plans {
        Rename { old, new }.visit_block_mut(body);
    }
    // Verify alpha-equivalence, including struct shorthand expansion. No other
    // syntax, names outside these bindings or literal values may change.
    let mut restored = body.clone();
    for (old, new) in plans.iter().rev() {
        Rename { old: new, new: old }.visit_block_mut(&mut restored);
    }
    if fields(before.clone()) != fields(restored) {
        *body = before;
    }
}
struct Booleans<'a>(&'a Context);

struct StaticSymbols<'a> {
    ctx: &'a Context,
    uses: &'a syn::Block,
}
impl VisitMut for StaticSymbols<'_> {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let mut i = 0;
        while i + 1 < b.stmts.len() {
            let next = (|| {
                let (symbol_local, n) = local(&b.stmts[i])?;
                if self
                    .ctx
                    .types
                    .get(&n)
                    .is_none_or(|t| text(t) != "soroban_sdk :: Symbol")
                    || count_name_uses(self.uses, &n) != 1
                    || macro_use(self.uses, &n)
                {
                    return None;
                }
                let init = symbol_local.init.as_ref()?.expr.as_ref();
                if !symbol_local.attrs.is_empty() || symbol_local.init.as_ref()?.diverge.is_some() {
                    return None;
                }
                symbol(init)?;
                let (vector, _) = local(&b.stmts[i + 1])?;
                if !vector.attrs.is_empty()
                    || !matches!(&vector.pat,Pat::Type(t)if text(&t.ty)=="soroban_sdk :: Vec < soroban_sdk :: Symbol >")
                {
                    return None;
                }
                let mut vector = vector.clone();
                let Expr::Call(c) = vector.init.as_mut()?.expr.as_mut() else {
                    return None;
                };
                if !matches!(c.func.as_ref(),Expr::Path(p)if text(p)=="soroban_sdk :: Vec :: from_array")
                    || c.args.len() != 2
                    || !same(&c.args[0], &syn::parse_str::<Expr>("&env").unwrap())
                {
                    return None;
                }
                let Expr::Array(a) = &mut c.args[1] else {
                    return None;
                };
                let owned = match a.elems.first().map(bare) {
                    Some(Expr::Path(p)) => p.path.is_ident(&n),
                    Some(Expr::MethodCall(m)) if m.method == "clone" && m.args.is_empty() => {
                        matches!(bare(&m.receiver),Expr::Path(p)if p.path.is_ident(&n))
                    }
                    _ => false,
                };
                if a.elems.len() != 1 || !owned {
                    return None;
                }
                a.elems[0] = init.clone();
                Some(Stmt::Local(vector))
            })();
            if let Some(next) = next {
                b.stmts.splice(i..i + 2, [next]);
            } else {
                i += 1;
            }
        }
    }
}
impl Booleans<'_> {
    fn boolean(&self, e: &Expr) -> bool {
        match bare(e) {
            Expr::Lit(syn::ExprLit {
                lit: syn::Lit::Bool(_),
                ..
            }) => true,
            Expr::Binary(b) => matches!(
                b.op,
                syn::BinOp::Eq(_)
                    | syn::BinOp::Ne(_)
                    | syn::BinOp::Lt(_)
                    | syn::BinOp::Le(_)
                    | syn::BinOp::Gt(_)
                    | syn::BinOp::Ge(_)
                    | syn::BinOp::And(_)
                    | syn::BinOp::Or(_)
            ),
            e => self.0.ty(e).is_some_and(|t| text(t) == "bool"),
        }
    }
}
impl VisitMut for Booleans<'_> {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        visit_mut::visit_expr_mut(self, e);
        let Expr::Unary(u) = bare(e) else {
            return;
        };
        if !matches!(u.op, syn::UnOp::Not(_)) {
            return;
        }
        if let Expr::Unary(inner) = bare(&u.expr) {
            if matches!(inner.op, syn::UnOp::Not(_)) && self.boolean(&inner.expr) {
                *e = (*inner.expr).clone();
            }
            return;
        }
        let Expr::Binary(b) = bare(&u.expr) else {
            return;
        };
        if !self.0.numeric(&b.left) || !self.0.numeric(&b.right) {
            return;
        }
        let mut b = b.clone();
        b.op = match b.op {
            syn::BinOp::Eq(_) => syn::parse_quote!(!=),
            syn::BinOp::Ne(_) => syn::parse_quote!(==),
            syn::BinOp::Lt(_) => syn::parse_quote!(>=),
            syn::BinOp::Le(_) => syn::parse_quote!(>),
            syn::BinOp::Gt(_) => syn::parse_quote!(<=),
            syn::BinOp::Ge(_) => syn::parse_quote!(<),
            _ => return,
        };
        *e = Expr::Binary(b);
    }
}
pub(super) fn clean(sig: &syn::Signature, body: &mut syn::Block) {
    let ctx = Context::new(sig, body);
    if ctx
        .types
        .values()
        .any(|t| text(t) == "soroban_sdk :: Symbol")
    {
        let original = body.clone();
        StaticSymbols {
            ctx: &ctx,
            uses: &original,
        }
        .visit_block_mut(body);
    }
    Booleans(&ctx).visit_block_mut(body);
    names(sig, body);
}
