//! SDK tuple calls and small control-flow identities. Types must be known and
//! immutable. Unknown values and evaluation-order-sensitive expressions stay
//! in their explicit form.
use super::*;
use std::collections::HashMap;
#[path = "sdk_clients.rs"]
mod clients;
#[path = "sdk_comparisons.rs"]
mod comparisons;
#[path = "sdk_expressive.rs"]
mod expressive;
#[path = "sdk_returns.rs"]
mod returns;

fn bare(e: &Expr) -> &Expr {
    match e {
        Expr::Paren(p) => bare(&p.expr),
        Expr::Group(p) => bare(&p.expr),
        _ => e,
    }
}
fn primitive(t: &syn::Type) -> bool {
    matches!(
        text(t).as_str(),
        "i32" | "u32" | "i64" | "u64" | "i128" | "u128"
    )
}
fn copy_type(t: &syn::Type) -> bool {
    primitive(t) || matches!(text(t).as_str(), "bool" | "soroban_sdk :: Val")
}
fn wire_type(t: &syn::Type) -> bool {
    copy_type(t)
        || matches!(t,syn::Type::Path(p)if p.qself.is_none() && p.path.segments.len()==2 && p.path.segments[0].ident=="soroban_sdk" && matches!(p.path.segments[1].ident.to_string().as_str(),"Address"|"Bytes"|"BytesN"|"String"|"Symbol"|"Vec"|"Map"))
}
#[derive(Default)]
struct Context {
    types: HashMap<String, syn::Type>,
}
impl Context {
    fn new(sig: &syn::Signature, body: &syn::Block) -> Self {
        let mut bindings = HashMap::<String, Vec<Option<syn::Type>>>::new();
        fn add(map: &mut HashMap<String, Vec<Option<syn::Type>>>, pat: &Pat) {
            let (pat, ty) = match pat {
                Pat::Type(p) => (p.pat.as_ref(), Some(*p.ty.clone())),
                p => (p, None),
            };
            if let Pat::Ident(i) = pat {
                map.entry(i.ident.to_string()).or_default().push(
                    if i.mutability.is_none() && i.by_ref.is_none() {
                        ty
                    } else {
                        None
                    },
                );
            }
        }
        for a in &sig.inputs {
            if let syn::FnArg::Typed(a) = a {
                add(
                    &mut bindings,
                    &Pat::Type(syn::PatType {
                        attrs: vec![],
                        pat: a.pat.clone(),
                        colon_token: Default::default(),
                        ty: a.ty.clone(),
                    }),
                );
            }
        }
        struct Bindings<'a>(&'a mut HashMap<String, Vec<Option<syn::Type>>>);
        impl<'ast> Visit<'ast> for Bindings<'_> {
            fn visit_local(&mut self, l: &'ast syn::Local) {
                add(self.0, &l.pat);
                visit::visit_local(self, l);
            }
        }
        Bindings(&mut bindings).visit_block(body);
        Self {
            types: bindings
                .into_iter()
                .filter_map(|(n, t)| {
                    if t.len() == 1 {
                        t.into_iter().next().flatten().map(|t| (n, t))
                    } else {
                        None
                    }
                })
                .collect(),
        }
    }
    fn ty(&self, e: &Expr) -> Option<&syn::Type> {
        if let Expr::Path(p) = bare(e) {
            self.types.get(&p.path.get_ident()?.to_string())
        } else {
            None
        }
    }
    fn numeric(&self, e: &Expr) -> bool {
        match bare(e) {
            Expr::Path(p) => {
                self.ty(e).is_some_and(primitive)
                    || matches!(
                        text(p).as_str(),
                        "i32 :: MAX"
                            | "i32 :: MIN"
                            | "u32 :: MAX"
                            | "i64 :: MAX"
                            | "i64 :: MIN"
                            | "u64 :: MAX"
                            | "i128 :: MAX"
                            | "i128 :: MIN"
                            | "u128 :: MAX"
                    )
            }
            Expr::Lit(syn::ExprLit {
                lit: syn::Lit::Int(n),
                ..
            }) => matches!(n.suffix(), "i32" | "u32" | "i64" | "u64" | "i128" | "u128"),
            Expr::Unary(u) if matches!(u.op, syn::UnOp::Neg(_)) => self.numeric(&u.expr),
            Expr::MethodCall(m) => {
                matches!(
                    m.method.to_string().as_str(),
                    "wrapping_add" | "wrapping_sub" | "wrapping_mul"
                ) && m.args.len() == 1
                    && self.numeric(&m.receiver)
                    && self.numeric(&m.args[0])
            }
            _ => false,
        }
    }
    fn atom(&self, e: &Expr) -> Option<Expr> {
        let e = bare(e);
        if let Some(ty) = self.ty(e) {
            if !wire_type(ty) {
                return None;
            }
            return Some(if copy_type(ty) {
                e.clone()
            } else {
                syn::parse_quote!(&#e)
            });
        }
        if self.numeric(e)
            || matches!(
                e,
                Expr::Lit(syn::ExprLit {
                    lit: syn::Lit::Bool(_),
                    ..
                })
            )
        {
            return Some(e.clone());
        }
        if let Expr::MethodCall(m) = e {
            if m.method == "clone"
                && m.args.is_empty()
                && self.ty(&m.receiver).is_some_and(wire_type)
            {
                return self.atom(&m.receiver);
            }
        }
        None
    }
    fn vector(&self, e: &Expr, element: Option<&syn::Type>) -> Option<Expr> {
        let Expr::Call(call) = bare(e) else {
            return None;
        };
        let Expr::Path(path) = call.func.as_ref() else {
            return None;
        };
        if path.qself.is_some()
            || path.path.segments.len() != 3
            || path.path.segments[0].ident != "soroban_sdk"
            || path.path.segments[1].ident != "Vec"
            || path.path.segments[2].ident != "from_array"
            || call.args.len() != 2
            || !same(&call.args[0], &syn::parse_str::<Expr>("&env").unwrap())
        {
            return None;
        }
        let Expr::Array(array) = bare(&call.args[1]) else {
            return None;
        };
        // SDK 28 implements tuple -> Vec<Val> for arities 0 through 13.
        if array.elems.len() > 13 {
            return None;
        }
        let mut atoms = Vec::new();
        for e in &array.elems {
            let atom = if let Expr::MethodCall(m) = bare(e) {
                if m.method == "into_val"
                    && m.args.len() == 1
                    && same(&m.args[0], &syn::parse_str::<Expr>("&env").unwrap())
                {
                    self.atom(&m.receiver)?
                } else {
                    self.raw_element(e, element)?
                }
            } else {
                self.raw_element(e, element)?
            };
            atoms.push(atom);
        }
        let mut elems = syn::punctuated::Punctuated::from_iter(atoms);
        if elems.len() == 1 {
            elems.push_punct(Default::default());
        }
        let tuple = Expr::Tuple(syn::ExprTuple {
            attrs: vec![],
            paren_token: Default::default(),
            elems,
        });
        Some(syn::parse_quote!(#tuple.into_val(&env)))
    }
    fn raw_element(&self, e: &Expr, element: Option<&syn::Type>) -> Option<Expr> {
        let v = match bare(e) {
            Expr::MethodCall(m) if m.method == "clone" && m.args.is_empty() => m.receiver.as_ref(),
            e => e,
        };
        let ty = self.ty(v)?;
        if element.is_some_and(|t| same(t, ty))
            || element.is_none() && text(ty) == "soroban_sdk :: Val"
        {
            self.atom(e)
        } else {
            None
        }
    }
}
fn invoke_mut(s: &mut Stmt) -> Option<&mut syn::ExprMethodCall> {
    let e = match s {
        Stmt::Local(l) => l.init.as_mut()?.expr.as_mut(),
        Stmt::Expr(e, _) => e,
        _ => return None,
    };
    let Expr::MethodCall(m) = e else {
        return None;
    };
    (m.method == "invoke_contract"
        && m.args.len() == 3
        && matches!(m.receiver.as_ref(),Expr::Path(p)if p.path.is_ident("env")))
    .then_some(m)
}
fn call_ref(e: &Expr) -> bool {
    if let Expr::Reference(r) = bare(e) {
        matches!(bare(&r.expr), Expr::Path(_))
            || matches!(bare(&r.expr),Expr::Macro(m)if m.mac.path.segments.last().is_some_and(|p|p.ident=="symbol_short"))
    } else {
        false
    }
}
struct Calls<'a>(&'a Context);
impl VisitMut for Calls<'_> {
    fn visit_expr_method_call_mut(&mut self, m: &mut syn::ExprMethodCall) {
        visit_mut::visit_expr_method_call_mut(self, m);
        if m.method == "invoke_contract"
            && m.args.len() == 3
            && matches!(m.receiver.as_ref(),Expr::Path(p)if p.path.is_ident("env"))
        {
            if let Some(tuple) = self.0.vector(&m.args[2], None) {
                m.args[2] = tuple;
            }
        }
    }
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let mut i = 0;
        while i + 1 < b.stmts.len() {
            let replacement = (|| {
                let (l, name) = local(&b.stmts[i])?;
                let ty = self.0.types.get(&name)?;
                let syn::Type::Path(t) = ty else {
                    return None;
                };
                if t.path.segments.len() != 2
                    || t.path.segments[0].ident != "soroban_sdk"
                    || t.path.segments[1].ident != "Vec"
                {
                    return None;
                }
                let syn::PathArguments::AngleBracketed(args) = &t.path.segments[1].arguments else {
                    return None;
                };
                if args.args.len() != 1 {
                    return None;
                }
                let syn::GenericArgument::Type(element) = &args.args[0] else {
                    return None;
                };
                let tuple = self.0.vector(&l.init.as_ref()?.expr, Some(element))?;
                let rest = syn::Block {
                    brace_token: Default::default(),
                    stmts: b.stmts[i + 1..].to_vec(),
                };
                if count_name_uses(&rest, &name) != 1 {
                    return None;
                }
                let mut next = b.stmts[i + 1].clone();
                let call = invoke_mut(&mut next)?;
                if !call_ref(&call.args[0]) || !call_ref(&call.args[1]) {
                    return None;
                }
                if !matches!(bare(&call.args[2]),Expr::MethodCall(m)if m.method=="to_vals"&&m.args.is_empty()&&matches!(bare(&m.receiver),Expr::Path(p)if p.path.is_ident(&name)))
                {
                    return None;
                }
                call.args[2] = tuple;
                Some(next)
            })();
            if let Some(next) = replacement {
                b.stmts.splice(i..i + 2, [next]);
            } else {
                i += 1;
            }
        }
    }
}
struct Flow<'a>(&'a Context);
impl VisitMut for Flow<'_> {
    fn visit_block_mut(&mut self, b: &mut syn::Block) {
        visit_mut::visit_block_mut(self, b);
        let checked = (|| {
            let n = b.stmts.len();
            if n < 3 {
                return None;
            }
            if !matches!(b.stmts.last(), Some(Stmt::Expr(_, None))) {
                return None;
            }
            let (result, name) = local(&b.stmts[n - 2])?;
            let Pat::Type(p) = &result.pat else {
                return None;
            };
            if !primitive(&p.ty)
                || !self.0.types.contains_key(&name)
                || !matches!(expr(&b.stmts[n-1]),Some(Expr::Path(p))if p.path.is_ident(&name))
            {
                return None;
            }
            let Expr::MethodCall(wrap) = bare(&result.init.as_ref()?.expr) else {
                return None;
            };
            let checked_name = match wrap.method.to_string().as_str() {
                "wrapping_add" => "checked_add",
                "wrapping_sub" => "checked_sub",
                "wrapping_mul" => "checked_mul",
                _ => return None,
            };
            if wrap.args.len() != 1
                || !self.0.ty(&wrap.receiver).is_some_and(|t| same(t, &p.ty))
                || !self.0.numeric(&wrap.args[0])
                || !matches!(bare(&wrap.receiver), Expr::Path(_))
            {
                return None;
            }
            // Prevent folding a mixed-type or effectful argument into the guard.
            if let Some(t) = self.0.ty(&wrap.args[0]) {
                if !same(t, &p.ty) {
                    return None;
                }
            }
            let Expr::If(guard) = expr(&b.stmts[n - 3])? else {
                return None;
            };
            if guard.else_branch.is_some() || !panic_block(&guard.then_branch) {
                return None;
            }
            let mut call = wrap.clone();
            call.method = syn::Ident::new(checked_name, call.method.span());
            let expected: Expr = syn::parse_quote!(#call.is_none());
            if !same(&guard.cond, &expected) {
                return None;
            }
            Some((n, syn::parse_quote!(#call.unwrap())))
        })();
        if let Some((n, return_expr)) = checked {
            b.stmts.splice(n - 3.., [Stmt::Expr(return_expr, None)]);
        }
        let hoist = (|| {
            if !matches!(b.stmts.last(), Some(Stmt::Expr(_, None))) {
                return None;
            }
            let Expr::If(branch) = expr(b.stmts.last()?)? else {
                return None;
            };
            let other = else_block(branch)?;
            if other.stmts.len() != 1 || branch.then_branch.stmts.len() < 2 {
                return None;
            }
            let tail = expr(&other.stmts[0])?;
            let Expr::Path(path) = tail else {
                return None;
            };
            let name = path.path.get_ident()?.to_string();
            if !self.0.types.get(&name).is_some_and(copy_type)
                || !same(expr(branch.then_branch.stmts.last()?)?, tail)
            {
                return None;
            }
            let mut branch = branch.clone();
            branch.then_branch.stmts.pop();
            branch.else_branch = None;
            Some((branch, tail.clone()))
        })();
        if let Some((branch, tail)) = hoist {
            let n = b.stmts.len();
            b.stmts.splice(
                n - 1..,
                [Stmt::Expr(Expr::If(branch), None), Stmt::Expr(tail, None)],
            );
        }
    }
}
pub(super) fn clean(tree: &mut syn::File) {
    struct Functions;
    impl VisitMut for Functions {
        fn visit_item_fn_mut(&mut self, f: &mut syn::ItemFn) {
            let ctx = Context::new(&f.sig, &f.block);
            Calls(&ctx).visit_block_mut(&mut f.block);
            Flow(&ctx).visit_block_mut(&mut f.block);
            clients::clean(&ctx, &f.sig, &mut f.block);
            expressive::clean(&f.sig, &mut f.block);
        }
        fn visit_impl_item_fn_mut(&mut self, f: &mut syn::ImplItemFn) {
            let ctx = Context::new(&f.sig, &f.block);
            Calls(&ctx).visit_block_mut(&mut f.block);
            Flow(&ctx).visit_block_mut(&mut f.block);
            clients::clean(&ctx, &f.sig, &mut f.block);
            expressive::clean(&f.sig, &mut f.block);
        }
    }
    Functions.visit_file_mut(tree);
}

pub(super) fn clean_comparisons(tree: &mut syn::File) {
    struct Functions;
    impl VisitMut for Functions {
        fn visit_item_fn_mut(&mut self, f: &mut syn::ItemFn) {
            comparisons::clean(&Context::new(&f.sig, &f.block), &mut f.block);
        }
        fn visit_impl_item_fn_mut(&mut self, f: &mut syn::ImplItemFn) {
            comparisons::clean(&Context::new(&f.sig, &f.block), &mut f.block);
        }
    }
    Functions.visit_file_mut(tree);
    returns::clean(tree);
}
