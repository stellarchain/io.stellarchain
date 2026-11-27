//! Source-positioned layout only. Literal/macro text is opaque, and reparsed
//! tokens must match except for optional call/signature trailing commas.
use super::*;
use proc_macro2::{Span, TokenStream, TokenTree};
use syn::{punctuated::Punctuated, spanned::Spanned};

const WIDTH: usize = 100;

fn without_trailing<T, P>(values: &mut Punctuated<T, P>) {
    if values.trailing_punct() {
        let last = values.pop().unwrap().into_value();
        values.push_value(last);
    }
}
struct Canonical;
impl VisitMut for Canonical {
    fn visit_expr_call_mut(&mut self, c: &mut syn::ExprCall) {
        without_trailing(&mut c.args);
        visit_mut::visit_expr_call_mut(self, c);
    }
    fn visit_expr_method_call_mut(&mut self, c: &mut syn::ExprMethodCall) {
        without_trailing(&mut c.args);
        visit_mut::visit_expr_method_call_mut(self, c);
    }
    fn visit_signature_mut(&mut self, s: &mut syn::Signature) {
        without_trailing(&mut s.inputs);
        visit_mut::visit_signature_mut(self, s);
    }
}
fn canonical(mut file: syn::File) -> String {
    Canonical.visit_file_mut(&mut file);
    text(&file)
}

fn safe_tokens(tokens: TokenStream) -> bool {
    let tokens = tokens.into_iter().collect::<Vec<_>>();
    for (i, t) in tokens.iter().enumerate() {
        match t {
            TokenTree::Literal(l) if l.to_string().contains('\n') => return false,
            TokenTree::Group(g) if !safe_tokens(g.stream()) => return false,
            TokenTree::Punct(p) if p.as_char() == '!' => {
                // Only this SDK literal macro is understood by the formatter.
                if !matches!(i.checked_sub(1).and_then(|i|tokens.get(i)),Some(TokenTree::Ident(n))if n=="symbol_short")
                {
                    return false;
                }
            }
            _ => {}
        }
    }
    true
}
fn flat(fragment: &str) -> Option<String> {
    if fragment.contains("//") || fragment.contains("/*") {
        return None;
    }
    let tokens: TokenStream = fragment.parse().ok()?;
    if !safe_tokens(tokens) {
        return None;
    }
    let mut result = String::new();
    for line in fragment.lines().map(str::trim).filter(|l| !l.is_empty()) {
        if !result.is_empty()
            && !result.ends_with(['(', '[', '.'])
            && !line.starts_with([')', ']', '.', ',', ';', '?'])
        {
            result.push(' ');
        }
        result.push_str(line);
    }
    Some(result)
}

