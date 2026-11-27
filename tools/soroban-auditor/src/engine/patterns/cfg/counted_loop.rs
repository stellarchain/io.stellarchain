use crate::engine::function::FunctionBlock;
use crate::engine::ir::{flatten_nodes, parse_lines, BlockKind, Node};
use crate::engine::pattern::Pattern;

pub struct CountedLoopPattern;

impl CountedLoopPattern {
    pub fn new() -> Self {
        Self
    }
}

impl Pattern for CountedLoopPattern {
    fn name(&self) -> &'static str {
        "counted_loop"
    }

    fn apply(&self, block: &FunctionBlock) -> Option<FunctionBlock> {
        if block.body.is_empty() {
            return None;
        }

        let nodes = parse_lines(&block.body);
        let mut changed = false;
        let new_nodes = rewrite(nodes, &mut changed);
        if !changed {
            return None;
        }

        let new_body = flatten_nodes(&new_nodes);
        Some(FunctionBlock {
            header: block.header.clone(),
            body: new_body,
            footer: block.footer.clone(),
            indent: block.indent.clone(),
            name: block.name.clone(),
        })
    }
}

fn rewrite(nodes: Vec<Node>, changed: &mut bool) -> Vec<Node> {
    let mut out = Vec::new();

    for (index, node) in nodes.iter().cloned().enumerate() {
        match node {
            Node::Block {
                kind: BlockKind::Loop,
                label,
                header,
                body,
                footer,
            } => {
                if label.is_none() {
                    if let Some(replacement) = try_rewrite_loop(&header, &body, out.last(), &nodes[index + 1..]) {
                        // The proven zero initializer is represented by the range.
                        out.pop();
                        for line in replacement {
                            out.push(Node::Line(line));
                        }
                        *changed = true;
                        continue;
                    }
                }
                let new_body = rewrite(body, changed);
                out.push(Node::Block {
                    kind: BlockKind::Loop,
                    label,
                    header,
                    body: new_body,
                    footer,
                });
            }
            Node::Block {
                kind,
                label,
                header,
                body,
                footer,
            } => {
                let new_body = rewrite(body, changed);
                out.push(Node::Block {
                    kind,
                    label,
                    header,
                    body: new_body,
                    footer,
                });
            }
            Node::Line(line) => out.push(Node::Line(line)),
        }
    }

    out
}

fn try_rewrite_loop(header: &str, body: &[Node], previous: Option<&Node>, following: &[Node]) -> Option<Vec<String>> {
    let lines = flatten_nodes(body);
    if let Some((cond_idx, break_idx, close_idx, counter, bound)) = locate_counter_condition(&lines)
    {
        if let Some(incr_idx) = find_increment_index(&lines, &counter) {
            // A range loop needs a proven zero start, a leading guard, a
            // terminal unit increment and no counter escaping this scope.
            let Node::Line(initializer) = previous? else { return None; };
            let (declaration, value) = initializer.trim().strip_prefix("let mut ")?.split_once('=')?;
            let (name, ty) = declaration.split_once(':')?;
            if name.trim() != counter || counter == bound || !matches!(ty.trim(), "u32" | "u64" | "usize")
                || value.trim() != "0;" || cond_idx != 0 || close_idx != 2
                || incr_idx != lines.len().checked_sub(1)?
                || flatten_nodes(following).iter().any(|line| contains_identifier(line, &counter)) {
                return None;
            }

            let mut remaining = Vec::new();
            for (idx, line) in lines.iter().enumerate() {
                if idx == cond_idx || idx == break_idx || idx == close_idx || idx == incr_idx {
                    continue;
                }
                remaining.push(line.clone());
            }

            if remaining.is_empty() || remaining.iter().any(|line| {
                contains_identifier(line, &bound)
                    || contains_identifier(line, "continue") || contains_identifier(line, "break")
                    || contains_identifier(line, "async") || line.contains('|')
                    || (contains_identifier(line, &counter) && (line.contains('&')
                        || line.split_once('=').is_some_and(|(left, _)| contains_identifier(left, &counter))))
            }) {
                return None;
            }

            let indent = header
                .chars()
                .take_while(|c| c.is_whitespace())
                .collect::<String>();
            let mut replacement = Vec::new();
            replacement.push(format!("{}for {counter} in 0..{bound} {{", indent));
            replacement.extend(remaining);
            replacement.push(format!("{}}}", indent));
            return Some(replacement);
        }
    }

    None
}

fn locate_counter_condition(lines: &[String]) -> Option<(usize, usize, usize, String, String)> {
    for (idx, line) in lines.iter().enumerate() {
        if line.trim() == "break;" && idx >= 1 && idx + 1 < lines.len() {
            let header_idx = idx - 1;
            let footer_idx = idx + 1;
            let header_line = lines[header_idx].trim();
            if !header_line.starts_with("if ") {
                continue;
            }
            if lines[footer_idx].trim() != "}" {
                continue;
            }
            if let Some((counter, bound)) = parse_ge_condition(header_line) {
                if !is_simple_variable(&counter) {
                    continue;
                }
                return Some((header_idx, idx, footer_idx, counter, bound));
            }
        }
    }
    None
}

