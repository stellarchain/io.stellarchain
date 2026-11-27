fn main() -> Result<(), String> {
    let args: Vec<_> = std::env::args().collect();
    if args.len() != 3
        && !(args.len() == 4 && matches!(args[1].as_str(), "--sdk" | "--sdk-report" | "--views"))
    {
        return Err(
            "Usage: stellar-wasm-lifter [--sdk|--sdk-report|--views] input.wasm output".into(),
        );
    }
    let offset = usize::from(args.len() == 4);
    let bytes = std::fs::read(&args[1 + offset]).map_err(|e| e.to_string())?;
    let code = if offset == 1 && args[1] == "--sdk" {
        stellar_wasm_lifter::lift_sdk(&bytes)?
    } else if offset == 1 && args[1] == "--sdk-report" {
        stellar_wasm_lifter::lift_sdk_report(&bytes)?
            .json()
            .to_string()
    } else if offset == 1 && args[1] == "--views" {
        let views = stellar_wasm_lifter::lift_views_with_progress(&bytes, |_, _, _| {})?;
        let sdk = match views.sdk {
            Ok(report) => report.json(),
            Err(error) => {
                serde_json::json!({"code":null,"complete":false,"functions":[],"error":error})
            }
        };
        serde_json::json!({"code":views.code,"sdk":sdk}).to_string()
    } else {
        stellar_wasm_lifter::lift(&bytes)?
    };
    std::fs::write(&args[2 + offset], code).map_err(|e| e.to_string())
}
