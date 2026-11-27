use crate::engine::function::FunctionBlock;
use crate::engine::pattern::Pattern;
use std::collections::HashMap;

/// Pattern pentru redenumirea inteligentă a variabilelor generice
///
/// Analizează cum sunt folosite variabilele și le redenumește contextual:
/// - slot_var2_80_i64 → feed_ids_val (based on context)
/// - var9 → feed_count (based on .len() call)
/// - var10 → result_vec (based on Vec::new() call)
pub struct SmartVariableNamingPattern;

impl SmartVariableNamingPattern {
    pub fn new() -> Self {
        Self
    }

    /// Detectează și extrage numele variabilei dintr-o declarație
    fn extract_var_declaration(line: &str) -> Option<String> {
        let trimmed = line.trim();

        if !trimmed.starts_with("let ") {
            return None;
        }

        let after_let = trimmed.strip_prefix("let ")?.trim_start();
        // Handle optional "mut"
        let after_mut = after_let
            .strip_prefix("mut ")
            .unwrap_or(after_let)
            .trim_start();

        // Extract variable name (până la : sau =)
        let delimiter = after_mut.find([':', '='])?;
        let var_name = after_mut[..delimiter].trim();
        let mut chars = var_name.chars();
        if !matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
            || !chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            return None;
        }
        Some(var_name.to_string())
    }

    /// Analizează contextul și determină un nume mai bun pentru variabilă
    fn suggest_better_name(
        var_name: &str,
        declaration_line: &str,
        usage_context: &[String],
    ) -> Option<String> {
        // Skip if already well-named
        if !var_name.starts_with("var")
            && !var_name.starts_with("slot_var")
            && !var_name.starts_with("sv")
        {
            return None;
        }

        // Analyze declaration for hints
        if let Some(name) = Self::analyze_declaration(declaration_line) {
            return Some(name);
        }

        // Analyze usage patterns
        if let Some(name) = Self::analyze_usage(usage_context) {
            return Some(name);
        }

        None
    }

    /// Analizează linia de declarație pentru hints despre nume
    fn analyze_declaration(line: &str) -> Option<String> {
        let line_lower = line.to_lowercase();

        // Vec::new() or Vec::<T>::new() → result_vec
        if line.contains("::new(") && (line.contains("Vec::") || line.contains("vec::")) {
            return Some("result_vec".to_string());
        }

        // .len() → count or length (more specific patterns)
        if line.contains(".len()") {
            if line_lower.contains("feed") {
                return Some("feed_count".to_string());
            }
            if line.contains("Vec::<") || line.contains("vec::<") {
                return Some("item_count".to_string());
            }
            return Some("count_val".to_string());
        }

        // String operations
        if line.contains("String::from_val") || line.contains("string::from_val") {
            return Some("string_val".to_string());
        }

        // Address operations
        if line.contains("Address::from_val") || line.contains("address_from_i64") {
            if line_lower.contains("from") && !line_lower.contains("from_val") {
                return Some("from_addr".to_string());
            } else if line_lower.contains("to") {
                return Some("to_addr".to_string());
            }
            return Some("addr_val".to_string());
        }

        // Error values
        if line.contains("Error(") {
            return Some("error_code".to_string());
        }

        // mload operations with specific patterns
        if line.contains("mload64!") {
            if line.contains("+ 72") || line.contains("+ 80") || line.contains("+ 56") {
                return Some("loaded_val".to_string());
            }
        }

        None
    }

    /// Analizează cum e folosită variabila în cod
    fn analyze_usage(usage_lines: &[String]) -> Option<String> {
        let usage_text = usage_lines.join(" ").to_lowercase();

        // Check for specific patterns
        if usage_text.contains(".push_back") {
            return Some("vec_builder".to_string());
        }

        if usage_text.contains(".require_auth") {
            return Some("authorized_addr".to_string());
        }

        if usage_text.contains("balance") {
            return Some("balance_val".to_string());
        }

        if usage_text.contains("amount") {
            return Some("amount_val".to_string());
        }

        None
    }

    /// Colectează usage context pentru o variabilă
    fn collect_usage_context(var_name: &str, body: &[String], start_idx: usize) -> Vec<String> {
        let mut context = Vec::new();

        // Collect next 5 lines that mention this variable
        let mut collected = 0;
        for line in &body[start_idx..] {
            if line.contains(var_name) {
                context.push(line.clone());
                collected += 1;
                if collected >= 5 {
                    break;
                }
            }
        }

        context
    }

    /// Rename one unshadowed local and its expression paths, preserving fields.
    fn rename_variable(body: &[String], old_name: &str, new_name: &str) -> Option<Vec<String>> {
        use syn::{spanned::Spanned, visit::Visit, Pat, Stmt};
        let source = format!("{{\n{}\n}}", body.join("\n"));
        // Fresh destinations cannot capture free function/value references.
        if source
            .split(|c: char| !c.is_alphanumeric() && c != '_')
            .any(|token| token == new_name)
        {
            return None;
        }
        let block: syn::Block = syn::parse_str(&source).ok()?;
        let (local, ident) = block.stmts.iter().find_map(|stmt| {
            let Stmt::Local(local) = stmt else {
                return None;
            };
            let pat = match &local.pat {
                Pat::Type(p) => p.pat.as_ref(),
                pat => pat,
            };
            let Pat::Ident(pat) = pat else {
                return None;
            };
            (pat.ident == old_name && pat.subpat.is_none()).then_some((local, &pat.ident))
        })?;
        let mut references = LocalReferences {
            name: old_name,
            after: local.span().byte_range().end,
            bindings: 0,
            ambiguous: false,
            spans: Vec::new(),
        };
        references.visit_block(&block);
        if references.ambiguous || references.bindings != 1 {
            return None;
        }
        let mut edits = vec![(ident.span(), new_name.to_string())];
        edits.extend(
            references
                .spans
                .into_iter()
                .map(|span| (span, new_name.to_string())),
        );
        let rewritten = crate::engine::source_edits::replace(&source, edits)?;
        Some(
            rewritten
                .strip_prefix("{\n")?
                .strip_suffix("\n}")?
                .split('\n')
                .map(String::from)
                .collect(),
        )
    }
}

