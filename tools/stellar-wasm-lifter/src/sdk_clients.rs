//! Official SDK client spellings for exactly matched call ABIs. These are
//! interface adapters, not claims that a target is a verified token.
use super::*;
use std::collections::HashSet;
fn parse_ty(s: &str) -> syn::Type {
    syn::parse_str(s).unwrap()
}
pub(super) fn symbol(e: &Expr) -> Option<String> {
    match bare(e) {
        Expr::Reference(r) => symbol(&r.expr),
        Expr::Macro(m) if m.mac.path.segments.last()?.ident == "symbol_short" => {
            syn::parse2::<syn::LitStr>(m.mac.tokens.clone())
                .ok()
                .map(|s| s.value())
        }
        Expr::Call(c)
            if c.args.len() == 2
                && same(&c.args[0], &syn::parse_str::<Expr>("&env").unwrap())
                && matches!(c.func.as_ref(),Expr::Path(p)if text(p)=="soroban_sdk :: Symbol :: new") =>
        {
            if let Expr::Lit(syn::ExprLit {
                lit: syn::Lit::Str(s),
                ..
            }) = &c.args[1]
            {
                Some(s.value())
            } else {
                None
            }
        }
        _ => None,
    }
}
fn prototype(name: &str) -> Option<(&'static str, Vec<&'static str>, &'static str)> {
    let addr = "soroban_sdk::Address";
    Some(match name {
        "balance" => ("TokenClient", vec![addr], "i128"),
        "approve" => ("TokenClient", vec![addr, addr, "i128", "u32"], "()"),
        "transfer" => ("TokenClient", vec![addr, "recipient", "i128"], "()"),
        "transfer_from" => ("TokenClient", vec![addr, addr, addr, "i128"], "()"),
        "allowance" => ("TokenClient", vec![addr, addr], "i128"),
        "burn" => ("TokenClient", vec![addr, "i128"], "()"),
        "burn_from" => ("TokenClient", vec![addr, addr, "i128"], "()"),
        "decimals" => ("TokenClient", vec![], "u32"),
        "name" | "symbol" => ("TokenClient", vec![], "soroban_sdk::String"),
        "set_admin" => ("StellarAssetClient", vec![addr], "()"),
        "admin" => ("StellarAssetClient", vec![], addr),
        _ => return None,
    })
}
fn value_type(e: &Expr, ctx: &Context) -> Option<syn::Type> {
    let e = bare(e);
    if let Expr::Reference(r) = e {
        return value_type(&r.expr, ctx);
    }
    if let Some(t) = ctx.ty(e) {
        return Some(t.clone());
    }
    match e {
        Expr::Lit(syn::ExprLit {
            lit: syn::Lit::Int(n),
            ..
        }) if !n.suffix().is_empty() => syn::parse_str(n.suffix()).ok(),
        Expr::Path(p)
            if p.path.segments.len() == 2
                && matches!(p.path.segments[1].ident.to_string().as_str(), "MAX" | "MIN") =>
        {
            let t = parse_ty(&p.path.segments[0].ident.to_string());
            primitive(&t).then_some(t)
        }
        Expr::Unary(u) if matches!(u.op, syn::UnOp::Neg(_)) => value_type(&u.expr, ctx),
        Expr::MethodCall(m) if ctx.numeric(e) => value_type(&m.receiver, ctx),
        _ => None,
    }
}
pub(super) fn identifiers(tokens: proc_macro2::TokenStream, out: &mut HashSet<String>) {
    for t in tokens {
        match t {
            proc_macro2::TokenTree::Ident(i) => {
                out.insert(i.to_string());
            }
            proc_macro2::TokenTree::Group(g) => identifiers(g.stream(), out),
            _ => {}
        }
    }
}
pub(super) fn fresh(base: &str, used: &mut HashSet<String>) -> String {
    let mut s = base.to_owned();
    let mut n = 2;
    while used.contains(&s) {
        s = format!("{base}_{n}");
        n += 1;
    }
    used.insert(s.clone());
    s
}
struct Clients<'a> {
    ctx: &'a Context,
    used: &'a mut HashSet<String>,
    scopes: Vec<HashMap<String, String>>,
    symbols: Vec<HashMap<String, String>>,
    pending: Vec<Vec<Stmt>>,
}
impl Clients<'_> {
    fn call(&mut self, l: &syn::Local) -> Option<(Expr, bool)> {
        let Pat::Type(p) = &l.pat else {
            return None;
        };
        let Expr::MethodCall(call) = bare(&l.init.as_ref()?.expr) else {
            return None;
        };
        if call.method != "invoke_contract"
            || call.args.len() != 3
            || !matches!(call.receiver.as_ref(),Expr::Path(p)if p.path.is_ident("env"))
        {
            return None;
        }
        let Expr::Reference(target) = bare(&call.args[0]) else {
            return None;
        };
        if !matches!(bare(&target.expr), Expr::Path(_))
            || !self
                .ctx
                .ty(&target.expr)
                .is_some_and(|t| same(t, &parse_ty("soroban_sdk::Address")))
        {
            return None;
        }
        let name = symbol(&call.args[1]).or_else(|| {
            let Expr::Reference(r) = bare(&call.args[1]) else {
                return None;
            };
            let Expr::Path(p) = bare(&r.expr) else {
                return None;
            };
            let n = p.path.get_ident()?.to_string();
            self.symbols.iter().rev().find_map(|s| s.get(&n).cloned())
        })?;
        let (class, types, ret) = prototype(&name)?;
        if !same(&p.ty, &parse_ty(ret)) {
            return None;
        }
        let Expr::MethodCall(convert) = bare(&call.args[2]) else {
            return None;
        };
        if convert.method != "into_val"
            || convert.args.len() != 1
            || !same(&convert.args[0], &syn::parse_str::<Expr>("&env").unwrap())
        {
            return None;
        }
        let Expr::Tuple(args) = bare(&convert.receiver) else {
            return None;
        };
        if args.elems.len() != types.len() {
            return None;
        }
        let mut references = Vec::<Expr>::new();
        for (value, expected) in args.elems.iter().zip(types) {
            let actual = value_type(value, self.ctx)?;
            let raw = if let Expr::Reference(r) = bare(value) {
                bare(&r.expr)
            } else {
                bare(value)
            };
            if self.ctx.atom(raw).is_none() {
                return None;
            }
            let reference: Expr = if matches!(bare(value), Expr::Reference(_)) {
                value.clone()
            } else {
                syn::parse_quote!(&#value)
            };
            if expected == "recipient" {
                if same(&actual, &parse_ty("soroban_sdk::Address")) {
                    references
                        .push(syn::parse_quote!(&soroban_sdk::MuxedAddress::from(#reference)));
                } else if same(&actual, &parse_ty("soroban_sdk::MuxedAddress")) {
                    references.push(reference);
                } else {
                    return None;
                }
            } else if same(&actual, &parse_ty(expected)) {
                references.push(reference);
            } else {
                return None;
            }
        }
        let key = format!("{class}:{}", text(&target.expr));
        let client = if let Some(n) = self.scopes.iter().rev().find_map(|s| s.get(&key)).cloned() {
            n
        } else {
            let n = fresh(
                if class == "TokenClient" {
                    "token_client"
                } else {
                    "asset_client"
                },
                self.used,
            );
            let id = syn::Ident::new(&n, proc_macro2::Span::call_site());
            let ctor: Expr = syn::parse_str(&format!("soroban_sdk::token::{class}::new")).unwrap();
            let target = &call.args[0];
            self.pending
                .last_mut()?
                .push(syn::parse_quote!(let #id = #ctor(&env,#target);));
            self.scopes.last_mut()?.insert(key, n.clone());
            n
        };
        let id = syn::Ident::new(&client, proc_macro2::Span::call_site());
        let method = syn::Ident::new(&name, proc_macro2::Span::call_site());
        let result: Expr = syn::parse_quote!(#id.#method(#(#references),*));
        Some((
            result,
            ret == "()" && matches!(p.pat.as_ref(), Pat::Wild(_)),
        ))
    }
}
impl VisitMut for Clients<'_> {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        self.scopes.push(HashMap::new());
        self.symbols.push(HashMap::new());
        let mut out = Vec::new();
        for mut s in std::mem::take(&mut b.stmts) {
            self.pending.push(Vec::new());
            self.visit_stmt_mut(&mut s);
            out.extend(self.pending.pop().unwrap());
            out.push(s);
        }
        b.stmts = out;
        self.scopes.pop();
        self.symbols.pop();
    }
    fn visit_stmt_mut(&mut self, s: &mut Stmt) {
        if let Stmt::Local(l) = s {
            if let Some((e, unit)) = self.call(l) {
                if unit {
                    *s = Stmt::Expr(e, Some(Default::default()));
                } else if let Stmt::Local(l) = s {
                    l.init.as_mut().unwrap().expr = Box::new(e);
                }
            } else if let Some((l, n)) = local(s) {
                if self
                    .ctx
                    .types
                    .get(&n)
                    .is_some_and(|t| same(t, &parse_ty("soroban_sdk::Symbol")))
                {
                    if let Some(name) = l.init.as_ref().and_then(|i| symbol(&i.expr)) {
                        self.symbols.last_mut().unwrap().insert(n, name);
                    }
                }
            }
        }
        visit_mut::visit_stmt_mut(self, s);
    }
}
struct Symbols;
impl VisitMut for Symbols {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let mut i = 0;
        while i < b.stmts.len() {
            let action = (|| {
                let (l, n) = local(&b.stmts[i])?;
                let Pat::Type(t) = &l.pat else {
                    return None;
                };
                if !same(&t.ty, &parse_ty("soroban_sdk::Symbol")) {
                    return None;
                }
                let init = l.init.as_ref()?.expr.as_ref();
                let name = symbol(init)?;
                let rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: b.stmts[i + 1..].to_vec(),
                };
                let uses = count_name_uses(&rest, &n);
                if uses == 0 && prototype(&name).is_some() {
                    return Some(None);
                }
                if uses != 1 || i + 1 >= b.stmts.len() {
                    return None;
                }
                let mut next = b.stmts[i + 1].clone();
                let call = invoke_mut(&mut next)?;
                if !call_ref(&call.args[0])
                    || !matches!(bare(&call.args[1]),Expr::Reference(r)if matches!(bare(&r.expr),Expr::Path(p)if p.path.is_ident(&n)))
                {
                    return None;
                }
                call.args[1] = syn::parse_quote!(&#init);
                Some(Some(next))
            })();
            match action {
                Some(Some(next)) => {
                    b.stmts.splice(i..i + 2, [next]);
                }
                Some(None) => {
                    b.stmts.remove(i);
                }
                None => i += 1,
            }
        }
    }
}
pub(super) struct Rename<'a> {
    pub(super) old: &'a str,
    pub(super) new: &'a str,
}
impl VisitMut for Rename<'_> {
    fn visit_expr_path_mut(&mut self, p: &mut syn::ExprPath) {
        if p.path.is_ident(self.old) {
            p.path = syn::parse_str(self.new).unwrap();
        }
    }
    fn visit_pat_ident_mut(&mut self, p: &mut syn::PatIdent) {
        if p.ident == self.old {
            p.ident = syn::Ident::new(self.new, p.ident.span());
        }
    }
    fn visit_field_value_mut(&mut self, f: &mut syn::FieldValue) {
        if f.colon_token.is_none() && matches!(&f.expr,Expr::Path(p)if p.path.is_ident(self.old)) {
            f.colon_token = Some(Default::default());
        }
        visit_mut::visit_field_value_mut(self, f);
    }
}
pub(super) fn macro_use(b: &syn::Block, n: &str) -> bool {
    struct Check<'a> {
        n: &'a str,
        found: bool,
    }
    impl<'ast> Visit<'ast> for Check<'_> {
        fn visit_macro(&mut self, m: &'ast syn::Macro) {
            let mut names = HashSet::new();
            identifiers(m.tokens.clone(), &mut names);
            self.found |= names.contains(self.n);
        }
    }
    let mut c = Check { n, found: false };
    c.visit_block(b);
    c.found
}
struct Names<'a> {
    ctx: &'a Context,
    used: &'a mut HashSet<String>,
}
impl VisitMut for Names<'_> {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let mut auth = Vec::new();
        for pair in b.stmts.windows(2) {
            if let Some((l, n)) = local(&pair[0]) {
                if n == "address"
                    && self
                        .ctx
                        .types
                        .get(&n)
                        .is_some_and(|t| same(t, &parse_ty("soroban_sdk::Address")))
                    && matches!(expr(&pair[1]),Some(Expr::MethodCall(m))if m.method=="require_auth"&&m.args.is_empty()&&matches!(bare(&m.receiver),Expr::Path(p)if p.path.is_ident(&n)))
                    && l.init.is_some()
                {
                    auth.push(n);
                }
            }
        }
        for n in auth {
            if !macro_use(b, &n) {
                let new = fresh("authorizer", self.used);
                Rename { old: &n, new: &new }.visit_block_mut(b);
            }
        }
        let balances = b
            .stmts
            .iter()
            .enumerate()
            .filter_map(|(i, s)| {
                let (l, n) = local(s)?;
                if !self.ctx.types.get(&n).is_some_and(|t| text(t) == "i128") {
                    return None;
                }
                let e = l.init.as_ref()?.expr.as_ref();
                matches!(e,Expr::MethodCall(m)if m.method=="balance").then_some((i, n, e.clone()))
            })
            .collect::<Vec<_>>();
        if balances.len() == 2
            && balances[0].1 == "balance"
            && balances[1].1 == "balance_2"
            && same(&balances[0].2, &balances[1].2)
            && !macro_use(b, "balance")
            && !macro_use(b, "balance_2")
        {
            for (old, base) in [
                ("balance", "balance_before"),
                ("balance_2", "balance_after"),
            ] {
                let new = fresh(base, self.used);
                Rename { old, new: &new }.visit_block_mut(b);
            }
        }
    }
}
pub(super) fn clean(ctx: &Context, sig: &syn::Signature, b: &mut syn::Block) {
    let mut used = HashSet::new();
    identifiers(sig.to_token_stream(), &mut used);
    identifiers(b.to_token_stream(), &mut used);
    Clients {
        ctx,
        used: &mut used,
        scopes: Vec::new(),
        symbols: Vec::new(),
        pending: Vec::new(),
    }
    .visit_block_mut(b);
    Symbols.visit_block_mut(b);
    Names {
        ctx,
        used: &mut used,
    }
    .visit_block_mut(b);
}
