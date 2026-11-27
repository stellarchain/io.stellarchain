//! Exact SDK map operations; dense unpack retains the official host's shape
//! checks. Static field layouts come from actual linear memory, never metadata.
use super::*;
pub(super) fn map_ty() -> Ty {
    Ty::Map(Box::new(stellar_xdr::curr::ScSpecTypeMap {
        key_type: Box::new(Ty::Val),
        value_type: Box::new(Ty::Val),
    }))
}
fn symbol(value: &Value) -> Option<String> {
    match value {
        Value::Const(n, _) if *n as u8 == 14 => small_symbol(*n).ok(),
        _ => None,
    }
}
fn val(value: &Value) -> Result<String, String> {
    Ok(format!("({}).into_val(&env)", wire_value(value)?))
}
fn map(value: &Value, state: &State) -> Result<String, String> {
    match value {
        Value::Record{code,..}=>Ok(code.clone()),
        Value::Sdk{code,ty:Ty::Map(ty)} => {
            if *ty.key_type==Ty::Val && *ty.value_type==Ty::Val {Ok(code.clone())}
            else {Ok(format!("soroban_sdk::Map::<soroban_sdk::Val,soroban_sdk::Val>::try_from_val(&env,&({code}).to_val()).unwrap()"))}
        }
        Value::Raw(raw,_) if state.validated_types.get(raw).is_some_and(|t|matches!(t,Ty::Map(_)))=>Ok(format!("soroban_sdk::Map::<soroban_sdk::Val,soroban_sdk::Val>::try_from_val(&env,&{raw}).unwrap()")),
        _=>Err("Map operation lacks its original map-type guard".into()),
    }
}
fn keys(state: &State, position: u64, count: u64) -> Result<Vec<String>, String> {
    if count > 128 {
        return Err("Map field count exceeds the bounded SDK analysis limit".into());
    }
    (0..count)
        .map(|i| {
            let start = state.read(position + i * 8, 4)?.constant()?;
            let len = state.read(position + i * 8 + 4, 4)?.constant()?;
            if len > 32 {
                return Err("Map field name exceeds the symbol limit".into());
            }
            let bytes = (0..len)
                .map(|j| state.read(start + j, 1)?.constant().map(|v| v as u8))
                .collect::<Result<Vec<_>, _>>()?;
            let key = String::from_utf8(bytes).map_err(|_| "Map field name is not UTF-8")?;
            if !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
                return Err("Map field name is not a Stellar symbol".into());
            }
            Ok(key)
        })
        .collect()
}
fn bind_record(state: &mut State, expr: String, fields: Option<Vec<(String, Value)>>) -> Value {
    let Value::Sdk { code, ty } = state.bind("record", expr, map_ty()) else {
        unreachable!()
    };
    if let Some(fields) = fields {
        Value::Record { code, fields }
    } else {
        Value::Sdk { code, ty }
    }
}
pub(super) fn host(name: &str, args: &[Value], state: &mut State) -> Result<Option<Value>, String> {
    let result = match name {
        "map_unpack_to_linear_memory" => {
            let record = map(&args[0], state)?;
            let keys = keys(state, tagged_u32(&args[1])?, tagged_u32(&args[3])?)?;
            let position = tagged_u32(&args[2])?;
            // Both key descriptors and destination memory are checked before
            // substitution. Unknown/overlapping symbolic writes remain errors.
            if position
                .checked_add(keys.len() as u64 * 8)
                .is_none_or(|n| n > state.memory_len)
            {
                return Err("Map output is outside declared WASM memory".into());
            }
            let code=state.bind_expression("unpacked",format!("{{ let mut fields=[soroban_sdk::Val::from(soroban_sdk::Val::VOID);{}]; soroban_sdk::EnvBase::map_unpack_to_slice(&env,({record}).to_object(),&[{}],&mut fields).unwrap(); fields }}",keys.len(),keys.iter().map(|k|format!("{k:?}")).collect::<Vec<_>>().join(",")),format!("[soroban_sdk::Val;{}]",keys.len()));
            for i in 0..keys.len() {
                state.write(
                    position + i as u64 * 8,
                    8,
                    Value::Raw(format!("{code}[{i}]"), Kind::I64),
                )?;
            }
            Value::Const(2, Kind::I64)
        }
        "map_new_from_linear_memory" => {
            let count = tagged_u32(&args[2])?;
            let keys = keys(state, tagged_u32(&args[0])?, count)?;
            let pos = tagged_u32(&args[1])?;
            let values = (0..count)
                .map(|i| state.read(pos + i * 8, 8))
                .collect::<Result<Vec<_>, _>>()?;
            let codes = values.iter().map(val).collect::<Result<Vec<_>, _>>()?;
            let expr=format!("{{ let values: [soroban_sdk::Val;{count}]=[{}]; let object=soroban_sdk::EnvBase::map_new_from_slices(&env,&[{}],&values).unwrap(); soroban_sdk::Map::try_from_val(&env,&soroban_sdk::Val::from(object)).unwrap() }}",codes.join(","),keys.iter().map(|k|format!("{k:?}")).collect::<Vec<_>>().join(","));
            let valid = keys.windows(2).all(|w| w[0] < w[1]);
            bind_record(
                state,
                expr,
                valid.then(|| keys.into_iter().zip(values).collect()),
            )
        }
        "map_new" => bind_record(state, "soroban_sdk::Map::new(&env)".into(), Some(vec![])),
        "map_get" => {
            let record = map(&args[0], state)?;
            let key = val(&args[1])?;
            let Value::Sdk { code, .. } =
                state.bind("field", format!("({record}).get_unchecked({key})"), Ty::Val)
            else {
                unreachable!()
            };
            Value::Raw(code, Kind::I64)
        }
        "map_has" => {
            let record = map(&args[0], state)?;
            let key = val(&args[1])?;
            let Value::Sdk { code, .. } = state.bind(
                "contains",
                format!("({record}).contains_key({key})"),
                Ty::Bool,
            ) else {
                unreachable!()
            };
            Value::Test {
                code,
                refinement: None,
            }
        }
        "map_put" => {
            let record = map(&args[0], state)?;
            let key = val(&args[1])?;
            let value = val(&args[2])?;
            let fields =
                if let (Value::Record { fields, .. }, Some(key)) = (&args[0], symbol(&args[1])) {
                    let mut fields = fields.clone();
                    fields.retain(|(k, _)| k != &key);
                    fields.push((key, args[2].clone()));
                    fields.sort_by(|a, b| a.0.cmp(&b.0));
                    Some(fields)
                } else {
                    None
                };
            bind_record(
                state,
                format!(
                    "{{ let mut updated=({record}).clone(); updated.set({key},{value}); updated }}"
                ),
                fields,
            )
        }
        "map_del" => {
            let record = map(&args[0], state)?;
            let key = val(&args[1])?;
            // remove_unchecked maps directly to map_del; Option-returning
            // remove would insert a presence check and change missing errors.
            bind_record(state,format!("{{ let mut updated=({record}).clone(); updated.remove_unchecked({key}); updated }}"),None)
        }
        "map_len" => {
            let record = map(&args[0], state)?;
            state.bind("length", format!("({record}).len()"), Ty::U32)
        }
        _ => return Ok(None),
    };
    Ok(Some(result))
}
pub(super) fn return_record(
    value: &Value,
    ty: &Ty,
    recovery: &Recovery,
    state: &State,
) -> Result<Option<String>, String> {
    let Value::Record { code, fields } = value else {
        return Ok(None);
    };
    match ty {
        Ty::Map(t) if *t.key_type == Ty::Val && *t.value_type == Ty::Val => Ok(Some(code.clone())),
        Ty::Udt(udt) => {
            let Some(ScSpecEntry::UdtStructV0(def)) = recovery
                .entries
                .iter()
                .find(|e| matches!(e,ScSpecEntry::UdtStructV0(s)if s.name==udt.name))
            else {
                return Ok(None);
            };
            if def.fields.len() != fields.len() {
                return Err(
                    "Returned struct map does not have the exact declared field set".into(),
                );
            }
            let mut output = Vec::new();
            for field in def.fields.iter() {
                let name = field.name.to_utf8_string().map_err(|e| e.to_string())?;
                let value = fields
                    .iter()
                    .find(|(key, _)| key == &name)
                    .ok_or("Returned struct map is missing a declared field")?;
                output.push(format!(
                    "{name}:{}",
                    recovery.return_value(&value.1, &field.type_, state)?
                ));
            }
            Ok(Some(format!(
                "{}{{{}}}",
                udt.name.to_utf8_string().map_err(|e| e.to_string())?,
                output.join(",")
            )))
        }
        _ => Ok(None),
    }
}
