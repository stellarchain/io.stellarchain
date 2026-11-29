use std::{fs, path::Path};
use stellar_wasm_lifter::{
    lift_sdk, lift_sdk_report, lift_views_with_progress, lift_with_progress,
};
use wasmparser::{ExternalKind, Parser, Payload};

#[test]
fn successful_preparation_preserves_output_and_exact_progress_across_entry_points() {
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures");
    let full = fs::read(fixtures.join("stellar-examples/hello_world/original.wasm")).unwrap();
    let partial = fs::read(fixtures.join("decompiler/2026-11-07/yeet/original.wasm")).unwrap();
    let no_typed_interface =
        wat::parse_str("(module (func (export \"entry\") (result i64) i64.const 1))").unwrap();
    for (name, input, expected_complete) in [
        ("hello_world", full, Some(true)),
        ("yeet", partial, Some(false)),
        ("no typed interface", no_typed_interface, None),
    ] {
        let mut low_progress = Vec::new();
        let mut combined_progress = Vec::new();
        let low = lift_with_progress(&input, |s, c, t| low_progress.push((s, c, t))).unwrap();
        let combined =
            lift_views_with_progress(&input, |s, c, t| combined_progress.push((s, c, t))).unwrap();
        assert_eq!(low, combined.code, "{name} instruction views differ");
        let exports: u32 = Parser::new(0)
            .parse_all(&input)
            .filter_map(|payload| match payload.unwrap() {
                Payload::ExportSection(exports) => Some(
                    exports
                        .into_iter()
                        .filter(|e| e.as_ref().unwrap().kind == ExternalKind::Func)
                        .count() as u32,
                ),
                _ => None,
            })
            .sum();
        let expected = [(1, 0, 0), (2, 0, 0), (3, 0, 0)]
            .into_iter()
            .chain((0..=exports).map(|n| (4, n, exports)))
            .chain([(5, 0, 0)])
            .collect::<Vec<_>>();
        assert_eq!(low_progress, expected, "{name} instruction progress");
        assert_eq!(combined_progress, expected, "{name} combined progress");
        let sdk = lift_sdk_report(&input);
        assert_eq!(
            sdk.as_ref().ok().map(|r| r.complete),
            expected_complete,
            "{name}"
        );
        assert_eq!(
            sdk.map(|r| r.json()),
            combined.sdk.map(|r| r.json()),
            "{name} coverage/code/diagnostics"
        );
        assert_eq!(
            lift_sdk(&input).is_ok(),
            expected_complete == Some(true),
            "{name} strict SDK"
        );
    }
}

#[test]
fn failed_preparation_preserves_each_early_error_and_progress_prefix() {
    let unknown_import = wat::parse_str("(module (import \"made_up\" \"host\" (func (result i64))) (func (export \"entry\") (result i64) i64.const 1))").unwrap();
    let missing_export = wat::parse_str("(module (func (result i64) i64.const 1))").unwrap();
    for (name, input, expected) in [
        ("invalid header", b"not wasm".to_vec(), vec![(1, 0, 0)]),
        ("unknown import", unknown_import, vec![(1, 0, 0), (2, 0, 0)]),
        ("missing export", missing_export, vec![(1, 0, 0), (2, 0, 0)]),
    ] {
        let mut combined_progress = Vec::new();
        let mut low_progress = Vec::new();
        let direct = lift_sdk_report(&input).unwrap_err();
        assert_eq!(
            lift_with_progress(&input, |s, c, t| low_progress.push((s, c, t))).unwrap_err(),
            direct
        );
        assert_eq!(
            lift_views_with_progress(&input, |s, c, t| combined_progress.push((s, c, t))).err(),
            Some(direct.clone())
        );
        assert_eq!(low_progress, expected, "{name}");
        assert_eq!(combined_progress, expected, "{name}");
    }
}
