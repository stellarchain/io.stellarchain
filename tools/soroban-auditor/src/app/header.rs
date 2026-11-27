use crate::format::format_spec_tokens;
use crate::sdk::ContractSpecs;
use std::io::Write;

pub fn emit_contract_scaffold<W: Write>(
    writer: &mut W,
    import_line: &str,
    contract_name: &str,
    is_account_contract: bool,
    contract_specs: &ContractSpecs,
) -> Result<(), String> {
    let contract_struct_vis = if is_account_contract { "" } else { "pub " };
    writeln!(
        writer,
        "#![no_std]\n{}\n\n#[contract]\n{}struct {};",
        import_line, contract_struct_vis, contract_name
    )
    .map_err(|e| e.to_string())?;
    writeln!(writer).map_err(|e| e.to_string())?;
    writeln!(writer, "fn val_from_i64(v: i64) -> Val {{").map_err(|e| e.to_string())?;
    writeln!(
        writer,
        "    unsafe {{ core::mem::transmute::<u64, Val>(v as u64) }}"
    )
    .map_err(|e| e.to_string())?;
    writeln!(writer, "}}").map_err(|e| e.to_string())?;
    writeln!(writer, "fn val_to_i64(v: Val) -> i64 {{").map_err(|e| e.to_string())?;
    writeln!(
        writer,
        "    (unsafe {{ core::mem::transmute::<Val, u64>(v) }}) as i64"
    )
    .map_err(|e| e.to_string())?;
    writeln!(writer, "}}").map_err(|e| e.to_string())?;
    writeln!(writer, "fn err_contract(code: u32) -> i64 {{").map_err(|e| e.to_string())?;
    writeln!(writer, "    ((soroban_sdk::xdr::ScErrorType::Contract as u32 as i64) & 255).wrapping_shl(32 as u32) | (code as i64)").map_err(|e| e.to_string())?;
    writeln!(writer, "}}").map_err(|e| e.to_string())?;
    writeln!(
        writer,
        "fn address_from_i64(env: &Env, v: i64) -> Address {{"
    )
    .map_err(|e| e.to_string())?;
    writeln!(writer, "    Address::from_val(env, &val_from_i64(v))").map_err(|e| e.to_string())?;
    writeln!(writer, "}}").map_err(|e| e.to_string())?;

    if !contract_specs.types().is_empty() {
        writeln!(writer).map_err(|e| e.to_string())?;
        for ty in contract_specs.types() {
            let formatted = format_spec_tokens(&ty.to_string());
            writeln!(writer, "{}", formatted).map_err(|e| e.to_string())?;
        }
    } else if is_account_contract {
        emit_account_fallback_decls(writer)?;
    }

    Ok(())
}

fn emit_account_fallback_decls<W: Write>(writer: &mut W) -> Result<(), String> {
    writeln!(writer).map_err(|e| e.to_string())?;
    writeln!(writer, "/* TODO: account type definitions are absent from the embedded specification */").map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod browser_tests {
    #[test]
    fn missing_account_types_are_flagged_instead_of_invented() {
        let mut output = Vec::new();
        super::emit_contract_scaffold(&mut output, "use soroban_sdk::*;", "Contract", true, &crate::sdk::ContractSpecs::default()).unwrap();
        let code = String::from_utf8(output).unwrap();
        assert!(!code.contains("AccSignature"));
        assert!(code.contains("TODO:"));
    }
}
