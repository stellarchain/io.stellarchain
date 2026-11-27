//! SDK Address implements equality/ordering through the same Ord::cmp call.
//! Collapse only a complete, single-use {-1, 0, 1} encoding immediately tested
//! against zero. Clones, operands, evaluation order and guards stay explicit.
use super::*;

fn plain(e: &Expr) -> Option<&Expr> {
    match e {
        Expr::Paren(p) if p.attrs.is_empty() => plain(&p.expr),
        Expr::Group(g) if g.attrs.is_empty() => plain(&g.expr),
        Expr::Paren(_) | Expr::Group(_) => None,
        e => Some(e),
    }
}
fn integer(e: &Expr) -> Option<i64> {
    match plain(e)? {
        Expr::Lit(syn::ExprLit {
            attrs,
            lit: syn::Lit::Int(n),
        }) if attrs.is_empty() && n.suffix() == "i64" => n.base10_parse().ok(),
        Expr::Unary(u) if u.attrs.is_empty() && matches!(u.op, syn::UnOp::Neg(_)) => {
            integer(&u.expr)?.checked_neg()
        }
        _ => None,
    }
}
fn address(e: &Expr, ctx: &Context) -> bool {
    match plain(e) {
        Some(Expr::Path(p)) if p.attrs.is_empty() => ctx
            .ty(e)
            .is_some_and(|t| text(t) == "soroban_sdk :: Address"),
        Some(Expr::MethodCall(m))
            if m.attrs.is_empty()
                && m.method == "clone"
                && m.turbofish.is_none()
                && m.args.is_empty() =>
        {
            address(&m.receiver, ctx)
        }
        _ => false,
    }
}
struct Comparisons<'a>(&'a Context);
impl VisitMut for Comparisons<'_> {
    fn visit_block_mut(&mut self, block: &mut syn::Block) {
        visit_mut::visit_block_mut(self, block);
        let mut index = 0;
        while index + 1 < block.stmts.len() {
            let replacement = (|| {
                let (binding, name) = local(&block.stmts[index])?;
                if !binding.attrs.is_empty() || count_name_uses(block, &name) != 1 {
                    return None;
                }
                let Pat::Type(pat) = &binding.pat else {
                    return None;
                };
                let Pat::Ident(ident) = pat.pat.as_ref() else {
                    return None;
                };
                if !pat.attrs.is_empty()
                    || !ident.attrs.is_empty()
                    || text(&pat.ty) != "i64"
                    || ident.mutability.is_some()
                    || ident.by_ref.is_some()
                {
                    return None;
                }
                let init = binding.init.as_ref()?;
                if init.diverge.is_some() {
                    return None;
                }
                let Expr::Match(encoded) = plain(&init.expr)? else {
                    return None;
                };
                if !encoded.attrs.is_empty() || encoded.arms.len() != 3 {
                    return None;
                }
                for (variant, value) in [("Less", -1), ("Equal", 0), ("Greater", 1)] {
                    // Compare the complete path; arbitrary enum names cannot
                    // prove an Address::cmp result or a numeric ordering code.
                    let expected = format!("core :: cmp :: Ordering :: {variant}");
                    let arms = encoded
                        .arms
                        .iter()
                        .filter(|a| text(&a.pat) == expected)
                        .collect::<Vec<_>>();
                    let [arm] = arms.as_slice() else { return None };
                    if !arm.attrs.is_empty()
                        || arm.guard.is_some()
                        || integer(&arm.body) != Some(value)
                    {
                        return None;
                    }
                }
                let Expr::MethodCall(cmp) = plain(&encoded.expr)? else {
                    return None;
                };
                if cmp.method != "cmp"
                    || !cmp.attrs.is_empty()
                    || cmp.turbofish.is_some()
                    || cmp.args.len() != 1
                    || !address(&cmp.receiver, self.0)
                {
                    return None;
                }
                let Expr::Reference(right) = plain(&cmp.args[0])? else {
                    return None;
                };
                if !right.attrs.is_empty()
                    || right.mutability.is_some()
                    || !address(&right.expr, self.0)
                {
                    return None;
                }
                let Stmt::Expr(Expr::If(branch), _) = &block.stmts[index + 1] else {
                    return None;
                };
                let Expr::Binary(condition) = plain(&branch.cond)? else {
                    return None;
                };
                if !condition.attrs.is_empty()
                    || !matches!(plain(&condition.left)?,Expr::Path(p)if p.attrs.is_empty() && p.path.is_ident(&name))
                    || integer(&condition.right) != Some(0)
                {
                    return None;
                }
                if !matches!(
                    condition.op,
                    syn::BinOp::Eq(_)
                        | syn::BinOp::Ne(_)
                        | syn::BinOp::Lt(_)
                        | syn::BinOp::Le(_)
                        | syn::BinOp::Gt(_)
                        | syn::BinOp::Ge(_)
                ) {
                    return None;
                }
                let mut condition = condition.clone();
                condition.left = cmp.receiver.clone();
                condition.right = right.expr.clone();
                let mut next = block.stmts[index + 1].clone();
                let Stmt::Expr(Expr::If(branch), _) = &mut next else {
                    return None;
                };
                *branch.cond = Expr::Binary(condition);
                Some(next)
            })();
            if let Some(next) = replacement {
                block.stmts.splice(index..=index + 1, [next]);
            } else {
                index += 1;
            }
        }
    }
}
pub(super) fn clean(ctx: &Context, body: &mut syn::Block) {
    Comparisons(ctx).visit_block_mut(body);
}
