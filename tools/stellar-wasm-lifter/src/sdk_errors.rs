//! Names are retained interface evidence, not inferred explanations. Only a
//! single, unquarantined error case may label an observed numeric host failure.
use std::collections::{BTreeMap, HashSet};
use stellar_xdr::curr::ScSpecEntry;

pub(super) fn names(
    entries: &[ScSpecEntry],
    ambiguous_types: &HashSet<String>,
) -> BTreeMap<u32, String> {
    let mut candidates = BTreeMap::<u32, Vec<(String, String)>>::new();
    for entry in entries {
        let ScSpecEntry::UdtErrorEnumV0(definition) = entry else {
            continue;
        };
        let Ok(name) = definition.name.to_utf8_string() else {
            continue;
        };
        for case in definition.cases.iter() {
            let Ok(variant) = case.name.to_utf8_string() else {
                continue;
            };
            candidates
                .entry(case.value)
                .or_default()
                .push((name.clone(), variant));
        }
    }
    candidates
        .into_iter()
        .filter_map(|(code, cases)| {
            let [(name, variant)] = cases.as_slice() else {
                return None;
            };
            (!ambiguous_types.contains(name)).then(|| (code, format!("{name}::{variant}")))
        })
        .collect()
}
