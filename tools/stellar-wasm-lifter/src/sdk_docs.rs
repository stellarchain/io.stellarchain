//! Retained interface prose is author-supplied evidence, not inferred behavior.
//! Emit ordinary comments after layout so it cannot affect macros or execution.
use quote::ToTokens;
use std::collections::BTreeMap;
use stellar_xdr::curr::ScSpecFunctionV0;

const HEADER: &str = "// Deployed interface docs (unverified author text):";

fn visible(doc: &str) -> String {
    let normalized = doc.replace("\r\n", "\n");
    let mut output = String::new();
    for c in normalized.chars() {
        if (c.is_control() && c != '\n' && c != '\t')
            || matches!(c, '\u{061c}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{2028}' | '\u{2029}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
        {
            output.extend(c.escape_unicode());
        } else {
            output.push(c);
        }
    }
    output
}

pub(super) fn annotate(source: String, specs: &[&ScSpecFunctionV0]) -> String {
    let Ok(before) = syn::parse_file(&source) else {
        return source;
    };
    let docs = specs
        .iter()
        .filter_map(|s| {
            let name = s.name.to_utf8_string().ok()?;
            let doc = s.doc.to_utf8_string().ok()?;
            (!doc.trim().is_empty()).then(|| (name, visible(&doc)))
        })
        .collect::<BTreeMap<_, _>>();
    if docs.is_empty() {
        return source;
    }
    let mut insertions = BTreeMap::new();
    for item in &before.items {
        let syn::Item::Impl(i) = item else { continue };
        for item in &i.items {
            let syn::ImplItem::Fn(f) = item else { continue };
            if !matches!(f.vis, syn::Visibility::Public(_)) {
                continue;
            }
            if let Some(doc) = docs.get(&f.sig.ident.to_string()) {
                insertions.insert(f.sig.fn_token.span.start().line, doc);
            }
        }
    }
    if insertions.is_empty() {
        return source;
    }
    let mut output = String::with_capacity(source.len());
    for (index, line) in source.split_inclusive('\n').enumerate() {
        if let Some(doc) = insertions.get(&(index + 1)) {
            let indent = line
                .chars()
                .take_while(|c| matches!(c, ' ' | '\t'))
                .collect::<String>();
            output.push_str(&indent);
            output.push_str(HEADER);
            output.push('\n');
            for row in doc.split('\n') {
                output.push_str(&indent);
                output.push_str("// |");
                let row = row.trim_end_matches([' ', '\t']);
                if !row.is_empty() {
                    output.push(' ');
                    output.push_str(row);
                }
                output.push('\n');
            }
        }
        output.push_str(line);
    }
    // This is a presentation pass only. Preserve all code/attributes exactly;
    // if an unexpected comment/parser interaction occurs, retain the input.
    match syn::parse_file(&output) {
        Ok(after)
            if before.to_token_stream().to_string() == after.to_token_stream().to_string() =>
        {
            output
        }
        _ => source,
    }
}
