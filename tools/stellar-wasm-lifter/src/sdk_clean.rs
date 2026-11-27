//! Conservative presentation rewrites over our already recovered SDK source.
//! Every rewrite requires the complete guard/data-flow shape; no source lookup.
#[path = "sdk_layout.rs"]
mod layout;
#[path = "sdk_numeric.rs"]
mod numeric;
#[path = "sdk_readability.rs"]
mod readability;
#[path = "sdk_records.rs"]
mod records;
use quote::ToTokens;
use syn::{
    visit::{self, Visit},
    visit_mut::{self, VisitMut},
    Expr, Pat, Stmt,
};

fn text(value: &impl ToTokens) -> String {
    value.to_token_stream().to_string()
}
fn same(a: &impl ToTokens, b: &impl ToTokens) -> bool {
    text(a) == text(b)
}
fn local(stmt: &Stmt) -> Option<(&syn::Local, String)> {
    let Stmt::Local(local) = stmt else {
        return None;
    };
    let pat = match &local.pat {
        Pat::Type(p) => p.pat.as_ref(),
        p => p,
    };
    let Pat::Ident(name) = pat else {
        return None;
    };
    Some((local, name.ident.to_string()))
}
fn expr(stmt: &Stmt) -> Option<&Expr> {
    if let Stmt::Expr(e, _) = stmt {
        Some(e)
    } else {
        None
    }
}
fn panic_block(block: &syn::Block) -> bool {
    if block.stmts.len() != 1 {
        return false;
    }
    match &block.stmts[0] {
        Stmt::Expr(Expr::Macro(m), _) => m.mac.path.is_ident("panic") && m.mac.tokens.is_empty(),
        Stmt::Macro(m) => m.mac.path.is_ident("panic") && m.mac.tokens.is_empty(),
        _ => false,
    }
}
fn else_block(branch: &syn::ExprIf) -> Option<&syn::Block> {
    let (_, other) = branch.else_branch.as_ref()?;
    if let Expr::Block(b) = other.as_ref() {
        Some(&b.block)
    } else {
        None
    }
}
fn count_name_uses(block: &syn::Block, name: &str) -> usize {
    struct Counter<'a> {
        name: &'a str,
        n: usize,
    }
    impl<'a, 'ast> Visit<'ast> for Counter<'a> {
        fn visit_expr_path(&mut self, p: &'ast syn::ExprPath) {
            if p.path.is_ident(self.name) {
                self.n += 1;
            }
            visit::visit_expr_path(self, p);
        }
        fn visit_macro(&mut self, m: &'ast syn::Macro) {
            fn count(tokens: proc_macro2::TokenStream, name: &str) -> usize {
                tokens
                    .into_iter()
                    .map(|t| match t {
                        proc_macro2::TokenTree::Ident(i) => usize::from(i == name),
                        proc_macro2::TokenTree::Group(g) => count(g.stream(), name),
                        _ => 0,
                    })
                    .sum()
            }
            self.n += count(m.tokens.clone(), self.name);
        }
    }
    let mut counter = Counter { name, n: 0 };
    counter.visit_block(block);
    counter.n
}

struct TypedStorage;
impl VisitMut for TypedStorage {
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        let mut i = 0;
        while i + 1 < block.stmts.len() {
            let replacement = (|| {
                let (stored, raw) = local(&block.stmts[i])?;
                let Expr::MethodCall(unwrap) = stored.init.as_ref()?.expr.as_ref() else {
                    return None;
                };
                if unwrap.method != "unwrap" || !unwrap.args.is_empty() {
                    return None;
                }
                let Expr::MethodCall(get) = unwrap.receiver.as_ref() else {
                    return None;
                };
                if get.method != "get" {
                    return None;
                }
                let Expr::If(branch) = expr(&block.stmts[i + 1])? else {
                    return None;
                };
                let Expr::MethodCall(check) = branch.cond.as_ref() else {
                    return None;
                };
                let valid_when = match check.method.to_string().as_str() {
                    "is_err" => false,
                    "is_ok" => true,
                    _ => return None,
                };
                let remaining = if valid_when {
                    if !panic_block(else_block(branch)?) {
                        return None;
                    }
                    &branch.then_branch
                } else {
                    if !panic_block(&branch.then_branch) {
                        return None;
                    }
                    else_block(branch)?
                };
                let (count, _) = local(remaining.stmts.first()?)?;
                let Pat::Type(typed) = &count.pat else {
                    return None;
                };
                let target = &typed.ty;
                let expected: Expr =
                    syn::parse_str(&format!("{}::try_from_val(&env,&{raw})", text(target))).ok()?;
                if !same(&check.receiver, &expected) {
                    return None;
                }
                let converted: Expr = syn::parse_quote!(#expected.unwrap());
                if !same(&count.init.as_ref()?.expr, &converted)
                    || count_name_uses(remaining, &raw) != 1
                {
                    return None;
                }
                // The raw value must not escape this exact conversion pair.
                let rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: block.stmts[i + 2..].to_vec(),
                };
                if count_name_uses(&rest, &raw) != 0 {
                    return None;
                }
                let mut get = get.clone();
                let args = get.turbofish.as_mut()?;
                if args.args.len() != 2 || text(&args.args[1]) != "soroban_sdk :: Val" {
                    return None;
                }
                args.args[1] = syn::GenericArgument::Type(*target.clone());
                let mut count = count.clone();
                count.init.as_mut()?.expr = Box::new(syn::parse_quote!((#get).unwrap()));
                // Avoid redundant grouping between a receiver and method call.
                let init = count.init.as_mut()?;
                if let Expr::MethodCall(m) = init.expr.as_mut() {
                    m.receiver = Box::new(Expr::MethodCall(get));
                }
                let mut statements = vec![Stmt::Local(count)];
                statements.extend_from_slice(&remaining.stmts[1..]);
                Some(statements)
            })();
            if let Some(replacement) = replacement {
                block.stmts.splice(i..=i + 1, replacement);
            } else {
                i += 1;
            }
        }
        visit_mut::visit_block_mut(self, block);
    }
}

struct InlineCondition;
impl VisitMut for InlineCondition {
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        let mut i = 0;
        while i + 1 < block.stmts.len() {
            let replacement = (|| {
                let (binding, name) = local(&block.stmts[i])?;
                let Expr::If(branch) = expr(&block.stmts[i + 1])? else {
                    return None;
                };
                if !matches!(branch.cond.as_ref(),Expr::Path(p)if p.path.is_ident(&name)) {
                    return None;
                }
                let rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: block.stmts[i + 1..].to_vec(),
                };
                if count_name_uses(&rest, &name) != 1 {
                    return None;
                }
                let mut branch = branch.clone();
                branch.cond = binding.init.as_ref()?.expr.clone();
                Some(Stmt::Expr(Expr::If(branch), None))
            })();
            if let Some(replacement) = replacement {
                block.stmts.splice(i..=i + 1, [replacement]);
            } else {
                i += 1;
            }
        }
        visit_mut::visit_block_mut(self, block);
    }
}

#[derive(Clone, Copy)]
struct Constant {
    n: u64,
    unsigned: bool,
    bits: u32,
}
fn constant(e: &Expr) -> Option<Constant> {
    match e {
        Expr::Paren(p) => constant(&p.expr),
        Expr::Lit(l) => {
            if let syn::Lit::Int(n) = &l.lit {
                Some(Constant {
                    n: n.base10_parse().ok()?,
                    unsigned: n.suffix().starts_with('u'),
                    bits: if n.suffix().ends_with("32") { 32 } else { 64 },
                })
            } else {
                None
            }
        }
        Expr::Cast(c) => {
            let a = constant(&c.expr)?;
            let ty = text(&c.ty);
            let bits = if ty.ends_with("32") {
                32
            } else if ty.ends_with("64") {
                64
            } else {
                return None;
            };
            Some(Constant {
                n: if bits == 32 {
                    a.n & 0xffff_ffff
                } else if a.bits == 32 && !a.unsigned {
                    a.n as i32 as i64 as u64
                } else {
                    a.n
                },
                unsigned: ty.starts_with('u'),
                bits,
            })
        }
        Expr::MethodCall(c) if c.args.len() == 1 => {
            let a = constant(&c.receiver)?;
            let b = constant(&c.args[0])?;
            let n = match c.method.to_string().as_str() {
                "wrapping_add" => a.n.wrapping_add(b.n),
                "wrapping_sub" => a.n.wrapping_sub(b.n),
                "wrapping_mul" => a.n.wrapping_mul(b.n),
                _ => return None,
            };
            Some(Constant {
                n: if a.bits == 32 { n & 0xffff_ffff } else { n },
                ..a
            })
        }
        _ => None,
    }
}
fn constant_expr(c: Constant) -> Expr {
    syn::parse_str(&format!(
        "{}{}{}",
        if c.unsigned {
            c.n as i128
        } else if c.bits == 32 {
            c.n as i32 as i128
        } else {
            c.n as i64 as i128
        },
        if c.unsigned { 'u' } else { 'i' },
        c.bits
    ))
    .unwrap()
}
struct Substitute<'a> {
    name: &'a str,
    value: Expr,
}
impl VisitMut for Substitute<'_> {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        if matches!(e,Expr::Path(p)if p.path.is_ident(self.name)) {
            *e = self.value.clone();
        } else {
            visit_mut::visit_expr_mut(self, e);
        }
    }
}
struct FoldConstants;
impl VisitMut for FoldConstants {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        visit_mut::visit_expr_mut(self, e);
        if let Expr::MethodCall(call) = e {
            if call.method == "wrapping_add"
                && call.args.len() == 1
                && constant(&call.receiver).is_some_and(|c| c.n == 0 && c.unsigned && c.bits == 32)
            {
                *e = call.args[0].clone();
                return;
            }
        }
        fn pure(e: &Expr) -> bool {
            match e {
                Expr::Path(_) | Expr::Lit(_) => true,
                Expr::Paren(p) => pure(&p.expr),
                Expr::Cast(c) => pure(&c.expr),
                Expr::MethodCall(c)
                    if matches!(
                        c.method.to_string().as_str(),
                        "wrapping_add" | "wrapping_sub" | "wrapping_mul"
                    ) =>
                {
                    pure(&c.receiver) && c.args.iter().all(pure)
                }
                _ => false,
            }
        }
        if let Expr::Binary(test) = e {
            if text(&test.op) == "<"
                && pure(&test.left)
                && constant(&test.right).is_some_and(|c| c.n == 0 && c.unsigned && c.bits == 32)
            {
                *e = syn::parse_quote!(false);
                return;
            }
        }
        if let Some(c) = constant(e) {
            *e = constant_expr(c);
            return;
        }
        if let Expr::Binary(binary) = e {
            if let (Some(a), Some(b)) = (constant(&binary.left), constant(&binary.right)) {
                let signed = |v: Constant| {
                    if v.unsigned {
                        v.n as i128
                    } else if v.bits == 32 {
                        v.n as i32 as i128
                    } else {
                        v.n as i64 as i128
                    }
                };
                let (a, b) = (signed(a), signed(b));
                let v = match text(&binary.op).as_str() {
                    "==" => a == b,
                    "!=" => a != b,
                    "<" => a < b,
                    "<=" => a <= b,
                    ">" => a > b,
                    ">=" => a >= b,
                    _ => return,
                };
                *e = syn::parse_quote!(#v);
                return;
            }
        }
        if let Expr::If(branch) = e {
            if let Expr::Lit(syn::ExprLit {
                lit: syn::Lit::Bool(value),
                ..
            }) = branch.cond.as_ref()
            {
                let chosen = if value.value {
                    branch.then_branch.clone()
                } else if let Some(b) = else_block(branch) {
                    b.clone()
                } else {
                    syn::parse_quote!({})
                };
                *e = Expr::Block(syn::ExprBlock {
                    attrs: vec![],
                    label: None,
                    block: chosen,
                });
            }
        }
    }
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        visit_mut::visit_block_mut(self, block);
        let mut result = Vec::new();
        for stmt in std::mem::take(&mut block.stmts) {
            if let Stmt::Expr(Expr::Block(b), None) = &stmt {
                if b.label.is_none() {
                    result.extend(b.block.stmts.clone());
                    continue;
                }
            }
            result.push(stmt);
        }
        block.stmts = result;
    }
}

