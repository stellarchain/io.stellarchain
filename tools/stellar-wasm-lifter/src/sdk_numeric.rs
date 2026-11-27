//! Presentation identities for signed 128-bit arithmetic lowered to two limbs.
//! Only immutable, unambiguously i128-typed operands and exact carry/borrow and
//! overflow expressions qualify. No hash, address, name, or source lookup.
use super::*;
use std::collections::HashMap;

fn normalized(e: &Expr) -> String {
    struct Strip;
    impl VisitMut for Strip {
        fn visit_expr_mut(&mut self, e: &mut Expr) {
            while let Expr::Paren(p) = e {
                *e = *p.expr.clone();
            }
            visit_mut::visit_expr_mut(self, e);
        }
    }
    let mut e = e.clone();
    Strip.visit_expr_mut(&mut e);
    text(&e)
}
fn parse(s: &str) -> Expr {
    syn::parse_str(s).expect("internal numeric identity")
}
fn hi(a: &str) -> String {
    format!("(({a} >> 64) as i64)")
}
fn lo(a: &str) -> String {
    format!("({a} as i64)")
}
fn unsigned(a: &str) -> String {
    format!("({a} as u64)")
}

struct Rewrite {
    rules: HashMap<String, Expr>,
    // A conditional expression over limb comparisons, with exact true/false
    // branch correspondence. Used to merge otherwise identical control flow.
    comparisons: HashMap<(String, String, String), Expr>,
}
impl Rewrite {
    fn add(&mut self, old: String, new: String) {
        self.rules.insert(normalized(&parse(&old)), parse(&new));
    }
    fn comparison(&mut self, outer: String, yes: String, no: String, result: String) {
        self.comparisons.insert(
            (
                normalized(&parse(&outer)),
                normalized(&parse(&yes)),
                normalized(&parse(&no)),
            ),
            parse(&result),
        );
    }
    fn function(sig: &syn::Signature, body: &mut syn::Block) {
        let mut names = HashMap::<String, Vec<bool>>::new();
        for arg in &sig.inputs {
            if let syn::FnArg::Typed(arg) = arg {
                if let Pat::Ident(p) = arg.pat.as_ref() {
                    names
                        .entry(p.ident.to_string())
                        .or_default()
                        .push(text(&arg.ty) == "i128" && p.mutability.is_none());
                }
            }
        }
        struct Bindings<'a>(&'a mut HashMap<String, Vec<bool>>);
        impl<'ast> Visit<'ast> for Bindings<'_> {
            fn visit_local(&mut self, l: &'ast syn::Local) {
                if let Some((l, name)) = local(&Stmt::Local(l.clone())) {
                    let typed = matches!(&l.pat, Pat::Type(p) if text(&p.ty)=="i128" && matches!(p.pat.as_ref(),Pat::Ident(i) if i.mutability.is_none()));
                    self.0.entry(name).or_default().push(typed);
                }
                visit::visit_local(self, l);
            }
        }
        Bindings(&mut names).visit_block(body);
        let mut names = names
            .into_iter()
            .filter_map(|(n, types)| types.iter().all(|x| *x).then_some(n))
            .collect::<Vec<_>>();
        names.sort();
        // Presentation is optional. Bound pairwise work on untrusted modules.
        if names.len() > 16 {
            return;
        }
        let mut r = Self {
            rules: HashMap::new(),
            comparisons: HashMap::new(),
        };
        let mut values = names.clone();
        for a in &names {
            for b in &names {
                let (ah, bh, al, bl) = (hi(a), hi(b), lo(a), lo(b));
                for (op, method) in [("add", "wrapping_add"), ("sub", "wrapping_sub")] {
                    let low = format!("({al}).{method}({bl})");
                    let high = if op == "add" {
                        format!("(i64::from(({low} as u64) < {})).wrapping_add(({ah}).wrapping_add({bh}))", unsigned(a))
                    } else {
                        format!(
                            "(({ah}).wrapping_sub({bh})).wrapping_sub(i64::from({} < {}))",
                            unsigned(a),
                            unsigned(b)
                        )
                    };
                    let overflow = if op == "add" {
                        format!("((({ah} ^ {bh}) ^ -1i64) & ({ah} ^ {high})) < 0i64")
                    } else {
                        format!("(({ah} ^ {bh}) & ({ah} ^ {high})) < 0i64")
                    };
                    let full = format!("({a}).{method}({b})");
                    r.add(overflow, format!("({a}).checked_{op}({b}).is_none()"));
                    r.add(
                        format!("(({high} as i128) << 64) | ({low} as u64 as i128)"),
                        full.clone(),
                    );
                    r.add(high, hi(&full));
                    r.add(low, lo(&full));
                    values.push(full);
                }
            }
        }
        for a in &names {
            r.add(format!("{} < 0i64", hi(a)), format!("{a} < 0i128"));
            r.add(format!("{} >= 0i64", hi(a)), format!("{a} >= 0i128"));
        }
        // Compare each recovered scalar with zero, and other scalar operands.
        for a in &values {
            r.add(format!("({} as u64)", lo(a)), unsigned(a));
            r.comparison(
                format!("{} == 0i64", hi(a)),
                format!("{} != 0i64", lo(a)),
                format!("{} > 0i64", hi(a)),
                format!("({a}) > 0i128"),
            );
            r.comparison(
                format!("{} == 0i64", hi(a)),
                format!("{} == 0i64", lo(a)),
                format!("{} < 0i64", hi(a)),
                format!("({a}) <= 0i128"),
            );
            r.comparison(
                format!("{} == 0i64", hi(a)),
                format!("{} == 0i64", lo(a)),
                format!("({a}) < 0i128"),
                format!("({a}) <= 0i128"),
            );
        }
        for a in &names {
            for b in &values {
                for op in ["<", "<=", ">", ">="] {
                    r.comparison(
                        format!("{} == {}", hi(a), hi(b)),
                        format!("{} {op} {}", unsigned(a), unsigned(b)),
                        format!("{} {op} {}", hi(a), hi(b)),
                        format!("({a}) {op} ({b})"),
                    );
                }
            }
        }
        // Child rewrites may expose a parent identity on the following pass.
        for _ in 0..4 {
            r.visit_block_mut(body);
        }
    }
}
impl VisitMut for Rewrite {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        if let Some(new) = self.rules.get(&normalized(e)) {
            *e = new.clone();
            return;
        }
        visit_mut::visit_expr_mut(self, e);
        if let Expr::If(outer) = e {
            let sole_if = |b: &syn::Block| -> Option<syn::ExprIf> {
                if b.stmts.len() != 1 {
                    return None;
                }
                if let Some(Expr::If(i)) = b.stmts.first().and_then(expr) {
                    Some(i.clone())
                } else {
                    None
                }
            };
            let replacement = (|| {
                let mut yes = sole_if(&outer.then_branch)?;
                let no = sole_if(else_block(outer)?)?;
                if normalized(&Expr::Block(syn::ExprBlock {
                    attrs: vec![],
                    label: None,
                    block: yes.then_branch.clone(),
                })) != normalized(&Expr::Block(syn::ExprBlock {
                    attrs: vec![],
                    label: None,
                    block: no.then_branch.clone(),
                })) || normalized(yes.else_branch.as_ref()?.1.as_ref())
                    != normalized(no.else_branch.as_ref()?.1.as_ref())
                {
                    return None;
                }
                let key = (
                    normalized(&outer.cond),
                    normalized(&yes.cond),
                    normalized(&no.cond),
                );
                yes.cond = Box::new(self.comparisons.get(&key)?.clone());
                Some(Expr::If(yes))
            })();
            if let Some(new) = replacement {
                *e = new;
            }
        }
    }
}
pub(super) fn clean(tree: &mut syn::File) {
    struct Functions;
    impl VisitMut for Functions {
        fn visit_item_fn_mut(&mut self, f: &mut syn::ItemFn) {
            Rewrite::function(&f.sig, &mut f.block);
        }
        fn visit_impl_item_fn_mut(&mut self, f: &mut syn::ImplItemFn) {
            Rewrite::function(&f.sig, &mut f.block);
        }
    }
    Functions.visit_file_mut(tree);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn complete_carry_and_overflow_identity_becomes_checked_add() {
        let mut f: syn::File = syn::parse_quote!(
            fn sum(a: i128, b: i128) -> bool {
                ((((a >> 64) as i64) ^ ((b >> 64) as i64)) ^ -1i64)
                    & (((a >> 64) as i64)
                        ^ i64::from(((a as i64).wrapping_add(b as i64) as u64) < (a as u64))
                            .wrapping_add(((a >> 64) as i64).wrapping_add((b >> 64) as i64)))
                    < 0i64
            }
        );
        clean(&mut f);
        assert!(text(&f).contains("checked_add"), "{}", text(&f));
    }
    #[test]
    fn altered_carry_or_unproven_types_cannot_become_checked_add() {
        for change in ["untyped", "carry"] {
            let mut f: syn::File = syn::parse_str(&format!("fn sum(a:{},b:i128)->bool {{ ((((a >> 64) as i64) ^ ((b >> 64) as i64)) ^ -1i64) & (((a >> 64) as i64) ^ i64::from(((a as i64).wrapping_add(b as i64) as u64) {} (a as u64)).wrapping_add(((a >> 64) as i64).wrapping_add((b >> 64) as i64))) < 0i64 }}",if change=="untyped"{"i64"}else{"i128"},if change=="carry"{"<="}else{"<"})).unwrap();
            clean(&mut f);
            assert!(!text(&f).contains("checked_add"));
        }
    }
}
