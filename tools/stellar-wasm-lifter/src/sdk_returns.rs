//! Remove immediate primitive return aliases only when the initializer's exact
//! type and temporary behavior are known. Arbitrary calls/guards stay explicit.
use super::*;

fn plain(e: &Expr) -> Option<&Expr> {
    match e {
        Expr::Paren(p) if p.attrs.is_empty() => plain(&p.expr),
        Expr::Group(g) if g.attrs.is_empty() => plain(&g.expr),
        Expr::Paren(_) | Expr::Group(_) => None,
        e => Some(e),
    }
}
fn scalar(t: &syn::Type) -> bool {
    primitive(t) || text(t) == "bool"
}
fn reference(e: &Expr) -> bool {
    matches!(plain(e), Some(Expr::Reference(r))
        if r.attrs.is_empty() && r.mutability.is_none()
        && matches!(plain(&r.expr), Some(Expr::Path(p))
            if p.attrs.is_empty() && p.path.get_ident().is_some()))
}
fn storage(e: &Expr, ctx: &Context) -> bool {
    let Some(Expr::MethodCall(scope)) = plain(e) else {
        return false;
    };
    let Some(Expr::MethodCall(storage)) = plain(&scope.receiver) else {
        return false;
    };
    scope.attrs.is_empty()
        && scope.turbofish.is_none()
        && scope.args.is_empty()
        && matches!(
            scope.method.to_string().as_str(),
            "instance" | "persistent" | "temporary"
        )
        && storage.attrs.is_empty()
        && storage.turbofish.is_none()
        && storage.method == "storage"
        && storage.args.is_empty()
        && matches!(plain(&storage.receiver), Some(Expr::Path(p))
            if p.attrs.is_empty() && p.path.is_ident("env"))
        && ctx
            .ty(&storage.receiver)
            .is_some_and(|t| text(t) == "soroban_sdk :: Env")
}
fn value(e: &Expr, ty: &syn::Type, ctx: &Context) -> bool {
    match plain(e) {
        Some(Expr::Lit(l)) if l.attrs.is_empty() => match &l.lit {
            syn::Lit::Int(n) => n.suffix() == text(ty),
            syn::Lit::Bool(_) => text(ty) == "bool",
            _ => false,
        },
        Some(Expr::Path(p)) if p.attrs.is_empty() => ctx.ty(e).is_some_and(|t| same(t, ty)),
        _ => false,
    }
}
fn initializer(e: &Expr, ty: &syn::Type, ctx: &Context) -> bool {
    if value(e, ty, ctx) {
        return true;
    }
    let Some(Expr::MethodCall(m)) = plain(e) else {
        return false;
    };
    if !m.attrs.is_empty() || m.turbofish.is_some() {
        return false;
    }
    if text(ty) == "bool" && m.method == "has" && m.args.len() == 1 {
        return storage(&m.receiver, ctx) && reference(&m.args[0]);
    }
    if !((m.method == "unwrap" && m.args.is_empty())
        || (m.method == "unwrap_or" && m.args.len() == 1 && value(&m.args[0], ty, ctx)))
    {
        return false;
    }
    let Some(Expr::MethodCall(get)) = plain(&m.receiver) else {
        return false;
    };
    let Some(args) = &get.turbofish else {
        return false;
    };
    get.attrs.is_empty()
        && get.method == "get"
        && get.args.len() == 1
        && reference(&get.args[0])
        && storage(&get.receiver, ctx)
        && args.args.len() == 2
        && matches!(
            &args.args[0],
            syn::GenericArgument::Type(syn::Type::Infer(_))
        )
        && matches!(&args.args[1], syn::GenericArgument::Type(t) if same(t, ty))
}
struct Returns(Context);
impl VisitMut for Returns {
    // Closures, async/const blocks and nested items have independent bindings
    // and possibly different drop rules. The outer context cannot prove them.
    fn visit_expr_closure_mut(&mut self, _: &mut syn::ExprClosure) {}
    fn visit_expr_async_mut(&mut self, _: &mut syn::ExprAsync) {}
    fn visit_expr_const_mut(&mut self, _: &mut syn::ExprConst) {}
    fn visit_item_mut(&mut self, _: &mut syn::Item) {}
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        visit_mut::visit_block_mut(self, block);
        loop {
            let replacement = (|| {
                let n = block.stmts.len();
                let [Stmt::Local(binding), Stmt::Expr(tail, None)] =
                    block.stmts.get(n.checked_sub(2)?..)?
                else {
                    return None;
                };
                let Pat::Type(pat) = &binding.pat else {
                    return None;
                };
                let Pat::Ident(name) = pat.pat.as_ref() else {
                    return None;
                };
                let init = binding.init.as_ref()?;
                if !binding.attrs.is_empty()
                    || !pat.attrs.is_empty()
                    || !name.attrs.is_empty()
                    || name.mutability.is_some()
                    || name.by_ref.is_some()
                    || name.subpat.is_some()
                    || init.diverge.is_some()
                    || !scalar(&pat.ty)
                    || !self
                        .0
                        .types
                        .get(&name.ident.to_string())
                        .is_some_and(|t| same(t, &pat.ty))
                    || !matches!(plain(tail), Some(Expr::Path(p)) if p.attrs.is_empty() && p.path.is_ident(&name.ident))
                    || count_name_uses(block, &name.ident.to_string()) != 1
                    || !initializer(&init.expr, &pat.ty, &self.0)
                {
                    return None;
                }
                Some((n, *init.expr.clone()))
            })();
            let Some((n, expression)) = replacement else {
                break;
            };
            block.stmts.splice(n - 2.., [Stmt::Expr(expression, None)]);
        }
    }
}
fn clean_function(sig: &syn::Signature, body: &mut syn::Block, sdk_env_import: bool) {
    let mut ctx = Context::new(sig, body);
    // Include match/if-let/for/closure patterns, not just typed local bindings.
    // A shadowed receiver must never inherit the outer SDK type.
    #[derive(Default)]
    struct Bindings {
        names: HashMap<String, usize>,
        scoped_items: bool,
    }
    impl<'ast> Visit<'ast> for Bindings {
        fn visit_pat_ident(&mut self, p: &'ast syn::PatIdent) {
            *self.names.entry(p.ident.to_string()).or_default() += 1;
            visit::visit_pat_ident(self, p);
        }
        fn visit_item(&mut self, _: &'ast syn::Item) {
            self.scoped_items = true;
        }
    }
    let mut bindings = Bindings::default();
    bindings.visit_signature(sig);
    bindings.visit_block(body);
    if bindings.scoped_items {
        return;
    }
    ctx.types
        .retain(|name, _| bindings.names.get(name) == Some(&1));
    if sdk_env_import && sig.generics.params.is_empty() {
        if let Some(ty) = ctx.types.get_mut("env") {
            if text(ty) == "Env" {
                *ty = syn::parse_quote!(soroban_sdk::Env);
            }
        }
    }
    Returns(ctx).visit_block_mut(body);
}