struct Edit {
    start: usize,
    end: usize,
    value: String,
}
struct Layout<'a> {
    source: &'a str,
    lines: Vec<usize>,
    edits: Vec<Edit>,
}
impl Layout<'_> {
    fn point(&self, p: proc_macro2::LineColumn) -> Option<usize> {
        let line = *self.lines.get(p.line.checked_sub(1)?)?;
        let rest = self.source.get(line..)?;
        let offset = rest
            .char_indices()
            .map(|(i, _)| i)
            .chain(std::iter::once(rest.len()))
            .nth(p.column)?;
        Some(line + offset)
    }
    fn range(&self, span: Span) -> Option<(usize, usize)> {
        Some((self.point(span.start())?, self.point(span.end())?))
    }
    fn slice(&self, span: Span) -> Option<&str> {
        let (start, end) = self.range(span)?;
        self.source.get(start..end)
    }
    fn call(&self, e: &Expr) -> Option<(String, Vec<String>)> {
        match e {
            Expr::MethodCall(c) => {
                let receiver = self.expression(&c.receiver)?;
                let method = self.slice(c.method.span())?;
                let generics = if let Some(t) = &c.turbofish {
                    self.slice(t.span())?
                } else {
                    ""
                };
                let head = format!("{receiver}.{method}{generics}");
                Some((
                    head,
                    c.args
                        .iter()
                        .map(|a| self.expression(a))
                        .collect::<Option<_>>()?,
                ))
            }
            Expr::Call(c) => Some((
                self.expression(&c.func)?,
                c.args
                    .iter()
                    .map(|a| self.expression(a))
                    .collect::<Option<_>>()?,
            )),
            _ => None,
        }
    }
    fn expression(&self, e: &Expr) -> Option<String> {
        let raw = self.slice(e.span())?;
        // Check the entire fragment, including comments between chain links.
        flat(raw)?;
        if let Some((head, args)) = self.call(e) {
            Some(format!("{head}({})", args.join(", ")))
        } else {
            flat(raw)
        }
    }
    fn context(&self, start: usize, end: usize) -> (&str, &str, usize) {
        let line = self.source[..start].rfind('\n').map_or(0, |i| i + 1);
        let stop = self.source[end..]
            .find('\n')
            .map_or(self.source.len(), |i| end + i);
        let prefix = &self.source[line..start];
        let indent = prefix.chars().take_while(|c| *c == ' ').count();
        (prefix, &self.source[end..stop], indent)
    }
    fn expression_edit(&mut self, e: &Expr) -> Option<()> {
        let (start, end) = self.range(e.span())?;
        let raw = self.source.get(start..end)?;
        if !raw.contains('\n') {
            return None;
        }
        let single = self.expression(e)?;
        let (prefix, suffix, indent) = self.context(start, end);
        let value =
            if prefix.chars().count() + single.chars().count() + suffix.chars().count() <= WIDTH {
                single
            } else {
                let (head, args) = self.call(e)?;
                if args.is_empty()
                    || prefix.chars().count() + head.chars().count() + 1 > WIDTH
                    || args
                        .iter()
                        .any(|a| indent + 4 + a.chars().count() + 1 > WIDTH)
                {
                    return None;
                }
                let pad = " ".repeat(indent);
                format!(
                    "{head}(\n{}\n{pad})",
                    args.iter()
                        .map(|a| format!("{pad}    {a},"))
                        .collect::<Vec<_>>()
                        .join("\n")
                )
            };
        if value != raw {
            self.edits.push(Edit { start, end, value });
        }
        Some(())
    }
    fn signature_edit(&mut self, sig: &syn::Signature) -> Option<()> {
        if !sig.generics.params.is_empty() || sig.generics.where_clause.is_some() {
            return None;
        }
        let (start, end) = self.range(sig.span())?;
        let raw = self.source.get(start..end)?;
        if !raw.contains('\n') || raw.contains("//") || raw.contains("/*") {
            return None;
        }
        let (open, _) = self.range(sig.paren_token.span.open())?;
        let (_, close) = self.range(sig.paren_token.span.close())?;
        let args = sig
            .inputs
            .iter()
            .map(|a| flat(self.slice(a.span())?))
            .collect::<Option<Vec<_>>>()?;
        let value = format!(
            "{}({}){}",
            flat(self.source.get(start..open)?)?,
            args.join(", "),
            self.source.get(close..end)?
        );
        let (prefix, suffix, _) = self.context(start, end);
        if prefix.chars().count() + value.chars().count() + suffix.chars().count() <= WIDTH {
            self.edits.push(Edit { start, end, value });
        }
        Some(())
    }
    fn blank_before(&mut self, span: Span) {
        let Some((start, _)) = self.range(span) else {
            return;
        };
        let line = self.source[..start].rfind('\n').map_or(0, |i| i + 1);
        if line != 0
            && self.source[line..start].trim().is_empty()
            && !self.source[..line].ends_with("\n\n")
        {
            self.edits.push(Edit {
                start: line,
                end: line,
                value: "\n".into(),
            });
        }
    }
}
impl<'ast> Visit<'ast> for Layout<'_> {
    fn visit_expr(&mut self, e: &'ast Expr) {
        if matches!(e, Expr::Call(_) | Expr::MethodCall(_)) {
            self.expression_edit(e);
            // A chain is one layout unit. Reformatting only an inner call can
            // leave its outer unwrap/result chain with mismatched indentation.
            return;
        }
        visit::visit_expr(self, e);
    }
    fn visit_signature(&mut self, sig: &'ast syn::Signature) {
        self.signature_edit(sig);
        visit::visit_signature(self, sig);
    }
    fn visit_item_impl(&mut self, item: &'ast syn::ItemImpl) {
        for i in item.items.iter().skip(1) {
            self.blank_before(i.span());
        }
        visit::visit_item_impl(self, item);
    }
}

pub(super) fn format(source: &str) -> String {
    let Ok(before) = syn::parse_file(source) else {
        return source.into();
    };
    fn position_sensitive(tokens: TokenStream) -> bool {
        let tokens = tokens.into_iter().collect::<Vec<_>>();
        tokens.iter().enumerate().any(|(i, t)| match t {
            TokenTree::Group(g) => position_sensitive(g.stream()),
            TokenTree::Ident(n) => {
                matches!(
                    n.to_string().as_str(),
                    "line" | "column" | "file" | "include" | "include_str" | "include_bytes"
                ) && matches!(tokens.get(i+1),Some(TokenTree::Punct(p))if p.as_char()=='!')
            }
            _ => false,
        })
    }
    if position_sensitive(before.to_token_stream()) {
        return source.into();
    }
    let mut layout = Layout {
        source,
        lines: vec![0],
        edits: Vec::new(),
    };
    layout
        .lines
        .extend(source.match_indices('\n').map(|(i, _)| i + 1));
    for pair in before.items.windows(2) {
        if !matches!((&pair[0], &pair[1]), (syn::Item::Use(_), syn::Item::Use(_))) {
            layout.blank_before(pair[1].span());
        }
    }
    layout.visit_file(&before);
    layout
        .edits
        .sort_by_key(|e| (e.start, std::cmp::Reverse(e.end)));
    let mut output = String::new();
    let mut end = 0;
    for edit in layout.edits {
        if edit.start < end {
            continue;
        }
        output.push_str(&source[end..edit.start]);
        output.push_str(&edit.value);
        end = edit.end;
    }
    output.push_str(&source[end..]);
    // A layout rewrite must not alter strings, identifiers, operators, tuple
    // arity, return/discard behavior, attributes or macro tokens.
    if let Ok(after) = syn::parse_file(&output) {
        if canonical(before) == canonical(after) {
            return output;
        }
    }
    source.into()
}
