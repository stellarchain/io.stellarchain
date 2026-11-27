use proc_macro2::Span;

/// Replace parsed syntax spans while preserving all other source bytes.
pub(super) fn replace(source: &str, edits: Vec<(Span, String)>) -> Option<String> {
    let mut edits: Vec<_> = edits
        .into_iter()
        .map(|(span, text)| (span.byte_range(), text))
        .collect();
    edits.sort_by_key(|(range, _)| std::cmp::Reverse(range.start));
    let mut result = source.to_string();
    let mut boundary = source.len();
    for (range, text) in edits {
        if range.start >= range.end
            || range.end > boundary
            || !source.is_char_boundary(range.start)
            || !source.is_char_boundary(range.end)
        {
            return None;
        }
        boundary = range.start;
        result.replace_range(range, &text);
    }
    Some(result)
}