struct LocalReferences<'a> {
    name: &'a str,
    after: usize,
    bindings: usize,
    ambiguous: bool,
    spans: Vec<proc_macro2::Span>,
}
impl<'ast> syn::visit::Visit<'ast> for LocalReferences<'_> {
    fn visit_pat_ident(&mut self, node: &'ast syn::PatIdent) {
        if node.ident == self.name {
            self.bindings += 1;
        }
        syn::visit::visit_pat_ident(self, node);
    }
    fn visit_expr_path(&mut self, node: &'ast syn::ExprPath) {
        use syn::spanned::Spanned;
        if node.qself.is_none()
            && node.path.is_ident(self.name)
            && node.span().byte_range().start >= self.after
        {
            self.spans.push(node.span());
        }
        syn::visit::visit_expr_path(self, node);
    }
    fn visit_macro(&mut self, _: &'ast syn::Macro) {
        self.ambiguous = true;
    }
    fn visit_item(&mut self, _: &'ast syn::Item) {
        self.ambiguous = true;
    }
    fn visit_pat_struct(&mut self, _: &'ast syn::PatStruct) {
        self.ambiguous = true;
    }
    fn visit_expr_struct(&mut self, node: &'ast syn::ExprStruct) {
        if node.fields.iter().any(|field| field.colon_token.is_none()) {
            self.ambiguous = true;
        }
        syn::visit::visit_expr_struct(self, node);
    }
}