struct DefaultStorage;
impl VisitMut for DefaultStorage {
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        visit_mut::visit_block_mut(self, block);
        let mut i = 0;
        while i < block.stmts.len() {
            let replacement = (|| {
                let Expr::If(branch) = expr(&block.stmts[i])? else {
                    return None;
                };
                let Expr::MethodCall(has) = branch.cond.as_ref() else {
                    return None;
                };
                if has.method != "has" {
                    return None;
                }
                let (count, name) = local(branch.then_branch.stmts.first()?)?;
                let Expr::MethodCall(unwrap) = count.init.as_ref()?.expr.as_ref() else {
                    return None;
                };
                if unwrap.method != "unwrap" {
                    return None;
                }
                let Expr::MethodCall(get) = unwrap.receiver.as_ref() else {
                    return None;
                };
                if get.method != "get"
                    || !same(&get.receiver, &has.receiver)
                    || !same(&get.args, &has.args)
                {
                    return None;
                }
                let body = syn::Block {
                    brace_token: Default::default(),
                    stmts: branch.then_branch.stmts[1..].to_vec(),
                };
                let mut zero = body.clone();
                Substitute {
                    name: &name,
                    value: syn::parse_quote!(0u32),
                }
                .visit_block_mut(&mut zero);
                FoldConstants.visit_block_mut(&mut zero);
                let mut other = else_block(branch)?.clone();
                FoldConstants.visit_block_mut(&mut other);
                if !same(&zero, &other) {
                    return None;
                }
                let mut count = count.clone();
                count.init.as_mut()?.expr = Box::new(syn::parse_quote!(#get.unwrap_or(0u32)));
                let mut statements = vec![Stmt::Local(count)];
                statements.extend(body.stmts);
                Some(statements)
            })();
            if let Some(replacement) = replacement {
                let len = replacement.len();
                block.stmts.splice(i..=i, replacement);
                i += len;
            } else {
                i += 1;
            }
        }
    }
}

struct ReplaceExpr<'a> {
    old: &'a Expr,
    new: Expr,
    n: usize,
}
impl VisitMut for ReplaceExpr<'_> {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        if same(e, self.old) {
            *e = self.new.clone();
            self.n += 1;
        } else {
            visit_mut::visit_expr_mut(self, e);
        }
    }
}
#[derive(Default)]
struct Guards {
    u32_names: std::collections::HashSet<String>,
}
impl Guards {
    fn function(&mut self, sig: &syn::Signature, body: &mut syn::Block) {
        let saved = std::mem::take(&mut self.u32_names);
        let mut names = std::collections::HashMap::<String, Vec<bool>>::new();
        for arg in &sig.inputs {
            if let syn::FnArg::Typed(arg) = arg {
                if let Pat::Ident(p) = arg.pat.as_ref() {
                    names
                        .entry(p.ident.to_string())
                        .or_default()
                        .push(text(&arg.ty) == "u32");
                }
            }
        }
        struct Locals<'a>(&'a mut std::collections::HashMap<String, Vec<bool>>);
        impl<'ast> Visit<'ast> for Locals<'_> {
            fn visit_local(&mut self, local: &'ast syn::Local) {
                let (p, ty) = match &local.pat {
                    Pat::Type(p) => (p.pat.as_ref(), text(&p.ty) == "u32"),
                    p => (p, false),
                };
                if let Pat::Ident(p) = p {
                    self.0.entry(p.ident.to_string()).or_default().push(ty);
                }
                visit::visit_local(self, local);
            }
        }
        Locals(&mut names).visit_block(body);
        self.u32_names = names
            .into_iter()
            .filter_map(|(name, types)| (types.len() == 1 && types[0]).then_some(name))
            .collect();
        self.visit_block_mut(body);
        self.u32_names = saved;
    }
    fn u32_expr(&self, e: &Expr) -> bool {
        match e {
            Expr::Paren(p) => self.u32_expr(&p.expr),
            Expr::Path(p) => p
                .path
                .get_ident()
                .is_some_and(|id| self.u32_names.contains(&id.to_string())),
            _ => constant(e).is_some_and(|c| c.unsigned && c.bits == 32),
        }
    }
}
impl VisitMut for Guards {
    fn visit_item_fn_mut(&mut self, f: &mut syn::ItemFn) {
        self.function(&f.sig, &mut f.block);
    }
    fn visit_impl_item_fn_mut(&mut self, f: &mut syn::ImplItemFn) {
        self.function(&f.sig, &mut f.block);
    }

    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        visit_mut::visit_block_mut(self, block);
        let mut i = 0;
        while i < block.stmts.len() {
            let replacement = (|| {
                let Expr::If(branch) = expr(&block.stmts[i])? else {
                    return None;
                };
                if !panic_block(&branch.then_branch) {
                    return None;
                }
                let mut body = else_block(branch)?.clone();
                // Factor exactly the guarded unsigned addition. The checked
                // operation traps at the same point, before any body effects.
                if let Expr::Binary(test) = branch.cond.as_ref() {
                    let addition = if text(&test.op) == "<" {
                        if let Expr::MethodCall(add) = test.left.as_ref() {
                            if add.method == "wrapping_add" && same(&add.receiver, &test.right) {
                                Some(add.clone())
                            } else {
                                None
                            }
                        } else {
                            None
                        }
                    } else if text(&test.op) == "=="
                        && constant(&test.right)
                            .is_some_and(|n| n.unsigned && n.bits == 32 && n.n == u32::MAX as u64)
                    {
                        let left = &test.left;
                        Some(syn::parse_quote!(#left.wrapping_add(1u32)))
                    } else {
                        None
                    };
                    if let Some(add) = addition.filter(|add| {
                        self.u32_expr(&add.receiver)
                            && add.args.first().is_some_and(|v| self.u32_expr(v))
                    }) {
                        struct Assignments(bool);
                        impl<'ast> Visit<'ast> for Assignments {
                            fn visit_expr_assign(&mut self, _: &'ast syn::ExprAssign) {
                                self.0 = true;
                            }
                            fn visit_expr_binary(&mut self, e: &'ast syn::ExprBinary) {
                                if text(&e.op).ends_with('=')
                                    && !matches!(text(&e.op).as_str(), "==" | "!=" | "<=" | ">=")
                                {
                                    self.0 = true;
                                }
                                visit::visit_expr_binary(self, e);
                            }
                        }
                        let mut assignments = Assignments(false);
                        assignments.visit_block(&body);
                        if assignments.0 {
                            return None;
                        }
                        let old = Expr::MethodCall(add.clone());
                        let left = &add.receiver;
                        let right = add.args.first()?;
                        let mut used = std::collections::HashSet::new();
                        struct Names<'a>(&'a mut std::collections::HashSet<String>);
                        impl<'ast> Visit<'ast> for Names<'_> {
                            fn visit_ident(&mut self, id: &'ast syn::Ident) {
                                self.0.insert(id.to_string());
                            }
                        }
                        Names(&mut used).visit_block(block);
                        let mut name = "next_count".to_string();
                        let mut n = 2;
                        while used.contains(&name) {
                            name = format!("next_count_{n}");
                            n += 1;
                        }
                        let ident = syn::Ident::new(&name, proc_macro2::Span::call_site());
                        let mut replace = ReplaceExpr {
                            old: &old,
                            new: syn::parse_quote!(#ident),
                            n: 0,
                        };
                        replace.visit_block_mut(&mut body);
                        if replace.n > 0 {
                            let mut statements = vec![
                                syn::parse_quote!(let #ident = #left.checked_add(#right).unwrap();),
                            ];
                            statements.extend(body.stmts);
                            return Some(statements);
                        }
                    }
                }
                let condition = &branch.cond;
                let mut statements = vec![syn::parse_quote!(if #condition { panic!(); })];
                statements.extend(body.stmts);
                Some(statements)
            })();
            if let Some(replacement) = replacement {
                let len = replacement.len();
                block.stmts.splice(i..=i, replacement);
                i += len;
            } else {
                i += 1;
            }
        }
    }
}

// The engine has already proved the original decoder and trap path. Fold only
// the exact immediate conversion sequence; a raw value must not escape it.
struct TypedInvocations;
impl VisitMut for TypedInvocations {
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        let mut i = 0;
        while i + 2 < block.stmts.len() {
            let replacement = (|| {
                let (raw_local, raw) = local(&block.stmts[i])?;
                let Expr::MethodCall(invoke) = raw_local.init.as_ref()?.expr.as_ref() else {
                    return None;
                };
                if invoke.method != "invoke_contract"
                    || !matches!(invoke.receiver.as_ref(),Expr::Path(p)if p.path.is_ident("env"))
                {
                    return None;
                }
                let Expr::If(branch) = expr(&block.stmts[i + 1])? else {
                    return None;
                };
                if branch.else_branch.is_some() || !panic_block(&branch.then_branch) {
                    return None;
                }
                let Expr::MethodCall(check) = branch.cond.as_ref() else {
                    return None;
                };
                if check.method != "is_err" || !check.args.is_empty() {
                    return None;
                }
                let (decoded, _) = local(&block.stmts[i + 2])?;
                let Pat::Type(typed) = &decoded.pat else {
                    return None;
                };
                let ty = &typed.ty;
                let expected: Expr =
                    syn::parse_str(&format!("{}::try_from_val(&env,&{raw})", text(ty))).ok()?;
                if !same(&check.receiver, &expected) {
                    return None;
                }
                let expected_unwrap: Expr = syn::parse_quote!(#expected.unwrap());
                if !same(&decoded.init.as_ref()?.expr, &expected_unwrap) {
                    return None;
                }
                let rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: block.stmts[i + 3..].to_vec(),
                };
                if count_name_uses(&rest, &raw) != 0 {
                    return None;
                }
                let mut invocation = invoke.clone();
                invocation.turbofish = None;
                let mut result = decoded.clone();
                result.init.as_mut()?.expr = Box::new(Expr::MethodCall(invocation));
                Some(Stmt::Local(result))
            })();
            if let Some(replacement) = replacement {
                block.stmts.splice(i..i + 3, [replacement]);
            } else {
                i += 1;
            }
        }
        visit_mut::visit_block_mut(self, block);
    }
}

pub(super) fn clean(mut tree: syn::File) -> syn::File {
    numeric::clean(&mut tree);
    InlineCondition.visit_file_mut(&mut tree);
    TypedInvocations.visit_file_mut(&mut tree);
    TypedStorage.visit_file_mut(&mut tree);
    struct EarlyGuards;
    fn diverges(block: &syn::Block) -> bool {
        match block.stmts.last() {
            Some(Stmt::Expr(Expr::Return(_), _)) => true,
            Some(Stmt::Macro(m)) => m.mac.path.is_ident("panic"),
            Some(Stmt::Expr(Expr::Macro(m), _)) => m.mac.path.is_ident("panic"),
            Some(Stmt::Expr(Expr::MethodCall(m), _)) => {
                m.method == "panic_with_error"
                    && matches!(m.receiver.as_ref(),Expr::Path(p) if p.path.is_ident("env"))
            }
            _ => false,
        }
    }
    impl VisitMut for EarlyGuards {
        fn visit_block_mut(&mut self, b: &mut syn::Block) {
            visit_mut::visit_block_mut(self, b);
            let mut i = 0;
            while i < b.stmts.len() {
                let replacement = (|| {
                    let Expr::If(branch) = expr(&b.stmts[i])? else {
                        return None;
                    };
                    let other = else_block(branch)?;
                    let mut guard = branch.clone();
                    let remaining = if diverges(&guard.then_branch) {
                        other.clone()
                    } else if diverges(other) {
                        let cond = &branch.cond;
                        guard.cond = Box::new(syn::parse_quote!(!(#cond)));
                        guard.then_branch = other.clone();
                        branch.then_branch.clone()
                    } else {
                        return None;
                    };
                    guard.else_branch = None;
                    let mut statements = vec![Stmt::Expr(Expr::If(guard), None)];
                    let outside = syn::Block {
                        brace_token: Default::default(),
                        stmts: b
                            .stmts
                            .iter()
                            .enumerate()
                            .filter_map(|(n, s)| (n != i).then_some(s.clone()))
                            .collect(),
                    };
                    let locals = remaining
                        .stmts
                        .iter()
                        .filter_map(local)
                        .map(|(_, n)| n)
                        .collect::<Vec<_>>();
                    let can_lift = locals.iter().all(|n| {
                        count_name_uses(&outside, n) == 0
                            && outside
                                .stmts
                                .iter()
                                .filter_map(local)
                                .all(|(_, other)| other != *n)
                    });
                    if can_lift {
                        statements.extend(remaining.stmts);
                    } else {
                        // A shadow or an escaping reference needs its old scope.
                        statements.push(Stmt::Expr(
                            Expr::Block(syn::ExprBlock {
                                attrs: vec![],
                                label: None,
                                block: remaining,
                            }),
                            None,
                        ));
                    }
                    Some(statements)
                })();
                if let Some(new) = replacement {
                    b.stmts.splice(i..=i, new);
                    i += 2;
                } else {
                    i += 1;
                }
            }
        }
    }
    struct Parentheses;
    impl VisitMut for Parentheses {
        fn visit_expr_mut(&mut self, e: &mut Expr) {
            visit_mut::visit_expr_mut(self, e);
            if let Expr::Paren(p) = e {
                if matches!(
                    p.expr.as_ref(),
                    Expr::Path(_) | Expr::Lit(_) | Expr::MethodCall(_)
                ) {
                    *e = *p.expr.clone();
                }
            }
        }
    }
    Parentheses.visit_file_mut(&mut tree);
    DefaultStorage.visit_file_mut(&mut tree);
    Guards::default().visit_file_mut(&mut tree);
    Parentheses.visit_file_mut(&mut tree);
    TypedInvocations.visit_file_mut(&mut tree);
    struct UnusedBindings;
    impl VisitMut for UnusedBindings {
        fn visit_block_mut(&mut self, b: &mut syn::Block) {
            visit_mut::visit_block_mut(self, b);
            let original = b.clone();
            for stmt in &mut b.stmts {
                let Some((_, name)) = local(stmt) else {
                    continue;
                };
                if count_name_uses(&original, &name) == 0 {
                    if let Stmt::Local(local) = stmt {
                        match &mut local.pat {
                            Pat::Type(p) => p.pat = Box::new(syn::parse_quote!(_)),
                            p => *p = syn::parse_quote!(_),
                        }
                    }
                }
            }
        }
    }
    UnusedBindings.visit_file_mut(&mut tree);
    struct UnitTails;
    impl VisitMut for UnitTails {
        fn visit_block_mut(&mut self, b: &mut syn::Block) {
            visit_mut::visit_block_mut(self, b);
            if matches!(b.stmts.last(),Some(Stmt::Expr(Expr::Tuple(t),None))if t.elems.is_empty()) {
                b.stmts.pop();
            }
        }
    }
    for item in &mut tree.items {
        if let syn::Item::Impl(item) = item {
            for item in &mut item.items {
                if let syn::ImplItem::Fn(f) = item {
                    if matches!(f.sig.output, syn::ReturnType::Default) {
                        UnitTails.visit_block_mut(&mut f.block);
                    }
                }
            }
        }
    }

    EarlyGuards.visit_file_mut(&mut tree);
    struct InferredInvocations;
    impl VisitMut for InferredInvocations {
        fn visit_local_mut(&mut self, local: &mut syn::Local) {
            visit_mut::visit_local_mut(self, local);
            let Pat::Type(p) = &local.pat else {
                return;
            };
            let Some(init) = &mut local.init else {
                return;
            };
            let Expr::MethodCall(m) = init.expr.as_mut() else {
                return;
            };
            if m.method != "invoke_contract"
                || !matches!(m.receiver.as_ref(),Expr::Path(p)if p.path.is_ident("env"))
            {
                return;
            }
            let Some(args) = &m.turbofish else {
                return;
            };
            if args.args.len() == 1
                && matches!(&args.args[0],syn::GenericArgument::Type(t)if same(t,&p.ty))
            {
                m.turbofish = None;
            }
        }
    }
    InferredInvocations.visit_file_mut(&mut tree);
    readability::clean(&mut tree);
    records::clean(&mut tree);
    // The SDK conversions are no longer needed once their complete pattern is
    // folded. Do not suppress compiler diagnostics for unused imports.
    let code = text(&tree);
    let needs_try = code.matches("try_from_val").count() > 0;
    let needs_into = code.matches("into_val").count() > 0;
    struct Imports {
        needs_try: bool,
        needs_into: bool,
    }
    impl VisitMut for Imports {
        fn visit_use_tree_mut(&mut self, item: &mut syn::UseTree) {
            visit_mut::visit_use_tree_mut(self, item);
            if let syn::UseTree::Group(group) = item {
                group.items = group
                    .items
                    .iter()
                    .filter(|item| match item {
                        syn::UseTree::Name(n) if n.ident == "TryFromVal" => self.needs_try,
                        syn::UseTree::Name(n) if n.ident == "IntoVal" => self.needs_into,
                        _ => true,
                    })
                    .cloned()
                    .collect();
            }
        }
    }
    Imports {
        needs_try,
        needs_into,
    }
    .visit_file_mut(&mut tree);
    tree
}

pub(super) fn format_sdk_layout(source: &str) -> String {
    layout::format(source)
}

pub(super) fn format_sdk_paths(tree: &mut syn::File) {
    let reserved = tree
        .items
        .iter()
        .filter_map(|i| match i {
            syn::Item::Struct(s) => Some(s.ident.to_string()),
            syn::Item::Enum(s) => Some(s.ident.to_string()),
            _ => None,
        })
        .collect::<std::collections::HashSet<_>>();
    let mut imports = std::collections::BTreeSet::new();
    let mut token_imports = std::collections::BTreeSet::new();
    struct Paths<'a> {
        reserved: &'a std::collections::HashSet<String>,
        imports: &'a mut std::collections::BTreeSet<String>,
        token_imports: &'a mut std::collections::BTreeSet<String>,
    }
    impl VisitMut for Paths<'_> {
        fn visit_path_mut(&mut self, path: &mut syn::Path) {
            visit_mut::visit_path_mut(self, path);
            if path.segments.len() < 2 || path.segments[0].ident != "soroban_sdk" {
                return;
            }
            if path.segments.len() >= 3 && path.segments[1].ident == "token" {
                let name = path.segments[2].ident.to_string();
                if matches!(name.as_str(), "TokenClient" | "StellarAssetClient")
                    && !self.reserved.contains(&name)
                {
                    self.token_imports.insert(name);
                    path.leading_colon = None;
                    path.segments = path.segments.iter().skip(2).cloned().collect();
                }
                return;
            }
            let name = path.segments[1].ident.to_string();
            if self.reserved.contains(&name) {
                return;
            }
            if !matches!(
                name.as_str(),
                "Address"
                    | "MuxedAddress"
                    | "Bytes"
                    | "BytesN"
                    | "String"
                    | "Vec"
                    | "Map"
                    | "Symbol"
                    | "Val"
                    | "Error"
                    | "I256"
                    | "U256"
                    | "Timepoint"
                    | "Duration"
                    | "contracttype"
                    | "contractevent"
                    | "contracterror"
                    | "symbol_short"
            ) {
                return;
            }
            self.imports.insert(name);
            path.leading_colon = None;
            path.segments = path.segments.iter().skip(1).cloned().collect();
        }
    }
    Paths {
        reserved: &reserved,
        imports: &mut imports,
        token_imports: &mut token_imports,
    }
    .visit_file_mut(tree);
    // Attribute token arrays from the official schema generator have trailing
    // commas, which prettyplease otherwise splits into awkward nested lines.
    struct Attributes;
    impl VisitMut for Attributes {
        fn visit_attribute_mut(&mut self, attr: &mut syn::Attribute) {
            if let syn::Meta::List(list) = &mut attr.meta {
                fn compact(tokens: proc_macro2::TokenStream) -> proc_macro2::TokenStream {
                    tokens.into_iter().map(|t|if let proc_macro2::TokenTree::Group(g)=t{let mut children=compact(g.stream()).into_iter().collect::<Vec<_>>();if g.delimiter()==proc_macro2::Delimiter::Bracket&&matches!(children.last(),Some(proc_macro2::TokenTree::Punct(p))if p.as_char()==','){children.pop();}proc_macro2::TokenTree::Group(proc_macro2::Group::new(g.delimiter(),children.into_iter().collect()))}else{t}).collect()
                }
                list.tokens = compact(list.tokens.clone());
            }
        }
    }
    Attributes.visit_file_mut(tree);
    for name in token_imports.into_iter().rev() {
        tree.items.insert(
            0,
            syn::parse_str(&format!("use soroban_sdk::token::{name};")).unwrap(),
        );
    }
    if let Some(syn::Item::Use(item))=tree.items.iter_mut().find(|i|matches!(i,syn::Item::Use(item)if matches!(&item.tree,syn::UseTree::Path(p)if p.ident=="soroban_sdk" && matches!(p.tree.as_ref(),syn::UseTree::Group(_))))){
        if let syn::UseTree::Path(path)=&mut item.tree{if let syn::UseTree::Group(group)=path.tree.as_mut(){let mut names=group.items.iter().filter_map(|t|if let syn::UseTree::Name(n)=t{Some(n.ident.to_string())}else{None}).collect::<std::collections::BTreeSet<_>>();names.extend(imports);group.items=names.into_iter().map(|name|syn::UseTree::Name(syn::UseName{ident:syn::Ident::new(&name,proc_macro2::Span::call_site())})).collect();}}
    }
}

pub(super) fn prune_unused_types(tree: &mut syn::File) {
    struct Paths<'a>(&'a mut std::collections::HashSet<String>);
    impl<'ast> Visit<'ast> for Paths<'_> {
        fn visit_path(&mut self, p: &'ast syn::Path) {
            if let Some(first) = p.segments.first() {
                self.0.insert(first.ident.to_string());
            }
            visit::visit_path(self, p);
        }
    }
    let definitions = tree
        .items
        .iter()
        .filter_map(|item| match item {
            syn::Item::Struct(s) => Some((s.ident.to_string(), item.clone())),
            syn::Item::Enum(s) => Some((s.ident.to_string(), item.clone())),
            _ => None,
        })
        .collect::<std::collections::HashMap<_, _>>();
    let mut used = std::collections::HashSet::new();
    for item in &tree.items {
        if matches!(item, syn::Item::Impl(_)) {
            Paths(&mut used).visit_item(item);
        }
    }
    loop {
        let before = used.len();
        for (name, item) in &definitions {
            if used.contains(name) {
                Paths(&mut used).visit_item(item);
            }
        }
        if before == used.len() {
            break;
        }
    }
    tree.items.retain(|item| match item {
        syn::Item::Struct(s) => used.contains(&s.ident.to_string()),
        syn::Item::Enum(s) => used.contains(&s.ident.to_string()),
        _ => true,
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    fn metadata_input(field: &str, index: usize) -> syn::File {
        let ty = if index == 0 {
            "u32"
        } else {
            "soroban_sdk::String"
        };
        syn::parse_str(&format!(r#"
            struct ReconstructedContract;
            impl ReconstructedContract {{
                pub fn read(env: soroban_sdk::Env) -> {ty} {{
                    env.storage().instance().extend_ttl(100, 200);
                    if !env.storage().instance().has(&soroban_sdk::symbol_short!("METADATA")) {{
                        env.panic_with_error(soroban_sdk::Error::from_contract_error(105u32))
                    }}
                    let stored: soroban_sdk::Val = env.storage().instance()
                        .get::<_, soroban_sdk::Val>(&soroban_sdk::symbol_short!("METADATA")).unwrap();
                    if <soroban_sdk::Map<soroban_sdk::Val, soroban_sdk::Val>>::try_from_val(&env, &stored).is_err() {{ panic!(); }}
                    let unpacked: [soroban_sdk::Val; 3] = {{
                        let mut fields = [soroban_sdk::Val::from(soroban_sdk::Val::VOID); 3];
                        soroban_sdk::EnvBase::map_unpack_to_slice(&env,
                            soroban_sdk::Map::<soroban_sdk::Val, soroban_sdk::Val>::try_from_val(&env, &stored).unwrap().to_object(),
                            &["{field}", "name", "symbol"], &mut fields).unwrap();
                        fields
                    }};
                    if u32::try_from_val(&env, &unpacked[0]).is_err() {{ panic!(); }}
                    if soroban_sdk::String::try_from_val(&env, &unpacked[1]).is_err() {{ panic!(); }}
                    if soroban_sdk::String::try_from_val(&env, &unpacked[2]).is_err() {{ panic!(); }}
                    {ty}::try_from_val(&env, &unpacked[{index}]).unwrap()
                }}
            }}
        "#)).unwrap()
    }
    #[test]
    fn dense_metadata_becomes_an_explicit_named_record_and_typed_storage_read() {
        for field in ["decimal", "decimals"] {
            for index in 0..3 {
                let code = text(&clean(metadata_input(field, index)));
                assert!(code.contains("struct RecoveredMetadata"), "{code}");
                assert!(code.contains("get :: < _ , RecoveredMetadata >"), "{code}");
                assert!(
                    code.contains("map_unpack_to_slice"),
                    "Strict dense checks must remain"
                );
                assert!(!code.contains("sparse_map_unpack"));
                assert!(code.contains("from_contract_error (105u32)"));
                assert!(code.contains("extend_ttl (100 , 200)"));
                assert!(!code.contains("let unpacked"));
                assert!(
                    !code.contains("contracttype"),
                    "Do not change the public ABI/spec"
                );
            }
        }
    }
    #[test]
    fn dense_metadata_shares_a_decoder_and_avoids_existing_type_names() {
        let mut input = metadata_input("decimal", 1);
        let syn::Item::Impl(methods) = &mut input.items[1] else {
            unreachable!()
        };
        let mut second = methods.items[0].clone();
        let syn::ImplItem::Fn(f) = &mut second else {
            unreachable!()
        };
        f.sig.ident = syn::parse_quote!(other);
        methods.items.push(second);
        input.items.insert(
            0,
            syn::parse_quote!(
                struct RecoveredMetadata;
            ),
        );
        let code = text(&clean(input));
        assert!(code.contains("struct RecoveredMetadata2"), "{code}");
        assert_eq!(code.matches("map_unpack_to_slice").count(), 1, "{code}");
        assert_eq!(
            code.matches("get :: < _ , RecoveredMetadata2 >").count(),
            2,
            "{code}"
        );
    }
    #[test]
    fn dense_metadata_retains_unknown_fields_effects_validation_order_and_raw_uses() {
        let source = prettyplease::unparse(&metadata_input("decimal", 1));
        let variants = [
            source.replace("\"decimal\"", "\"precision\""),
            source.replace("\"METADATA\"", "\"OTHER\""),
            source.replace("&unpacked[1]", "&unpacked[2]"),
            source.replace(
                "panic!();",
                "env.panic_with_error(soroban_sdk::Error::from_contract_error(9u32));",
            ),
            source.replace("let unpacked:", "inspect(stored); let unpacked:"),
            source.replace("let stored:", "#[allow(unused)] let stored:"),
            source.replace("let stored:", "let mut stored:"),
            source.replace(".unwrap();", ".expect(\"different\");"),
        ];
        for variant in variants {
            assert_ne!(variant, source, "Each negative case must alter the input");
            let code = text(&clean(syn::parse_str(&variant).unwrap()));
            assert!(!code.contains("struct RecoveredMetadata"), "{code}");
        }
    }
    #[test]
    fn token_client_imports_do_not_hide_the_common_sdk_import_group() {
        let mut tree: syn::File = syn::parse_quote!(
            use soroban_sdk::{Env};
            fn example(env: Env, target: soroban_sdk::Address) {
                let token = soroban_sdk::token::TokenClient::new(&env, &target);
                let to = soroban_sdk::MuxedAddress::from(&target);
                inspect(token, to);
            }
        );
        format_sdk_paths(&mut tree);
        let code = prettyplease::unparse(&tree);
        assert!(
            code.contains("use soroban_sdk::{Address, Env, MuxedAddress}"),
            "{code}"
        );
        assert!(
            code.contains("use soroban_sdk::token::TokenClient"),
            "{code}"
        );
    }
    #[test]
    fn local_auth_aliases_keep_struct_field_names_and_avoid_macro_references() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let address: soroban_sdk::Address = read();
                address.require_auth();
                let record = Record { address };
                inspect(record);
            }
        );
        assert!(text(&clean(input)).contains("Record { address : authorizer }"));
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let address: soroban_sdk::Address = read();
                address.require_auth();
                keep!(address);
            }
        );
        assert!(text(&clean(input)).contains("let address :"));
    }
    #[test]
    fn recognized_balance_calls_use_one_sdk_client_and_before_after_names() {
        let input = syn::parse_quote!(
            fn example(env: Env, token: soroban_sdk::Address, owner: soroban_sdk::Address) -> i128 {
                let balance: i128 = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("balance"),
                    (&owner,).into_val(&env),
                );
                action();
                let balance_2: i128 = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("balance"),
                    (&owner,).into_val(&env),
                );
                balance_2.wrapping_sub(balance)
            }
        );
        let code = text(&clean(input));
        assert_eq!(code.matches("TokenClient :: new").count(), 1, "{code}");
        assert_eq!(code.matches(". balance (& owner)").count(), 2, "{code}");
        assert!(
            code.contains("balance_before") && code.contains("balance_after"),
            "{code}"
        );
    }
    #[test]
    fn standard_transfer_and_approve_use_the_exact_sdk_argument_types() {
        let input = syn::parse_quote!(
            fn example(
                env: Env,
                token: soroban_sdk::Address,
                owner: soroban_sdk::Address,
                to: soroban_sdk::Address,
                amount: i128,
                until: u32,
            ) {
                let _: () = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("approve"),
                    (&owner, &to, amount, until).into_val(&env),
                );
                let _: () = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("transfer"),
                    (&owner, &to, amount).into_val(&env),
                );
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains(". approve (& owner , & to , & amount , & until)"),
            "{code}"
        );
        assert!(
            code.contains(
                ". transfer (& owner , & soroban_sdk :: MuxedAddress :: from (& to) , & amount)"
            ),
            "{code}"
        );
        assert!(!code.contains("let _ : ()"), "{code}");
    }
    #[test]
    fn client_recovery_does_not_invent_return_checks_or_coerce_amount_types() {
        for input in [
            syn::parse_quote!(
                fn example(env: Env, token: soroban_sdk::Address, owner: soroban_sdk::Address) {
                    let _: soroban_sdk::Val = env.invoke_contract(
                        &token,
                        &soroban_sdk::symbol_short!("balance"),
                        (&owner,).into_val(&env),
                    );
                }
            ),
            syn::parse_quote!(
                fn example(
                    env: Env,
                    token: soroban_sdk::Address,
                    owner: soroban_sdk::Address,
                    to: soroban_sdk::Address,
                    amount: u128,
                ) {
                    let _: () = env.invoke_contract(
                        &token,
                        &soroban_sdk::symbol_short!("transfer"),
                        (&owner, &to, amount).into_val(&env),
                    );
                }
            ),
            syn::parse_quote!(
                fn example(
                    env: Env,
                    token: soroban_sdk::Address,
                    owner: soroban_sdk::Address,
                    name: soroban_sdk::Symbol,
                ) {
                    let _: i128 = env.invoke_contract(&token, &name, (&owner,).into_val(&env));
                }
            ),
        ] {
            assert!(!text(&clean(input)).contains("TokenClient"));
        }
    }
    #[test]
    fn clients_have_safe_names_and_never_escape_their_creation_scope() {
        let input = syn::parse_quote!(
            fn example(
                env: Env,
                token: soroban_sdk::Address,
                owner: soroban_sdk::Address,
                token_client: bool,
            ) {
                if token_client {
                    let _: i128 = env.invoke_contract(
                        &token,
                        &soroban_sdk::symbol_short!("balance"),
                        (&owner,).into_val(&env),
                    );
                }
                let _: i128 = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("balance"),
                    (&owner,).into_val(&env),
                );
            }
        );
        let code = text(&clean(input));
        assert_eq!(code.matches("TokenClient :: new").count(), 2, "{code}");
        assert!(
            !code.contains("let token_client ="),
            "Keep the original parameter intact: {code}"
        );
    }
    #[test]
    fn generated_auth_and_ledger_names_describe_the_actual_operations() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let address: soroban_sdk::Address = read();
                address.require_auth();
                inspect(address);
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("let authorizer") && code.contains("authorizer . require_auth"),
            "{code}"
        );
        let input = syn::parse_quote!(
            fn example(address: soroban_sdk::Address) {
                address.require_auth();
            }
        );
        assert!(
            text(&clean(input)).contains("fn example (address :"),
            "Public parameter names must stay intact"
        );
    }
    #[test]
    fn a_single_static_function_symbol_is_visible_at_the_call_site() {
        let input = syn::parse_quote!(
            fn example(env: Env, target: soroban_sdk::Address) {
                let text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "flash_loan");
                let _: soroban_sdk::Val = env.invoke_contract(&target, &text, ().into_val(&env));
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("let text"), "{code}");
        assert!(
            code.contains("& soroban_sdk :: Symbol :: new (& env , \"flash_loan\")"),
            "{code}"
        );
    }
    #[test]
    fn sdk_functions_have_a_quiet_blank_line_between_them() {
        let source =
            "impl Contract {\n    pub fn first() {\n    }\n    pub fn second() {\n    }\n}\n";
        let output = format_sdk_layout(source);
        assert!(output.contains("    }\n\n    pub fn second"));
    }

    #[test]
    fn storage_roles_use_the_observed_symbol_and_key_names() {
        let input = syn::parse_quote!(
            fn example(env: Env) -> u32 {
                let text: soroban_sdk::Symbol =
                    soroban_sdk::Symbol::new(&env, "ProtocolFeeFraction");
                inspect(&text);
                let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                    soroban_sdk::Vec::from_array(&env, [text.clone()]);
                let count: u32 = env
                    .storage()
                    .instance()
                    .get::<_, u32>(&values)
                    .unwrap_or(0u32);
                count
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("protocol_fee_fraction_symbol"), "{code}");
        assert!(code.contains("protocol_fee_fraction_key"), "{code}");
        assert!(code.contains("let protocol_fee_fraction : u32"), "{code}");
        assert!(
            !code.contains("let text") && !code.contains("let values"),
            "{code}"
        );
    }

    #[test]
    fn a_guarded_object_getter_returns_typed_storage_without_decoding_twice() {
        let input = syn::parse_quote!(
            fn example(env: Env) -> soroban_sdk::Address {
                let key = (soroban_sdk::symbol_short!("PoolPlane"),);
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&key)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                soroban_sdk::Address::try_from_val(&env, &stored).unwrap()
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("get :: < _ , soroban_sdk :: Address >"),
            "{code}"
        );
        assert!(
            !code.contains("try_from_val") && !code.contains("stored"),
            "{code}"
        );
        assert!(!code.contains(". clone ()"), "{code}");
    }

    #[test]
    fn a_checked_object_can_be_reused_without_moving_the_typed_binding() {
        let input = syn::parse_quote!(
            fn example(env: Env) -> soroban_sdk::Address {
                let stored: soroban_sdk::Val = env
                    .storage()
                    .persistent()
                    .get::<_, soroban_sdk::Val>(&key)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                consume(soroban_sdk::Address::try_from_val(&env, &stored).unwrap());
                forward(stored.into_val(&env));
                soroban_sdk::Address::try_from_val(&env, &stored).unwrap()
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("let stored : soroban_sdk :: Address"),
            "{code}"
        );
        assert!(code.contains("consume (stored . clone ())"), "{code}");
        assert!(
            code.contains("forward (stored . into_val (& env))"),
            "{code}"
        );
        assert!(!code.contains("try_from_val"), "{code}");
    }

    #[test]
    fn object_getter_cleanup_keeps_raw_escapes_mismatches_numeric_values_and_custom_failures() {
        for rest in [
            "inspect(stored);soroban_sdk::Address::try_from_val(&env,&stored).unwrap()",
            "soroban_sdk::Bytes::try_from_val(&env,&stored).unwrap()",
            "inspect!(stored);soroban_sdk::Address::try_from_val(&env,&stored).unwrap()",
            "let stored=other;soroban_sdk::Address::try_from_val(&env,&stored).unwrap()",
        ] {
            let input=syn::parse_str(&format!("fn example(env:Env){{let stored:soroban_sdk::Val=env.storage().instance().get::<_,soroban_sdk::Val>(&key).unwrap();if soroban_sdk::Address::try_from_val(&env,&stored).is_err(){{panic!();}}{rest}}}")).unwrap();
            assert!(text(&clean(input)).contains("try_from_val"));
        }
        for (ty, failure) in [
            ("u32", "panic!();"),
            ("soroban_sdk::Address", "env.panic_with_error(error);"),
            ("soroban_sdk::Address", "record();panic!();"),
        ] {
            let input=syn::parse_str(&format!("fn example(env:Env){{let stored:soroban_sdk::Val=env.storage().instance().get::<_,soroban_sdk::Val>(&key).unwrap();if {ty}::try_from_val(&env,&stored).is_err(){{{failure}}}{ty}::try_from_val(&env,&stored).unwrap()}}")).unwrap();
            assert!(text(&clean(input)).contains("try_from_val"));
        }
    }

    #[test]
    fn object_getter_cleanup_preserves_a_discarded_result_and_attributed_bindings() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let stored: soroban_sdk::Val = env
                    .storage()
                    .temporary()
                    .get::<_, soroban_sdk::Val>(&key)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                soroban_sdk::Address::try_from_val(&env, &stored).unwrap();
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("get :: < _ , soroban_sdk :: Address >"),
            "{code}"
        );
        assert!(code.ends_with("; }"), "{code}");
        let input = syn::parse_quote!(
            fn example(env: Env) -> soroban_sdk::Address {
                #[cfg(feature = "keep")]
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&key)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                soroban_sdk::Address::try_from_val(&env, &stored).unwrap()
            }
        );
        assert!(text(&clean(input)).contains("try_from_val"));
    }

    #[test]
    fn storage_roles_keep_dynamic_key_identity_and_nested_reads() {
        let input = syn::parse_quote!(
            fn example(env: Env, sac: soroban_sdk::Address) {
                let key = (soroban_sdk::symbol_short!("Admin"),);
                let exists: bool = env
                    .storage()
                    .persistent()
                    .has(&DataKey::Config(sac.clone()));
                consume(exists);
                if exists {
                    let stored: soroban_sdk::Val = env
                        .storage()
                        .instance()
                        .get::<_, soroban_sdk::Val>(&key)
                        .unwrap();
                    consume(stored);
                }
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("let admin_key"), "{code}");
        assert!(code.contains("let has_config : bool"), "{code}");
        assert!(
            code.contains("let admin_value : soroban_sdk :: Val"),
            "{code}"
        );
        assert!(code.contains("Config (sac . clone ())"), "{code}");
    }

    #[test]
    fn storage_role_names_avoid_capture_and_preserve_struct_field_names() {
        let input = syn::parse_quote!(
            fn example(env: Env, admin_key: u32) {
                let key = (soroban_sdk::symbol_short!("Admin"),);
                env.storage().instance().has(&key);
                let result = Holder { key };
                consume(result, admin_key);
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("let admin_key_2"), "{code}");
        assert!(code.contains("Holder { key : admin_key_2 }"), "{code}");
    }

    #[test]
    fn stored_addresses_are_distinct_from_incoming_authority_parameters() {
        for parameter in ["admin", "new_admin"] {
            let input = syn::parse_str(&format!(r#"fn example(env: Env, {parameter}: soroban_sdk::Address) {{
                let key = (soroban_sdk::symbol_short!("Admin"),);
                let address: soroban_sdk::Address = env.storage().instance().get::<_, soroban_sdk::Address>(&key).unwrap();
                address.require_auth();
                env.storage().instance().set(&key, &{parameter});
            }}"#)).unwrap();
            let code = text(&clean(input));
            assert!(
                code.contains("let stored_admin : soroban_sdk :: Address"),
                "{code}"
            );
            assert!(code.contains("stored_admin . require_auth ()"), "{code}");
            assert!(
                code.contains(&format!("{parameter} : soroban_sdk :: Address")),
                "The public ABI name must stay unchanged: {code}"
            );
        }
    }

    #[test]
    fn stored_authority_names_avoid_capture_and_leave_raw_values_explicit() {
        let input = syn::parse_quote!(
            fn example(env: Env, admin: soroban_sdk::Address, stored_admin: u32) {
                let key = (soroban_sdk::symbol_short!("Admin"),);
                let address: soroban_sdk::Address = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Address>(&key)
                    .unwrap();
                address.require_auth();
                consume(stored_admin, admin);
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("stored_admin_2 . require_auth ()"), "{code}");
        let raw = text(&clean(syn::parse_quote!(
            fn example(env: Env, admin: soroban_sdk::Address) {
                let key = (soroban_sdk::symbol_short!("Admin"),);
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&key)
                    .unwrap();
                consume(stored, admin);
            }
        )));
        assert!(
            raw.contains("admin_value : soroban_sdk :: Val"),
            "Raw unvalidated data is not a typed authority: {raw}"
        );
        assert!(!raw.contains("stored_admin"), "{raw}");
    }

    #[test]
    fn address_comparison_guards_use_direct_borrowed_comparisons() {
        for operator in ["==", "!=", "<", "<=", ">", ">="] {
            let input = syn::parse_str(&format!(
                r#"fn example(left: soroban_sdk::Address, right: soroban_sdk::Address) {{
                let comparison: i64 = match left.cmp(&right.clone()) {{
                    core::cmp::Ordering::Less => -1i64,
                    core::cmp::Ordering::Equal => 0i64,
                    core::cmp::Ordering::Greater => 1i64,
                }};
                if comparison {operator} 0i64 {{ reject(); }}
                consume(left, right);
            }}"#
            ))
            .unwrap();
            let code = text(&clean(input));
            assert!(!code.contains("let comparison"), "{code}");
            assert!(
                code.contains(&format!("if left {operator} right . clone ()")),
                "{code}"
            );
            assert!(
                code.contains("consume (left , right)"),
                "Comparisons must borrow their inputs: {code}"
            );
        }
    }

    #[test]
    fn address_comparison_rewrites_reject_incomplete_or_effectful_shapes() {
        for body in [
            "let comparison:i64 = match left.cmp(&right) { core::cmp::Ordering::Less => -1i64, core::cmp::Ordering::Equal => 0i64, core::cmp::Ordering::Greater => 2i64 }; if comparison != 0i64 { reject(); }",
            "let comparison:i64 = match left.cmp(&right) { core::cmp::Ordering::Less => -1i64, core::cmp::Ordering::Equal => 0i64, core::cmp::Ordering::Greater => 1i64 }; observe(); if comparison != 0i64 { reject(); }",
            "let comparison:i64 = match left.cmp(&right) { core::cmp::Ordering::Less => -1i64, core::cmp::Ordering::Equal => 0i64, core::cmp::Ordering::Greater => 1i64 }; if comparison != 0i64 { consume(comparison); }",
            "let comparison:i64 = match make_address().cmp(&right) { core::cmp::Ordering::Less => -1i64, core::cmp::Ordering::Equal => 0i64, core::cmp::Ordering::Greater => 1i64 }; if comparison != 0i64 { reject(); }",
            "let comparison:i64 = match left.cmp(&right) { core::cmp::Ordering::Less => -1i64, core::cmp::Ordering::Equal => 0i64, core::cmp::Ordering::Greater => 1i64 }; if comparison != 1i64 { reject(); }",
        ] {
            let input = syn::parse_str(&format!("fn example(left:soroban_sdk::Address,right:soroban_sdk::Address){{{body}}}")).unwrap();
            let code = text(&clean(input));
            assert!(code.contains("let comparison"), "Unproved shapes stay explicit: {code}");
        }
        let custom = text(&clean(syn::parse_quote!(
            fn example(left: Custom, right: Custom) {
                let comparison: i64 = match left.cmp(&right) {
                    core::cmp::Ordering::Less => -1i64,
                    core::cmp::Ordering::Equal => 0i64,
                    core::cmp::Ordering::Greater => 1i64,
                };
                if comparison != 0i64 {
                    reject();
                }
            }
        )));
        assert!(
            custom.contains("let comparison"),
            "Arbitrary PartialEq and Ord implementations need not agree: {custom}"
        );
    }

    #[test]
    fn storage_role_names_leave_mutability_shadowing_macros_and_public_names_intact() {
        for input in [
            syn::parse_quote!(
                fn example(env: Env) {
                    let mut key = (soroban_sdk::symbol_short!("Admin"),);
                    env.storage().instance().has(&key);
                }
            ),
            syn::parse_quote!(
                fn example(env: Env, key: u32) {
                    let key = (soroban_sdk::symbol_short!("Admin"),);
                    env.storage().instance().has(&key);
                }
            ),
            syn::parse_quote!(
                fn example(env: Env) {
                    let key = (soroban_sdk::symbol_short!("Admin"),);
                    env.storage().instance().has(&key);
                    use_key!(key);
                }
            ),
        ] {
            let code = text(&clean(input));
            assert!(!code.contains("admin_key"), "{code}");
        }
    }

    #[test]
    fn storage_role_names_require_the_binding_to_reach_storage() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let key = (soroban_sdk::symbol_short!("Admin"),);
                let values = (soroban_sdk::symbol_short!("Admin"),);
                env.storage().instance().has(&key);
                emit(values);
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("let admin_key"), "{code}");
        assert!(code.contains("let values"), "{code}");
    }

    #[test]
    fn a_single_use_static_symbol_is_constructed_directly_in_its_key_vector() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let text: soroban_sdk::Symbol =
                    soroban_sdk::Symbol::new(&env, "ProtocolFeeFraction");
                let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                    soroban_sdk::Vec::from_array(&env, [text.clone()]);
                env.storage().instance().has(&values);
            }
        );
        let code = text(&clean(input));
        assert!(
            !code.contains("let text") && !code.contains("_symbol :"),
            "{code}"
        );
        assert!(code.contains("from_array (& env , [soroban_sdk :: Symbol :: new (& env , \"ProtocolFeeFraction\")])"),"{code}");
    }

    #[test]
    fn symbol_inlining_keeps_reuse_mutability_macros_and_effect_boundaries() {
        for input in [
            syn::parse_quote!(
                fn example(env: Env) {
                    let text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "Config");
                    touch();
                    let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                        soroban_sdk::Vec::from_array(&env, [text.clone()]);
                    consume(values);
                }
            ),
            syn::parse_quote!(
                fn example(env: Env) {
                    let text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "Config");
                    let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                        soroban_sdk::Vec::from_array(&env, [text.clone()]);
                    consume(text, values);
                }
            ),
            syn::parse_quote!(
                fn example(env: Env) {
                    let mut text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "Config");
                    let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                        soroban_sdk::Vec::from_array(&env, [text.clone()]);
                    consume(values);
                }
            ),
            syn::parse_quote!(
                fn example(env: Env) {
                    let text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "Config");
                    let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                        soroban_sdk::Vec::from_array(&env, [text.clone()]);
                    consume!(text);
                    consume(values);
                }
            ),
        ] {
            let code = text(&clean(input));
            assert!(code.contains("text : soroban_sdk :: Symbol"), "{code}");
        }
    }

    #[test]
    fn symbol_inlining_does_not_change_borrowed_element_types_or_local_attributes() {
        for input in [
            syn::parse_quote!(
                fn example(env: Env) {
                    let text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "Config");
                    let values: soroban_sdk::Vec<&soroban_sdk::Symbol> =
                        soroban_sdk::Vec::from_array(&env, [&text]);
                    consume(values);
                }
            ),
            syn::parse_quote!(
                fn example(env: Env) {
                    #[cfg(feature = "retain")]
                    let text: soroban_sdk::Symbol = soroban_sdk::Symbol::new(&env, "Config");
                    let values: soroban_sdk::Vec<soroban_sdk::Symbol> =
                        soroban_sdk::Vec::from_array(&env, [text.clone()]);
                    consume(values);
                }
            ),
        ] {
            let code = text(&clean(input));
            assert!(code.contains("text : soroban_sdk :: Symbol"), "{code}");
        }
    }

    #[test]
    fn boolean_guards_remove_double_negation_and_complement_integer_comparisons() {
        let input = syn::parse_quote!(
            fn example(balance: i128, minimum: i128, enabled: bool) {
                if !(!(balance < minimum)) {
                    fail();
                }
                if !(balance >= minimum) {
                    fail();
                }
                if !(!enabled) {
                    run();
                }
            }
        );
        let code = text(&clean(input));
        assert_eq!(code.matches("balance < minimum").count(), 2, "{code}");
        assert!(code.contains("if enabled"), "{code}");
        assert!(!code.contains("!"), "{code}");
    }

    #[test]
    fn boolean_cleanup_preserves_nan_custom_operators_and_evaluation_count() {
        let input = syn::parse_quote!(
            fn example(x: f64, y: f64, custom: Custom) {
                if !(x < y) {
                    fail();
                }
                if !(!custom) {
                    fail();
                }
                if !(custom == other()) {
                    fail();
                }
                if !(!(read() < another())) {
                    run();
                }
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("! (x < y)"), "{code}");
        assert!(code.contains("! (! custom)"), "{code}");
        assert!(code.contains("! (custom == other ())"), "{code}");
        assert_eq!(code.matches("read ()").count(), 1);
        assert_eq!(code.matches("another ()").count(), 1);
    }
    #[test]
    fn layout_never_changes_text_inside_a_multiline_literal() {
        let source =
            "fn example()-> &'static str { r#\"text\n    }\n    pub fn literal_text\nend\"# }\n";
        assert_eq!(format_sdk_layout(source), source);
    }

    #[test]
    fn layout_keeps_short_storage_chains_and_signatures_together() {
        let source = "impl Contract {\n    pub fn transfer_admin(\n        env: Env,\n        admin: Address,\n    ) {\n        let authorizer: Address = env\n            .storage()\n            .instance()\n            .get::<_, Address>(&key)\n            .unwrap();\n        authorizer.require_auth();\n    }\n}\n";
        let output = format_sdk_layout(source);
        assert!(
            output.contains("pub fn transfer_admin(env: Env, admin: Address) {"),
            "{output}"
        );
        assert!(output.contains("let authorizer: Address = env.storage().instance().get::<_, Address>(&key).unwrap();"), "{output}");
    }

    #[test]
    fn layout_uses_block_indentation_for_long_calls() {
        let source = "fn example() {\n    let _: Val = env\n        .invoke_contract(\n            &target_contract,\n            &symbol_short!(\"exec_op\"),\n            (&authorizer, &asset_address, amount, 0i128).into_val(&env),\n        );\n}\n";
        let output = format_sdk_layout(source);
        assert!(output.contains("let _: Val = env.invoke_contract(\n        &target_contract,\n        &symbol_short!(\"exec_op\"),\n        (&authorizer, &asset_address, amount, 0i128).into_val(&env),\n    );"), "{output}");
    }

    #[test]
    fn layout_keeps_long_outer_chains_consistent_instead_of_reformatting_only_their_middle() {
        let source="fn example() {\n    let protocol_fee_fraction: u32 = env\n        .storage()\n        .instance()\n        .get::<_, u32>(&protocol_fee_fraction_key)\n        .unwrap_or(0u32);\n}\n";
        assert_eq!(format_sdk_layout(source), source);
    }

    #[test]
    fn layout_separates_declarations_without_spreading_imports() {
        let source = "use sdk::Env;\nuse sdk::Address;\n#[contract]\npub struct Contract;\n#[contractimpl]\nimpl Contract {}\n";
        let output = format_sdk_layout(source);
        assert!(
            output.contains("use sdk::Env;\nuse sdk::Address;\n\n#[contract]"),
            "{output}"
        );
        assert!(
            output.contains("pub struct Contract;\n\n#[contractimpl]"),
            "{output}"
        );
    }

    #[test]
    fn layout_preserves_literals_comments_tuples_and_macro_text() {
        let source = "fn example() {\n    let value = target\n        .read((single,), ());\n    let text = target\n        .read(r#\"a\n b\"#);\n    let commented = target\n        // Keep this explanation.\n        .read();\n    let tokens = target\n        .read(stringify!(a\n            b));\n}\n";
        let output = format_sdk_layout(source);
        assert!(output.contains("read((single,), ())"), "{output}");
        assert!(output.contains("r#\"a\n b\"#"), "{output}");
        assert!(
            output.contains("// Keep this explanation.\n        .read();"),
            "{output}"
        );
        assert!(output.contains("stringify!(a\n            b)"), "{output}");
    }

    #[test]
    fn layout_keeps_position_sensitive_macros_at_their_original_locations() {
        for source in [
            "use sdk::Env;\nfn location() -> u32 {\n    line!()\n}\n",
            "use sdk::Env;\nfn location() -> u32 {\n    wrapper!(line!())\n}\n",
            "use sdk::Env;\nmacro_rules! here { () => { column!() } }\n",
        ] {
            assert_eq!(format_sdk_layout(source), source);
        }
    }

    #[test]
    fn layout_handles_unicode_offsets_and_is_stable_on_a_second_pass() {
        let source = "fn example() {\n    let label = \"café ☕\";\n    let result = client\n        .read(\"café ☕\", (single,), ());\n}\n";
        let output = format_sdk_layout(source);
        assert!(
            output.contains("let result = client.read(\"café ☕\", (single,), ());"),
            "{output}"
        );
        assert_eq!(format_sdk_layout(&output), output);
    }
    #[test]
    fn cross_contract_arguments_read_as_typed_tuples() {
        let input = syn::parse_quote!(
            fn example(
                env: Env,
                token: soroban_sdk::Address,
                from: soroban_sdk::Address,
                to: soroban_sdk::Address,
                amount: i128,
            ) {
                let _: () = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("route"),
                    soroban_sdk::Vec::from_array(
                        &env,
                        [
                            from.into_val(&env),
                            to.into_val(&env),
                            amount.into_val(&env),
                        ],
                    ),
                );
                inspect(from);
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("(& from , & to , amount) . into_val"),
            "{code}"
        );
        assert!(!code.contains("from_array"), "{code}");
        assert!(
            code.contains("inspect (from)"),
            "The tuple must not move an Address"
        );
    }
    #[test]
    fn single_use_argument_vectors_do_not_need_temporary_bindings() {
        let input = syn::parse_quote!(
            fn example(env: Env, token: soroban_sdk::Address, owner: soroban_sdk::Address) -> i128 {
                let values: soroban_sdk::Vec<soroban_sdk::Address> =
                    soroban_sdk::Vec::from_array(&env, [owner.clone()]);
                let balance: i128 = env.invoke_contract(
                    &token,
                    &soroban_sdk::symbol_short!("quote"),
                    values.to_vals(),
                );
                balance
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("let values"), "{code}");
        assert!(code.contains("(& owner ,) . into_val"), "{code}");
    }
    #[test]
    fn call_argument_cleanup_keeps_reused_vectors_unknown_types_and_effectful_values() {
        for extra in ["inspect(values);", "let owner=another();"] {
            let input=syn::parse_str(&format!("fn example(env:Env,token:soroban_sdk::Address,owner:soroban_sdk::Address){{let values:soroban_sdk::Vec<soroban_sdk::Address>=soroban_sdk::Vec::from_array(&env,[owner.clone()]);{extra}let _:i128=env.invoke_contract(&token,&symbol,values.to_vals());}}")).unwrap();
            assert!(text(&clean(input)).contains("let values"));
        }
        let input = syn::parse_quote!(
            fn example(env: Env, token: soroban_sdk::Address) {
                let _: () = env.invoke_contract(
                    &token,
                    &symbol,
                    soroban_sdk::Vec::from_array(&env, [read_and_write().into_val(&env)]),
                );
            }
        );
        assert!(text(&clean(input)).contains("read_and_write () . into_val"));
    }
    #[test]
    fn duplicate_copy_returns_follow_the_effectful_branch() {
        let input = syn::parse_quote!(
            fn example(env: Env, balance: i128) -> i128 {
                if balance > 0i128 {
                    perform_transfer();
                    balance
                } else {
                    balance
                }
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("else"), "{code}");
        assert!(code.contains("perform_transfer () ; } balance"), "{code}");
    }
    #[test]
    fn return_tail_cleanup_preserves_shadowing_and_otherwise_effects() {
        for input in [
            syn::parse_quote!(
                fn example(flag: bool, balance: i128) -> i128 {
                    if flag {
                        let balance = read();
                        balance
                    } else {
                        balance
                    }
                }
            ),
            syn::parse_quote!(
                fn example(flag: bool, balance: i128) -> i128 {
                    if flag {
                        send();
                        balance
                    } else {
                        record();
                        balance
                    }
                }
            ),
        ] {
            assert!(text(&clean(input)).contains("else"));
        }
    }
    #[test]
    fn checked_arithmetic_can_return_directly_after_its_exact_trap_guard() {
        let input = syn::parse_quote!(
            fn example(after: i128, before: i128) -> i128 {
                if after.checked_sub(before).is_none() {
                    panic!();
                }
                let amount: i128 = after.wrapping_sub(before);
                amount
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("after . checked_sub (before) . unwrap ()"),
            "{code}"
        );
        assert!(!code.contains("wrapping_sub"), "{code}");
    }
    #[test]
    fn checked_arithmetic_cleanup_keeps_contract_errors_effects_and_mismatched_operands() {
        for (failure, wrap) in [
            ("env.panic_with_error(error);", "before"),
            ("record();panic!();", "before"),
            ("panic!();", "another"),
        ] {
            let input=syn::parse_str(&format!("fn example(env:Env,after:i128,before:i128,another:i128)->i128{{if after.checked_sub(before).is_none(){{{failure}}}let amount:i128=after.wrapping_sub({wrap});amount}}")).unwrap();
            assert!(text(&clean(input)).contains("wrapping_sub"));
        }
    }
    #[test]
    fn discarded_tail_values_do_not_become_a_function_return() {
        for input in [
            syn::parse_quote!(
                fn example(balance: i128) {
                    if balance > 0i128 {
                        send();
                        balance
                    } else {
                        balance
                    };
                }
            ),
            syn::parse_quote!(
                fn example(after: i128, before: i128) {
                    if after.checked_sub(before).is_none() {
                        panic!();
                    }
                    let amount: i128 = after.wrapping_sub(before);
                    amount;
                }
            ),
        ] {
            let code = text(&clean(input));
            assert!(
                code.contains("balance } else") || code.contains("wrapping_sub"),
                "A semicolon must continue to discard the result: {code}"
            );
        }
    }
    #[test]
    fn address_clones_outside_argument_vectors_remain_owned_copies() {
        let input = syn::parse_quote!(
            fn example(owner: soroban_sdk::Address) {
                let copy: soroban_sdk::Address = owner.clone();
                inspect(copy);
                inspect(owner);
            }
        );
        assert!(text(&clean(input)).contains("owner . clone ()"));
    }
    #[test]
    fn guarded_storage_objects_keep_one_typed_binding_and_the_same_wire_values() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&0u32)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                let address: soroban_sdk::Address =
                    soroban_sdk::Address::try_from_val(&env, &stored).unwrap();
                address.require_auth();
                let args = soroban_sdk::Vec::from_array(
                    &env,
                    [stored.into_val(&env), stored.into_val(&env)],
                );
                inspect(args);
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("try_from_val"), "{code}");
        assert!(
            code.contains("let authorizer : soroban_sdk :: Address"),
            "{code}"
        );
        assert_eq!(code.matches("authorizer . into_val").count(), 2, "{code}");
        assert!(!code.contains("stored"), "{code}");
    }
    #[test]
    fn wire_object_cleanup_rejects_raw_escapes_effectful_guards_and_shadowing() {
        for tail in [
            "inspect(stored);",
            "let stored=other;inspect(stored.into_val(&env));",
            "let address=other;inspect(stored.into_val(&env));",
        ] {
            let input=syn::parse_str(&format!("fn example(env:Env) {{let stored:soroban_sdk::Val=env.storage().instance().get::<_,soroban_sdk::Val>(&0u32).unwrap();if soroban_sdk::Address::try_from_val(&env,&stored).is_err() {{panic!();}}let address:soroban_sdk::Address=soroban_sdk::Address::try_from_val(&env,&stored).unwrap();address.require_auth();{tail}}}")).unwrap();
            assert!(
                text(&clean(input)).contains("try_from_val"),
                "Reject the unsafe raw use: {tail}"
            );
        }
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&0u32)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    emit();
                    panic!();
                }
                inspect(stored.into_val(&env));
            }
        );
        assert!(text(&clean(input)).contains("try_from_val"));
    }
    #[test]
    fn numeric_conversion_cannot_replace_a_raw_wire_value() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&0u32)
                    .unwrap();
                if i128::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                inspect(stored.into_val(&env));
            }
        );
        assert!(text(&clean(input)).contains("try_from_val"));
    }
    #[test]
    fn unused_object_conversion_keeps_validation_without_an_unused_variable() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let stored: soroban_sdk::Val = env
                    .storage()
                    .instance()
                    .get::<_, soroban_sdk::Val>(&0u32)
                    .unwrap();
                if soroban_sdk::Address::try_from_val(&env, &stored).is_err() {
                    panic!();
                }
                env.panic_with_error(soroban_sdk::Error::from_contract_error(103u32));
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("let _ : soroban_sdk :: Address"),
            "Still validate the stored type: {code}"
        );
        assert!(!code.contains("try_from_val"));
    }
    #[test]
    fn void_call_guards_become_typed_unit_results() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let transfer_result: soroban_sdk::Val = env.invoke_contract(&token, &symbol, args);
                if <()>::try_from_val(&env, &transfer_result).is_err() {
                    panic!();
                }
                next();
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("let _ : () = env . invoke_contract"),
            "{code}"
        );
        assert!(!code.contains("try_from_val"), "{code}");
    }
    #[test]
    fn void_cleanup_keeps_an_escaping_result_or_effectful_failure() {
        for body in ["panic!();", "emit();panic!();"] {
            let input=syn::parse_str(&format!("fn example(env:Env){{let transfer_result:soroban_sdk::Val=env.invoke_contract(&token,&symbol,args);if <()>::try_from_val(&env,&transfer_result).is_err(){{{body}}}inspect(transfer_result);}}")).unwrap();
            assert!(text(&clean(input)).contains("try_from_val"));
        }
    }
    #[test]
    fn symbolic_limits_and_atomic_parentheses_are_easier_to_read() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                inspect(170141183460469231731687303715884105727i128);
                inspect(-170141183460469231731687303715884105728i128);
                inspect(18446744073709551615u64);
                inspect(1000000u32);
                inspect(&(soroban_sdk::symbol_short!("balance")));
                if !(env.storage().instance().has(&0u32)) {
                    panic!();
                }
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("i128 :: MAX"), "{code}");
        assert!(code.contains("i128 :: MIN"), "{code}");
        assert!(code.contains("u64 :: MAX"), "{code}");
        assert!(code.contains("1_000_000u32"), "{code}");
        assert!(!code.contains("! (env"), "{code}");
        assert!(!code.contains("& (soroban_sdk :: symbol_short"), "{code}");
    }
    #[test]
    fn terminal_failure_branches_become_early_guards() {
        let input = syn::parse_quote!(
            fn example(env: Env, valid: bool) -> u32 {
                if valid {
                    let n = read();
                    n
                } else {
                    panic!()
                }
            }
        );
        let output = text(&clean(input));
        assert!(!output.contains("else"), "{output}");
        assert!(output.contains("read"));
        assert!(
            !output.contains("{ let n"),
            "A unique generated binding needs no extra scope: {output}"
        );
    }
    #[test]
    fn explicit_local_result_type_does_not_need_a_duplicate_turbofish() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                let result: soroban_sdk::Val =
                    env.invoke_contract::<soroban_sdk::Val>(&target, &symbol, args);
                inspect(result);
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("invoke_contract :: <"), "{code}");
    }
    #[test]
    fn early_guards_retain_a_scope_when_a_binding_shadows_an_outer_name() {
        let input = syn::parse_quote!(
            fn example(valid: bool) -> u32 {
                let n = 7u32;
                if valid {
                    let n = 2u32;
                    inspect(n);
                } else {
                    panic!()
                }
                n
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("{ let n = 2u32"),
            "Keep the inner binding scoped: {code}"
        );
    }
    #[test]
    fn proved_nested_return_conversions_become_typed_invocations() {
        let input = syn::parse_quote!(
            fn example(env: Env) -> i128 {
                let balance_result: soroban_sdk::Val =
                    env.invoke_contract::<soroban_sdk::Val>(&asset, &symbol, args);
                if i128::try_from_val(&env, &balance_result).is_err() {
                    panic!();
                }
                let balance: i128 = i128::try_from_val(&env, &balance_result).unwrap();
                balance
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("try_from_val"), "{code}");
        assert!(
            code.contains("let balance : i128 = env . invoke_contract"),
            "{code}"
        );
    }
    #[test]
    fn a_nested_return_guard_with_an_effect_is_not_folded() {
        let input = syn::parse_quote!(
            fn example(env: Env) -> i128 {
                let value: soroban_sdk::Val =
                    env.invoke_contract::<soroban_sdk::Val>(&asset, &symbol, args);
                if i128::try_from_val(&env, &value).is_err() {
                    emit_event();
                    panic!();
                }
                let balance: i128 = i128::try_from_val(&env, &value).unwrap();
                balance
            }
        );
        let code = text(&clean(input));
        assert!(code.contains("emit_event"));
        assert!(code.contains("try_from_val"));
    }
    #[test]
    fn shortened_sdk_generic_paths_do_not_force_vertical_type_lists() {
        let mut tree: syn::File = syn::parse_quote!(
            fn example(env: Env, target: Address, args: Vec<Val>) {
                let result = env.invoke_contract::<soroban_sdk::Val>(&target, &symbol, args);
            }
        );
        format_sdk_paths(&mut tree);
        let code = prettyplease::unparse(&tree);
        assert!(code.contains("invoke_contract::<Val>"), "{code}");
    }
    #[test]
    fn a_signed_wrapping_comparison_is_not_an_unsigned_overflow_check() {
        let input = syn::parse_quote!(
            fn example(count: i32, value: i32) -> i32 {
                if count.wrapping_add(value) < count {
                    panic!()
                } else {
                    count.wrapping_add(value)
                }
            }
        );
        let output = text(&clean(input));
        assert!(!output.contains("checked_add"));
    }
    #[test]
    fn a_missing_key_branch_with_an_extra_effect_is_not_folded_away() {
        let input = syn::parse_quote!(
            fn example(env: Env) {
                if env.storage().instance().has(&key) {
                    let count: u32 = env.storage().instance().get::<_, u32>(&key).unwrap();
                    env.storage()
                        .instance()
                        .set(&key, &count.wrapping_add(1u32));
                } else {
                    env.storage().instance().set(&key, &1u32);
                    emit_event();
                }
            }
        );
        let output = text(&clean(input));
        assert!(!output.contains("unwrap_or"));
        assert!(output.contains("emit_event"));
    }

    #[test]
    fn primitive_tail_returns_remove_only_redundant_storage_bindings() {
        let input = syn::parse_quote!(
            fn example(env: soroban_sdk::Env, key: soroban_sdk::Symbol) -> u32 {
                audit();
                if env.storage().instance().has(&key) {
                    let fee: u32 = env.storage().instance().get::<_, u32>(&key).unwrap();
                    fee
                } else {
                    let default_fee: u32 = 5000u32;
                    default_fee
                }
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("let fee"), "{code}");
        assert!(!code.contains("let default_fee"), "{code}");
        assert!(code.contains("audit () ; if env"), "{code}");
        assert!(
            code.contains("get :: < _ , u32 > (& key) . unwrap ()"),
            "{code}"
        );
        assert!(code.contains("else { 5000u32 }"), "{code}");
    }

    #[test]
    fn primitive_tail_returns_preserve_typed_defaults_and_storage_scopes() {
        for scope in ["instance", "persistent", "temporary"] {
            let input = syn::parse_str(&format!(
                "fn example(env:soroban_sdk::Env,key:soroban_sdk::Symbol)->u32{{let count:u32=env.storage().{scope}().get::<_,u32>(&key).unwrap_or(7u32);count}}"
            )).unwrap();
            let code = text(&clean(input));
            assert!(!code.contains("let count"), "{code}");
            assert!(code.contains("unwrap_or (7u32)"), "{code}");
            assert!(code.contains(&format!("{scope} ()")), "{code}");
        }
        let input = syn::parse_quote!(
            fn example(env: soroban_sdk::Env, key: soroban_sdk::Symbol) -> bool {
                let exists: bool = env.storage().persistent().has(&key);
                exists
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("let exists"), "{code}");
        assert!(code.contains("persistent () . has (& key)"), "{code}");
    }

    #[test]
    fn primitive_tail_returns_keep_inference_effects_and_temporary_lifetimes_explicit() {
        for body in [
            "let result:u32=unknown();result",
            "let result:u32=env.storage().instance().get(&key).unwrap();result",
            "let result:u32=env.storage().instance().get::<_,u32>(&key).unwrap_or(unknown());result",
            "let result:u32=env.storage().instance().get::<_,u32>(&make_key()).unwrap();result",
            "let result:u32=lock.borrow().len();result",
            "let result:u32=7;result",
            "let result:u32=7u32;record(result);result",
            "let result:u32=7u32;result;",
            "let mut result:u32=7u32;result",
            "#[allow(unused)] let result:u32=7u32;result",
            "let result:Custom=Custom::new();result",
            "let result:u32={let guard=lock();7u32};result",
        ] {
            let input=syn::parse_str(&format!("fn example(env:soroban_sdk::Env,key:soroban_sdk::Symbol)->u32{{{body}}}")).unwrap();
            let code = text(&clean(input));
            assert!(code.contains("let result") || code.contains("let mut result"), "{body}: {code}");
        }
    }

    #[test]
    fn primitive_tail_returns_keep_the_type_and_do_not_enter_other_function_scopes() {
        let input = syn::parse_quote!(
            fn example(env: soroban_sdk::Env, key: soroban_sdk::Symbol) -> u32 {
                let nested = |env: Custom| {
                    let count: u32 = env.storage().instance().get::<_, u32>(&key).unwrap();
                    count
                };
                let result: u32 = env.storage().instance().get::<_, u64>(&key).unwrap();
                result
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("let count"),
            "A closure has its own bindings: {code}"
        );
        assert!(
            code.contains("let result"),
            "The explicit type must match: {code}"
        );
    }

    #[test]
    fn primitive_tail_returns_are_idempotent_for_immediate_copy_aliases() {
        let input = syn::parse_quote!(
            fn example() -> u32 {
                let first: u32 = 7u32;
                let second: u32 = first;
                second
            }
        );
        let once = clean(input);
        let twice = clean(once.clone());
        assert_eq!(text(&once), text(&twice));
        assert!(!text(&once).contains("let"), "{}", text(&once));
    }

    #[test]
    fn primitive_tail_returns_reject_shadowed_sdk_receivers_in_all_patterns() {
        for body in [
            "if let Some(env) = unknown() { let result:u32=env.storage().instance().get::<_,u32>(&key).unwrap();result } else {0u32}",
            "match unknown() { Some(env) => {let result:u32=env.storage().instance().get::<_,u32>(&key).unwrap();result},None=>0u32}",
        ] {
            let input=syn::parse_str(&format!("fn example(env:soroban_sdk::Env,key:soroban_sdk::Symbol)->u32{{{body}}}")).unwrap();
            let code = text(&clean(input));
            assert!(code.contains("let result"), "{code}");
        }
    }

    #[test]
    fn primitive_tail_returns_resolve_the_actual_sdk_env_import() {
        let input = syn::parse_quote!(
            use soroban_sdk::{contract, contractimpl, Env, IntoVal};
            fn example(env: Env, key: soroban_sdk::Symbol) -> u32 {
                let fee: u32 = env.storage().instance().get::<_, u32>(&key).unwrap();
                fee
            }
        );
        let code = text(&clean(input));
        assert!(!code.contains("let fee"), "{code}");
        for import in [
            "",
            "use custom::Env;",
            "use custom::Thing as Env;",
            "struct Env;",
            "use custom::*;",
        ] {
            let input = syn::parse_str(&format!("{import} fn example(env:Env,key:soroban_sdk::Symbol)->u32{{let fee:u32=env.storage().instance().get::<_,u32>(&key).unwrap();fee}}")).unwrap();
            assert!(text(&clean(input)).contains("let fee"), "{import}");
        }
    }

    #[test]
    fn primitive_tail_returns_keep_local_type_resolution_boundaries_explicit() {
        let input = syn::parse_quote!(
            use soroban_sdk::Env;
            fn example(key: soroban_sdk::Symbol) -> u32 {
                struct Env;
                let env: Env = unknown();
                let fee: u32 = env.storage().instance().get::<_, u32>(&key).unwrap();
                fee
            }
        );
        let code = text(&clean(input));
        assert!(
            code.contains("let fee"),
            "Local items can redefine imported types: {code}"
        );
    }
}