fn parse_ge_condition(line: &str) -> Option<(String, String)> {
    let cond = extract_condition(line)?;
    if !cond.contains(">=") || cond.contains(" as ") || cond.contains("!=") {
        return None;
    }
    let normalized = strip_outer_parens(&cond);
    let (left, right) = normalized.split_once(">=")?;
    let left = strip_outer_parens(left.trim());
    let right = strip_outer_parens(right.trim());
    if !is_simple_variable(&left) || !is_simple_variable(&right) {
        return None;
    }
    Some((left, right))
}

fn extract_condition(line: &str) -> Option<String> {
    let trimmed = line.trim();
    let body = trimmed.strip_prefix("if ")?;
    let without_brace = if let Some(idx) = body.rfind('{') {
        let slice = &body[..idx];
        slice.trim_end()
    } else {
        body.trim_end()
    };
    Some(without_brace.trim().to_string())
}

fn strip_outer_parens(expr: &str) -> String {
    let mut cleaned = expr.trim().to_string();

    loop {
        let trimmed = cleaned.trim();
        if trimmed.len() >= 2 && trimmed.starts_with('(') && trimmed.ends_with(')') {
            if parens_balanced(trimmed) {
                cleaned = trimmed[1..trimmed.len() - 1].trim().to_string();
                continue;
            }
        }
        break;
    }

    cleaned
}

fn parens_balanced(expr: &str) -> bool {
    let mut depth = 0;
    for (index, ch) in expr.char_indices() {
        if ch == '(' {
            depth += 1;
        } else if ch == ')' {
            depth -= 1;
            if depth < 0 || (depth == 0 && index + 1 < expr.len()) {
                return false;
            }
        }
    }
    depth == 0
}

fn is_simple_variable(expr: &str) -> bool {
    matches!(expr.chars().next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
        && expr.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn contains_identifier(line: &str, identifier: &str) -> bool {
    line.split(|c: char| !c.is_ascii_alphanumeric() && c != '_').any(|token| token == identifier)
}

fn find_increment_index(lines: &[String], counter: &str) -> Option<usize> {
    let forms = [
        format!("{counter} = {counter}.wrapping_add(1);"),
        format!("{counter} += 1;"),
        format!("{counter} = {counter} + 1;"),
    ];
    for (idx, line) in lines.iter().enumerate().rev() {
        let trimmed = line.trim();
        if forms.iter().any(|form| trimmed == form) {
            return Some(idx);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::function::FunctionBlock;

    #[test]
    fn rewrite_counted_loop_to_for() {
        let block = FunctionBlock {
            header: "pub fn test() {".to_string(),
            body: vec![
                "    let mut idx: u32 = 0;".to_string(),
                "    loop {".to_string(),
                "        if idx >= len {".to_string(),
                "            break;".to_string(),
                "        }".to_string(),
                "        let item = vec.get_unchecked(idx as usize);".to_string(),
                "        idx = idx.wrapping_add(1);".to_string(),
                "    }".to_string(),
            ],
            footer: "}".to_string(),
            indent: "    ".to_string(),
            name: "test".to_string(),
        };
        let pattern = CountedLoopPattern::new();
        let result = pattern.apply(&block).unwrap();
        assert!(result
            .body
            .iter()
            .any(|line| line.contains("for idx in 0..len")));
        assert!(!result.body.iter().any(|line| line.contains("loop {")));
        assert!(!result.body.iter().any(|line| line.contains("break;")));
        assert!(!result.body.iter().any(|line| line.contains("wrapping_add")));
    }

    #[test]
    fn preserves_unproven_counter_state_and_control_flow() {
        for (initial, guard, work, after) in [
            ("let mut idx: u32 = 3;", "idx >= len", "consume(idx);", ""),
            ("", "idx >= len", "consume(idx);", ""),
            ("let mut idx: u32 = 0;", "(idx as u32 >= len as u32) as i32 != 0", "consume(idx);", ""),
            ("let mut idx: u32 = 0;", "idx >= len", "continue;", ""),
            ("let mut idx: u32 = 0;", "idx >= len", "consume(idx);", "consume(idx);"),
            ("let mut idx: u32 = 0;", "idx >= len", "len = 0;", ""),
            ("let mut idx: u32 = 0;", "idx >= len", "idx += 2;", ""),
            ("let mut idx: u32 = 0;", "idx >= idx", "observe();", ""),
        ] {
            let block = FunctionBlock {
                header: "pub fn test() {".into(),
                body: [initial, "loop {", &format!("if {guard} {{"), "break;", "}", work,
                    "idx = idx.wrapping_add(1);", "}", after].map(String::from).to_vec(),
                footer: "}".into(), indent: "    ".into(), name: "test".into(),
            };
            assert!(CountedLoopPattern::new().apply(&block).is_none(), "{initial}; {guard}; {work}; {after}");
        }
    }

    #[test]
    fn unit_increment_does_not_match_larger_steps_or_extra_effects() {
        for line in ["idx = idx.wrapping_add(10);", "idx += 10;", "idx = idx + 1; observe();"] {
            assert_eq!(find_increment_index(&[line.into()], "idx"), None);
        }
    }
}