impl Pattern for SmartVariableNamingPattern {
    fn name(&self) -> &'static str {
        "smart_variable_naming"
    }

    fn apply(&self, block: &FunctionBlock) -> Option<FunctionBlock> {
        // This pass does not lex Rust literals or comments. Preserve such
        // functions rather than changing author text along with identifiers.
        if block.body.is_empty()
            || block
                .body
                .iter()
                .any(|line| line.contains('"') || line.contains("//") || line.contains("/*"))
        {
            return None;
        }

        let mut changed = false;
        let mut current_body = block.body.clone();
        let mut rename_map: HashMap<String, String> = HashMap::new();
        let declared_names: std::collections::HashSet<String> = block
            .body
            .iter()
            .filter_map(|line| Self::extract_var_declaration(line))
            .collect();

        // First pass: identify variables to rename
        for (idx, line) in block.body.iter().enumerate() {
            if let Some(var_name) = Self::extract_var_declaration(line) {
                let usage_context = Self::collect_usage_context(&var_name, &block.body, idx);

                if let Some(new_name) = Self::suggest_better_name(&var_name, line, &usage_context) {
                    // Avoid conflicts - check both keys and values
                    if !rename_map.contains_key(&new_name)
                        && !rename_map.values().any(|v| v == &new_name)
                        && !(declared_names.contains(&new_name) && new_name != var_name)
                        && !block
                            .header
                            .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
                            .any(|token| token == new_name)
                        && new_name != var_name
                    {
                        rename_map.insert(var_name, new_name);
                    }
                }
            }
        }

        if rename_map.is_empty() {
            return None; // Nothing to rename
        }

        // Second pass: apply renames ONE AT A TIME to avoid conflicts
        for (old_name, new_name) in &rename_map {
            if let Some(renamed) = Self::rename_variable(&current_body, old_name, new_name) {
                current_body = renamed;
                changed = true;
            }
        }

        if !changed {
            return None;
        }

        Some(FunctionBlock {
            header: block.header.clone(),
            body: current_body,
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
    fn test_extract_var_declaration() {
        assert_eq!(
            SmartVariableNamingPattern::extract_var_declaration("let mut var9: i64 = 0;"),
            Some("var9".to_string())
        );
        assert_eq!(
            SmartVariableNamingPattern::extract_var_declaration("let var10 = Vec::new();"),
            Some("var10".to_string())
        );
        assert_eq!(
            SmartVariableNamingPattern::extract_var_declaration(
                "let var11: Vec<Val> = Vec::new();"
            ),
            Some("var11".into())
        );
        assert_eq!(
            SmartVariableNamingPattern::extract_var_declaration("let (var9, var10) = pair;"),
            None
        );
    }

    #[test]
    fn test_analyze_declaration() {
        assert_eq!(
            SmartVariableNamingPattern::analyze_declaration("let var9 = Vec::new(env);"),
            Some("result_vec".to_string())
        );
        assert_eq!(
            SmartVariableNamingPattern::analyze_declaration("let var10 = feed_ids.len() as i64;"),
            Some("feed_count".to_string())
        );
    }

    #[test]
    fn test_renames_variables() {
        let pattern = SmartVariableNamingPattern::new();
        let block = FunctionBlock {
            header: "pub fn test() {".to_string(),
            body: vec![
                "    let mut var9 = Vec::new(env);".to_string(),
                "    var9.push_back(item);".to_string(),
                "    return var9;".to_string(),
            ],
            footer: "}".to_string(),
            indent: "    ".to_string(),
            name: "test".to_string(),
        };

        let result = pattern.apply(&block).unwrap();

        // Should rename var9 to something better
        assert!(!result.body.iter().any(|l| l.contains("var9")));
        assert!(result
            .body
            .iter()
            .any(|l| l.contains("result_vec") || l.contains("vec_builder")));
    }

    #[test]
    fn avoids_parameter_collisions_and_preserves_literal_contents() {
        for (header, work) in [
            (
                "pub fn test(result_vec: Val, vec_builder: Val) {",
                "consume(var9);",
            ),
            ("pub fn test() {", "log!(env, \"var9\");"),
            ("pub fn test() {", "result_vec();"),
        ] {
            let block = FunctionBlock {
                header: header.into(),
                body: ["let mut var9 = Vec::new(env);", work]
                    .map(String::from)
                    .to_vec(),
                footer: "}".into(),
                indent: "    ".into(),
                name: "test".into(),
            };
            assert!(
                SmartVariableNamingPattern::new().apply(&block).is_none(),
                "{header}; {work}"
            );
        }
    }

    #[test]
    fn renames_local_paths_without_renaming_members_or_field_labels() {
        let block = FunctionBlock {
            header: "pub fn test() {".into(),
            body: [
                "let mut var9 = Vec::new(env);",
                "var9.push_back(state.var9);",
                "let named = State { var9: var9 };",
                "let associated = var9::DEFAULT;",
                "return var9;",
            ]
            .map(String::from)
            .to_vec(),
            footer: "}".into(),
            indent: "    ".into(),
            name: "test".into(),
        };
        let output = SmartVariableNamingPattern::new().apply(&block).unwrap();
        assert_eq!(
            output.body,
            [
                "let mut result_vec = Vec::new(env);",
                "result_vec.push_back(state.var9);",
                "let named = State { var9: result_vec };",
                "let associated = var9::DEFAULT;",
                "return result_vec;"
            ]
        );
    }

    #[test]
    fn declines_opaque_macros_shorthand_and_shadowed_bindings() {
        for work in [
            "inspect!(var9);",
            "let state = State { var9 };",
            "{ let var9 = other; consume(var9); }",
            "fn nested() { consume(var9); }",
        ] {
            let block = FunctionBlock {
                header: "pub fn test() {".into(),
                body: ["let mut var9 = Vec::new(env);", work]
                    .map(String::from)
                    .to_vec(),
                footer: "}".into(),
                indent: "    ".into(),
                name: "test".into(),
            };
            assert!(
                SmartVariableNamingPattern::new().apply(&block).is_none(),
                "{work}"
            );
        }
    }
}
