use crate::engine::function::FunctionBlock;
use crate::engine::pattern::Pattern;
use std::collections::HashMap;

/// Pattern pentru eliminarea conversiilor val_from_i64/val_to_i64 inutile
///
/// Detectează și elimină:
/// - `val_to_i64(x.into_val(&env))` → poate fi înlocuit cu tracking direct
/// - `T::from_val(env, &val_from_i64(v))` → v reprezintă deja un T
/// - Conversion chains redundante
pub struct ConversionEliminationPattern;

impl ConversionEliminationPattern {
    pub fn new() -> Self {
        Self
    }

    /// Detectează și elimină conversii redundante: val_to_i64(val_from_i64(x)) → x
    fn simplify_double_conversion(line: &str) -> Option<String> {
        use syn::visit::Visit;
        let statement: syn::Stmt = syn::parse_str(line).ok()?;
        let mut conversions = RawRoundtrips { edits: Vec::new() };
        conversions.visit_stmt(&statement);
        if conversions.edits.is_empty() {
            return None;
        }
        crate::engine::source_edits::replace(line, conversions.edits)
    }

    /// Detectează pattern-ul: val_to_i64(something.into_val(&env))
    /// Returns: Some(variable_name) dacă pattern-ul este detectat
    fn extract_into_val_conversion(line: &str) -> Option<String> {
        // Pattern: val_to_i64(var.into_val(&env))
        if !line.contains("val_to_i64(") || !line.contains(".into_val(&env))") {
            return None;
        }

        // Extract: val_to_i64(XXXX.into_val(&env))
        let start = line.find("val_to_i64(")?;
        let after_start = &line[start + "val_to_i64(".len()..];
        let end = after_start.find(".into_val(&env))")?;
        let var_name = after_start[..end].trim();

        Some(var_name.to_string())
    }

    fn extract_type_name_before_anchor(line: &str, anchor: &str) -> Option<String> {
        let anchor_pos = line.find(anchor)?;
        let before = &line[..anchor_pos];
        let mut start = 0usize;
        for (idx, ch) in before.char_indices().rev() {
            if matches!(
                ch,
                '=' | '('
                    | ')'
                    | '{'
                    | '}'
                    | '['
                    | ']'
                    | '|'
                    | '&'
                    | '!'
                    | '+'
                    | '-'
                    | '*'
                    | '/'
                    | ';'
            ) {
                start = idx + 1;
                break;
            }
        }
        let candidate = before[start..].trim();
        if candidate.is_empty() {
            return None;
        }
        Some(Self::normalize_type_name(candidate))
    }

    /// Detectează pattern-ul: T::from_val(env, &val_from_i64(var))
    /// Returns: Some((type_name, var_name))
    fn extract_from_val_conversion(line: &str) -> Option<(String, String)> {
        // Pattern: Type::from_val(env, &val_from_i64(var))
        if !line.contains("::from_val(") || !line.contains("&val_from_i64(") {
            return None;
        }

        let type_name = Self::extract_type_name_before_anchor(line, "::from_val(")?;

        // Extract var: &val_from_i64(XXXX)
        let val_from_start = line.find("&val_from_i64(")?;
        let after_val_from = &line[val_from_start + "&val_from_i64(".len()..];
        let paren_end = after_val_from.find(')')?;
        let var_name = after_val_from[..paren_end].trim().to_string();

        Some((type_name, var_name))
    }

    /// Detectează type checks: (Type::try_from_val(env, &val_from_i64(var)).is_ok())
    fn extract_type_check(line: &str) -> Option<(String, String)> {
        if !line.contains("::try_from_val(") || !line.contains("&val_from_i64(") {
            return None;
        }

        let type_name = Self::extract_type_name_before_anchor(line, "::try_from_val(")?;

        // Extract var
        let val_from_start = line.find("&val_from_i64(")?;
        let after_val_from = &line[val_from_start + "&val_from_i64(".len()..];
        let paren_end = after_val_from.find(')')?;
        let var_name = after_val_from[..paren_end].trim();

        Some((type_name, var_name.to_string()))
    }