fn imports_sdk_env(tree: &syn::File) -> bool {
    fn inspect(use_tree: &syn::UseTree, path: &mut Vec<String>, bindings: &mut Vec<bool>) {
        match use_tree {
            syn::UseTree::Path(p) => {
                path.push(p.ident.to_string());
                inspect(&p.tree, path, bindings);
                path.pop();
            }
            syn::UseTree::Group(g) => {
                for t in &g.items {
                    inspect(t, path, bindings);
                }
            }
            syn::UseTree::Name(n) if n.ident == "Env" => bindings.push(path == &["soroban_sdk"]),
            syn::UseTree::Rename(n) if n.rename == "Env" => bindings.push(false),
            syn::UseTree::Glob(_) => bindings.push(false),
            _ => (),
        }
    }
    let mut bindings = Vec::new();
    for item in &tree.items {
        match item {
            syn::Item::Use(u) => {
                if !u.attrs.is_empty() {
                    return false;
                }
                inspect(&u.tree, &mut Vec::new(), &mut bindings);
            }
            syn::Item::Struct(i) if i.ident == "Env" => return false,
            syn::Item::Enum(i) if i.ident == "Env" => return false,
            syn::Item::Union(i) if i.ident == "Env" => return false,
            syn::Item::Type(i) if i.ident == "Env" => return false,
            syn::Item::Mod(i) if i.ident == "Env" || i.ident == "soroban_sdk" => return false,
            syn::Item::ExternCrate(i)
                if i.rename
                    .as_ref()
                    .is_some_and(|(_, n)| n == "Env" || n == "soroban_sdk") =>
            {
                return false
            }
            _ => (),
        }
    }
    bindings == [true]
}

pub(super) fn clean(tree: &mut syn::File) {
    let imported = imports_sdk_env(tree);
    // Generated methods live at the root. Nested modules resolve imports
    // independently, so this pass deliberately does not descend into them.
    for item in &mut tree.items {
        match item {
            syn::Item::Fn(f) => clean_function(&f.sig, &mut f.block, imported),
            syn::Item::Impl(i) if i.generics.params.is_empty() => {
                for item in &mut i.items {
                    if let syn::ImplItem::Fn(f) = item {
                        clean_function(&f.sig, &mut f.block, imported);
                    }
                }
            }
            _ => (),
        }
    }
}