    fn normalize_type_name(raw: &str) -> String {
        let mut s = raw.trim().to_string();
        while matches!(
            s.chars().next(),
            Some('(' | '!' | '&' | '[' | '{' | '|' | '+' | '-' | '*')
        ) {
            s.remove(0);
        }
        while matches!(
            s.chars().last(),
            Some(')' | ']' | '}' | ',' | ';' | ':' | '|' | '&' | '!')
        ) {
            s.pop();
        }
        // Drop trailing unmatched angle brackets caused by partial parsing.
        let mut balance = 0i32;
        let mut cleaned = String::new();
        for ch in s.chars() {
            if ch == '<' {
                balance += 1;
                cleaned.push(ch);
            } else if ch == '>' {
                if balance > 0 {
                    balance -= 1;
                    cleaned.push(ch);
                }
            } else {
                cleaned.push(ch);
            }
        }
        let mut out = cleaned.trim().to_string();
        if !out.contains('<') {
            while out.ends_with('>') {
                out.pop();
            }
        }
        out
    }
}

struct RawRoundtrips {
    edits: Vec<(proc_macro2::Span, String)>,
}
impl<'ast> syn::visit::Visit<'ast> for RawRoundtrips {
    fn visit_expr_call(&mut self, node: &'ast syn::ExprCall) {
        use syn::{spanned::Spanned, Expr};
        let name = |expr: &Expr, expected: &str| {
            matches!(expr,
            Expr::Path(path) if path.qself.is_none() && path.path.is_ident(expected))
        };
        if name(&node.func, "val_to_i64") && node.args.len() == 1 {
            if let Some(Expr::Call(inner)) = node.args.first() {
                if name(&inner.func, "val_from_i64") && inner.args.len() == 1 {
                    if let Some(Expr::Path(value)) = inner.args.first() {
                        if value.qself.is_none()
                            && value.path.segments.len() == 1
                            && matches!(value.path.segments[0].arguments, syn::PathArguments::None)
                        {
                            self.edits
                                .push((node.span(), value.path.segments[0].ident.to_string()));
                            return;
                        }
                    }
                }
            }
        }
        syn::visit::visit_expr_call(self, node);
    }
}

impl Pattern for ConversionEliminationPattern {
    fn name(&self) -> &'static str {
        "conversion_elimination"
    }

    fn apply(&self, block: &FunctionBlock) -> Option<FunctionBlock> {
        if block.body.is_empty() {
            return None;
        }

        let mut changed = false;
        let mut var_types: HashMap<String, String> = HashMap::new();
        let mut new_body: Vec<String> = Vec::new();

        for line in &block.body {
            let trimmed = line.trim();
            // Skip lines that already have TODO comments from previous iterations
            if trimmed.starts_with("// TODO:") {
                new_body.push(line.clone());
                continue;
            }

            // QUICK FIX: Eliminate obvious double conversions: val_to_i64(val_from_i64(x)) → x
            if let Some(simplified) = Self::simplify_double_conversion(line) {
                changed = true;
                new_body.push(simplified);
                continue;
            }

            // Track variable types from assignments with conversions
            if trimmed.starts_with("let ") && trimmed.contains(" = ") {
                // Extract: let var = T::from_val(env, &val_from_i64(other_var))
                if let Some((type_name, source_var)) = Self::extract_from_val_conversion(trimmed) {
                    // Extract destination var name
                    let after_let = trimmed.strip_prefix("let ").unwrap().trim_start();
                    let after_let = after_let
                        .strip_prefix("mut ")
                        .unwrap_or(after_let)
                        .trim_start();
                    if let Some(eq_pos) = after_let.find(" = ") {
                        let _dest_var = after_let[..eq_pos].trim();
                        var_types.insert(source_var.clone(), type_name.clone());
                        new_body.push(line.clone());
                        continue;
                    }
                }

                // Extract: let res_val = ... val_to_i64(x.into_val(&env))
                if let Some(source_var) = Self::extract_into_val_conversion(trimmed) {
                    let _ = source_var;
                    new_body.push(line.clone());
                    continue;
                }
            }

            // Simplify type checks: if (Type::try_from_val(...).is_ok()) as i32 != 0
            if trimmed.contains("::try_from_val(") && trimmed.contains(".is_ok()") {
                if let Some((type_name, var_name)) = Self::extract_type_check(trimmed) {
                    var_types.insert(var_name.clone(), type_name.clone());
                    new_body.push(line.clone());
                    continue;
                }
            }

            // Keep original line
            new_body.push(line.clone());
        }

        if !changed {
            return None;
        }

        Some(FunctionBlock {
            header: block.header.clone(),
            body: new_body,
            footer: block.footer.clone(),
            indent: block.indent.clone(),
            name: block.name.clone(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_into_val_conversion() {
        let line = "let res = val_to_i64(feed_ids.into_val(&env));";
        let result = ConversionEliminationPattern::extract_into_val_conversion(line);
        assert_eq!(result, Some("feed_ids".to_string()));
    }

    #[test]
    fn test_extract_from_val_conversion() {
        let line = "let var = Vec::<Val>::from_val(env, &val_from_i64(feed_ids));";
        let result = ConversionEliminationPattern::extract_from_val_conversion(line);
        assert_eq!(
            result,
            Some(("Vec::<Val>".to_string(), "feed_ids".to_string()))
        );
    }

    #[test]
    fn preserves_typed_conversion_chains_without_inventing_todos() {
        let pattern = ConversionEliminationPattern::new();
        let block = FunctionBlock {
            header: "pub fn test() {".to_string(),
            body: vec![
                "    let res_val = val_to_i64(data.into_val(&env));".to_string(),
                "    let result = Result::from_val(&env, &val_from_i64(res_val));".to_string(),
            ],
            footer: "}".to_string(),
            indent: "    ".to_string(),
            name: "test".to_string(),
        };

        assert!(pattern.apply(&block).is_none());
        assert_eq!(
            block.body,
            [
                "    let res_val = val_to_i64(data.into_val(&env));",
                "    let result = Result::from_val(&env, &val_from_i64(res_val));",
            ]
        );
    }

    #[test]
    fn simplifies_only_the_exact_raw_value_roundtrip() {
        assert_eq!(
            ConversionEliminationPattern::simplify_double_conversion(
                "let raw = val_to_i64(val_from_i64(value));"
            ),
            Some("let raw = value;".into()),
        );
        for line in [
            "let raw = val_to_i64(val_from_i64(call(value)));",
            "let raw = val_to_i64(val_from_i64(value + other));",
            "let raw = val_to_i64(val_from_i64(value), other);",
        ] {
            assert_eq!(
                ConversionEliminationPattern::simplify_double_conversion(line),
                None,
                "{line}"
            );
        }
    }

    #[test]
    fn preserves_literal_macro_and_qualified_path_contents() {
        for line in [
            r#"let message = "val_to_i64(val_from_i64(value))";"#,
            r##"let message = r#"val_to_i64(val_from_i64(value))"#;"##,
            "// val_to_i64(val_from_i64(value))",
            "quote!(val_to_i64(val_from_i64(value)));",
            "let raw = other::val_to_i64(val_from_i64(value));",
            "let raw = val_to_i64(other::val_from_i64(value));",
        ] {
            assert_eq!(
                ConversionEliminationPattern::simplify_double_conversion(line),
                None,
                "{line}"
            );
        }
        assert_eq!(
            ConversionEliminationPattern::simplify_double_conversion(
                "let λ = val_to_i64(val_from_i64(value));"
            ),
            Some("let λ = value;".into())
        );
    }
}
