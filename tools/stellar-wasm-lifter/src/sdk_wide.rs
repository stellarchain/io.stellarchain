//! Proof-checked wide-number summaries. No contract IDs, byte signatures or
//! original sources are consulted. Helpers must implement both wire forms with
//! no effects or memory reads, and the encoder must cover the entire U128 domain.
use super::*;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct WideOrigin {
    pub code: String,
    pub ty: Ty,
    pub raw: bool,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum WideRepr {
    Small,
    Object,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct WideValue {
    pub origin: WideOrigin,
    pub repr: WideRepr,
    pub kind: Kind,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct WidePart {
    pub origin: WideOrigin,
    pub high: bool,
    pub kind: Kind,
}
#[derive(Clone, Debug, PartialEq)]
pub(super) struct WideComparison {
    pub left: WidePart,
    pub right: WidePart,
    pub op: String,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum WideDomain {
    Small,
    BigLow,
    BigHigh,
    Signed {
        high_matches_sign: bool,
        low_fits: bool,
    },
}
fn tags(ty: &Ty) -> Result<(u64, u64), String> {
    match ty {
        Ty::U128 => Ok((10, 68)),
        Ty::I128 => Ok((11, 69)),
        _ => Err("Unsupported wide type".into()),
    }
}
pub(super) fn conversion_key(raw: &str, ty: &Ty) -> String {
    format!("{raw}:{ty:?}")
}
fn origin_code(origin: &WideOrigin, state: &State) -> Result<String, String> {
    if origin.raw {
        state
            .decoded_wide
            .get(&conversion_key(&origin.code, &origin.ty))
            .cloned()
            .ok_or("Wide return value has not passed its original conversion guard".into())
    } else {
        Ok(origin.code.clone())
    }
}
fn part_code(part: &WidePart, state: &State) -> Result<String, String> {
    let code = origin_code(&part.origin, state)?;
    Ok(if part.high {
        format!("(({code} >> 64) as {})", part.kind.name())
    } else {
        format!("({code} as {})", part.kind.name())
    })
}
// Runtime arithmetic retains every original limb operation. This does not
// participate in helper proofs or assume that the high/low limbs still belong
// to the same number after arithmetic.
pub(super) fn scalar_limb(value: &Value, state: &State) -> Result<Option<Value>, String> {
    Ok(match value {
        Value::WidePart(part) => Some(Value::Number(part_code(part, state)?, part.kind)),
        _ => None,
    })
}
pub(super) fn coerce(value: &Value, kind: Kind) -> Result<Option<Value>, String> {
    Ok(match value {
        Value::WideProbe(v) if v.kind.bits() == 32 && kind.bits() == 64 => {
            return Err(
                "Widening a truncated small-number payload cannot recover its original bits".into(),
            )
        }
        Value::WideProbe(v) => Some(Value::WideProbe(WideValue { kind, ..v.clone() })),
        Value::WidePart(p) if kind.bits() == 64 => {
            Some(Value::WidePart(WidePart { kind, ..p.clone() }))
        }
        Value::WidePart(_) => {
            return Err("Narrow wide-number limb conversion is not yet proved".into())
        }
        _ => None,
    })
}
pub(super) fn condition(value: Value, state: &State) -> Result<Value, String> {
    if let Value::WideComparison(c) = value {
        return Ok(Value::Test {
            code: format!(
                "{} {} {}",
                part_code(&c.left, state)?,
                c.op,
                part_code(&c.right, state)?
            ),
            refinement: None,
        });
    }
    Ok(value)
}
pub(super) fn binary(
    op: &str,
    a: &Value,
    b: &Value,
    state: &State,
) -> Result<Option<Value>, String> {
    if let (Value::WideProbe(v), Value::Const(n, _)) = (a, b) {
        let (small, object) = tags(&v.origin.ty)?;
        if op == "&" && *n == 255 {
            return Ok(Some(Value::Const(
                if v.repr == WideRepr::Small {
                    small
                } else {
                    object
                },
                v.kind,
            )));
        }
        if op == ">>" && v.repr == WideRepr::Small {
            let signed = v.origin.ty == Ty::I128;
            if *n == 8 && ((signed && v.kind == Kind::I64) || (!signed && v.kind == Kind::U64)) {
                return Ok(Some(Value::WidePart(WidePart {
                    origin: v.origin.clone(),
                    high: false,
                    kind: v.kind,
                })));
            }
            if *n == 63 && signed && v.kind == Kind::I64 {
                return Ok(Some(Value::WidePart(WidePart {
                    origin: v.origin.clone(),
                    high: true,
                    kind: v.kind,
                })));
            }
        }
        return Err("Numeric helper inspects a representation-sensitive wire payload".into());
    }
    if let (Value::WideNonzero, Value::Const(0, _)) = (a, b) {
        if matches!(op, "==" | "!=") {
            return Ok(Some(Value::Bool(op == "!=")));
        }
        return Err("Unknown nonzero limb bits must remain unknown".into());
    }
    if let (Value::WideSign(origin), Value::WidePart(high)) = (a, b) {
        if high.high && origin == &high.origin && op == "^" {
            if let Some((
                proved,
                WideDomain::Signed {
                    high_matches_sign, ..
                },
            )) = &state.wide_domain
            {
                if proved == origin {
                    return Ok(Some(if *high_matches_sign {
                        Value::Const(0, Kind::I64)
                    } else {
                        Value::WideNonzero
                    }));
                }
            }
        }
        return Err("Signed encoder high-limb relation is not proved".into());
    }
    if let (Value::WideBiased(origin), Value::Const(0x00ff_ffff_ffff_ffff, _)) = (a, b) {
        if let Some((proved, WideDomain::Signed { low_fits, .. })) = &state.wide_domain {
            if proved == origin && matches!(op, ">" | "<=") {
                return Ok(Some(Value::Bool((op == "<=") == *low_fits)));
            }
        }
        return Err("Signed small-value range is not proved".into());
    }
    if let (Value::WidePart(p), Value::Const(n, _)) = (a, b) {
        if let Some((origin, domain)) = &state.wide_domain {
            if origin == &p.origin && p.origin.ty == Ty::U128 {
                if p.high && matches!(domain, WideDomain::Small | WideDomain::BigLow) {
                    return Ok(Some(Value::Bool(match op {
                        "==" => *n == 0,
                        "!=" => *n != 0,
                        _ => return Err("Unproved encoder high-limb operation".into()),
                    })));
                }
                if p.high && *domain == WideDomain::BigHigh && *n == 0 && matches!(op, "==" | "!=")
                {
                    return Ok(Some(Value::Bool(op == "!=")));
                }
                if !p.high
                    && p.kind == Kind::U64
                    && *n == 0x00ff_ffff_ffff_ffff
                    && matches!(op, ">" | "<=")
                {
                    if matches!(domain, WideDomain::Small | WideDomain::BigLow) {
                        return Ok(Some(Value::Bool(
                            (op == ">") == (*domain == WideDomain::BigLow),
                        )));
                    }
                }
                if !p.high && *domain == WideDomain::Small && op == "<<" && *n == 8 {
                    return Ok(Some(Value::WideShift(p.origin.clone())));
                }
            }
        }
        if let Some((
            origin,
            WideDomain::Signed {
                high_matches_sign,
                low_fits,
            },
        )) = &state.wide_domain
        {
            if origin == &p.origin && p.origin.ty == Ty::I128 && !p.high {
                if op == ">>" && *n == 63 && p.kind == Kind::I64 {
                    return Ok(Some(Value::WideSign(origin.clone())));
                }
                if op == "-" && *n == (-36028797018963968i64) as u64 {
                    return Ok(Some(Value::WideBiased(origin.clone())));
                }
                if op == "<<" && *n == 8 && *high_matches_sign && *low_fits {
                    return Ok(Some(Value::WideShift(origin.clone())));
                }
            }
        }
        if state.proof_mode {
            return Err("Numeric encoder domain is insufficient for this operation".into());
        }
        let code = part_code(p, state)?;
        if matches!(op, "==" | "!=" | "<" | "<=" | ">" | ">=") {
            return Ok(Some(Value::Test {
                code: format!("{code} {op} {}{}", p.kind.signed(*n), p.kind.name()),
                refinement: None,
            }));
        }
        return Ok(None);
    }
    if let (Value::WideShift(origin), Value::Const(n, _)) = (a, b) {
        if op == "|" && *n == tags(&origin.ty)?.0 {
            return Ok(Some(Value::WideCanonical(origin.clone(), WideRepr::Small)));
        }
        return Err("Small numeric encoder changes the value or tag".into());
    }
    if let (Value::WidePart(a), Value::WidePart(b)) = (a, b) {
        if a.high == b.high
            && a.kind == b.kind
            && a.origin.ty == b.origin.ty
            && matches!(op, "==" | "!=" | "<" | "<=" | ">" | ">=")
        {
            return Ok(Some(Value::WideComparison(WideComparison {
                left: a.clone(),
                right: b.clone(),
                op: op.into(),
            })));
        }
        if state.proof_mode {
            return Err("Incompatible wide-number limbs".into());
        }
        return Ok(None);
    }
    if let (Value::WideComparison(c), Value::Const(n, _)) = (a, b) {
        if *n <= 1 && matches!(op, "==" | "!=") {
            let same = (op == "==") == (*n == 1);
            let mut c = c.clone();
            if !same {
                c.op = match c.op.as_str() {
                    "==" => "!=",
                    "!=" => "==",
                    "<" => ">=",
                    "<=" => ">",
                    ">" => "<=",
                    ">=" => "<",
                    _ => unreachable!(),
                }
                .into();
            }
            return Ok(Some(Value::WideComparison(c)));
        }
    }
    Ok(None)
}
pub(super) fn host(name: &str, args: &[Value], state: &State) -> Result<Option<Value>, String> {
    let projection = match name {
        "obj_to_u128_hi64" => Some((Ty::U128, true)),
        "obj_to_u128_lo64" => Some((Ty::U128, false)),
        "obj_to_i128_hi64" => Some((Ty::I128, true)),
        "obj_to_i128_lo64" => Some((Ty::I128, false)),
        _ => None,
    };
    if let Some((ty, high)) = projection {
        if let Some(Value::WideProbe(v)) = args.first() {
            if v.origin.ty == ty && v.repr == WideRepr::Object {
                return Ok(Some(Value::WidePart(WidePart {
                    origin: v.origin.clone(),
                    high,
                    kind: Kind::I64,
                })));
            }
        }
        return Err("Wide object projection lacks its exact input representation".into());
    }
    if matches!(name, "obj_from_u128_pieces" | "obj_from_i128_pieces") {
        let expected = if name == "obj_from_i128_pieces" {
            Ty::I128
        } else {
            Ty::U128
        };
        if let [Value::Const(hi, _), Value::Const(lo, _)] = args {
            let bits = ((*hi as u128) << 64) | *lo as u128;
            let is_small = if expected == Ty::I128 {
                let n = bits as i128;
                (-36028797018963968..=36028797018963967).contains(&n)
            } else {
                bits < 1 << 56
            };
            if !is_small && !state.proof_mode {
                return Ok(Some(Value::WideCanonical(
                    WideOrigin {
                        code: if expected == Ty::I128 {
                            format!("{}i128", bits as i128)
                        } else {
                            format!("{bits}u128")
                        },
                        ty: expected,
                        raw: false,
                    },
                    WideRepr::Object,
                )));
            }
        }
        if let [Value::WidePart(hi), Value::WidePart(lo)] = args {
            if hi.high
                && !lo.high
                && hi.origin == lo.origin
                && hi.origin.ty == expected
                && state.proof_mode
            {
                return Ok(Some(Value::WideCanonical(
                    hi.origin.clone(),
                    WideRepr::Object,
                )));
            }
        }
        return Err("Wide object encoder has not preserved both original limbs".into());
    }
    Ok(None)
}
fn pure_state(before: &State, after: &State) -> bool {
    before.decision_cursor == after.decision_cursor
        && before.pending_wide == after.pending_wide
        && before.known_conditions == after.known_conditions
        && before.effects == after.effects
        && before.globals == after.globals
        && before.locals == after.locals
        && before.names == after.names
        && before.validated_types == after.validated_types
        && before.keys == after.keys
        && before.present_keys == after.present_keys
        && before.decoded_wide == after.decoded_wide
        && after.pending.is_none()
}
fn probe_state(state: &State) -> State {
    let mut s = state.clone();
    s.proof_mode = true;
    s.pending = None;
    s.decisions.clear();
    s.decision_cursor = 0;
    s
}
fn prove_decoder(recovery: &Recovery, name: &str, position: u64, ty: &Ty, state: &State) -> bool {
    let key = format!("decode:{name}:{ty:?}");
    if let Some(ok) = recovery.wide_proofs.borrow().get(&key).copied() {
        return ok;
    }
    let ok = prove_decoder_uncached(recovery, name, position, ty, state);
    recovery.wide_proofs.borrow_mut().insert(key, ok);
    ok
}
fn prove_encoder(recovery: &Recovery, name: &str, origin: &WideOrigin, state: &State) -> bool {
    let key = format!("encode:{name}:{:?}", origin.ty);
    if let Some(ok) = recovery.wide_proofs.borrow().get(&key).copied() {
        return ok;
    }
    let ok = prove_encoder_uncached(recovery, name, origin, state);
    recovery.wide_proofs.borrow_mut().insert(key, ok);
    ok
}
fn prove_decoder_uncached(
    recovery: &Recovery,
    name: &str,
    position: u64,
    ty: &Ty,
    state: &State,
) -> bool {
    let origin = WideOrigin {
        code: "numeric_probe".into(),
        ty: ty.clone(),
        raw: false,
    };
    for repr in [WideRepr::Small, WideRepr::Object] {
        let before = probe_state(state);
        let mut after = before.clone();
        let Ok(Flow::Value(Value::Unit)) = recovery.call(
            name,
            vec![
                Value::Const(position, Kind::I32),
                Value::WideProbe(WideValue {
                    origin: origin.clone(),
                    repr,
                    kind: Kind::I64,
                }),
            ],
            &mut after,
        ) else {
            return false;
        };
        if !pure_state(&before, &after) {
            return false;
        }
        let mut expected = before;
        if expected
            .write(position, 8, Value::Const(0, Kind::I64))
            .is_err()
        {
            return false;
        }
        if expected
            .write(
                position + 16,
                8,
                Value::WidePart(WidePart {
                    origin: origin.clone(),
                    high: false,
                    kind: Kind::I64,
                }),
            )
            .is_err()
        {
            return false;
        }
        let high = if repr == WideRepr::Small && *ty == Ty::U128 {
            Value::Const(0, Kind::I64)
        } else {
            Value::WidePart(WidePart {
                origin: origin.clone(),
                high: true,
                kind: Kind::I64,
            })
        };
        if expected.write(position + 24, 8, high).is_err() {
            return false;
        }
        if after.cells != expected.cells || after.bytes != expected.bytes {
            return false;
        }
    }
    // The conversion's failure representation is also part of the summary.
    for tag in 0u16..=255 {
        let (small, object) = tags(ty).unwrap();
        if tag as u64 == small || tag as u64 == object {
            continue;
        }
        let before = probe_state(state);
        let mut after = before.clone();
        let Ok(Flow::Value(Value::Unit)) = recovery.call(
            name,
            vec![
                Value::Const(position, Kind::I32),
                Value::TaggedUnknown(tag as u8),
            ],
            &mut after,
        ) else {
            return false;
        };
        if !pure_state(&before, &after) {
            return false;
        }
        let mut expected = before;
        if expected
            .write(position, 8, Value::Const(1, Kind::I64))
            .is_err()
            || expected
                .write(position + 8, 8, Value::Const(34359740419, Kind::I64))
                .is_err()
        {
            return false;
        }
        if after.cells != expected.cells || after.bytes != expected.bytes {
            return false;
        }
    }
    true
}
fn prove_encoder_uncached(
    recovery: &Recovery,
    name: &str,
    origin: &WideOrigin,
    state: &State,
) -> bool {
    let domains = match origin.ty {
        Ty::U128 => vec![WideDomain::Small, WideDomain::BigLow, WideDomain::BigHigh],
        Ty::I128 => [true, false]
            .into_iter()
            .flat_map(|high_matches_sign| {
                [true, false]
                    .into_iter()
                    .map(move |low_fits| WideDomain::Signed {
                        high_matches_sign,
                        low_fits,
                    })
            })
            .collect(),
        _ => return false,
    };
    for domain in domains {
        let before = probe_state(state);
        let mut after = before.clone();
        after.wide_domain = Some((origin.clone(), domain));
        let lo = Value::WidePart(WidePart {
            origin: origin.clone(),
            high: false,
            kind: Kind::I64,
        });
        let hi = Value::WidePart(WidePart {
            origin: origin.clone(),
            high: true,
            kind: Kind::I64,
        });
        let Ok(Flow::Value(Value::WideCanonical(actual, repr))) =
            recovery.call(name, vec![lo, hi], &mut after)
        else {
            return false;
        };
        if actual != *origin
            || repr
                != if matches!(
                    domain,
                    WideDomain::Small
                        | WideDomain::Signed {
                            high_matches_sign: true,
                            low_fits: true
                        }
                ) {
                    WideRepr::Small
                } else {
                    WideRepr::Object
                }
            || !pure_state(&before, &after)
            || before.cells != after.cells
            || before.bytes != after.bytes
        {
            return false;
        }
    }
    true
}
pub(super) fn summarize(
    recovery: &Recovery,
    name: &str,
    args: &[Value],
    state: &mut State,
) -> Result<Option<Flow>, String> {
    if let [Value::WidePart(lo), Value::WidePart(hi)] = args {
        if !lo.high
            && hi.high
            && lo.origin == hi.origin
            && prove_encoder(recovery, name, &lo.origin, state)
        {
            let origin = WideOrigin {
                code: origin_code(&lo.origin, state)?,
                ty: lo.origin.ty.clone(),
                raw: false,
            };
            return Ok(Some(Flow::Value(Value::WideCanonical(
                origin,
                WideRepr::Object,
            ))));
        }
    }
    if !state.proof_mode {
        if let [lo, hi] = args {
            let scalar = |v: &Value| -> Result<Option<String>, String> {
                Ok(match v {
                    Value::Const(_, k) | Value::Number(_, k) if k.bits() == 64 => Some(v.scalar()),
                    Value::WidePart(p) => Some(part_code(p, state)?),
                    _ => None,
                })
            };
            if let (Some(lo), Some(hi)) = (scalar(lo)?, scalar(hi)?) {
                for ty in [Ty::I128, Ty::U128] {
                    let probe = WideOrigin {
                        code: "encoder_probe".into(),
                        ty: ty.clone(),
                        raw: false,
                    };
                    if prove_encoder(recovery, name, &probe, state) {
                        let ident = soroban_spec_rust::types::generate_type_ident(&ty).to_string();
                        let code = if let [Value::Const(lo, _), Value::Const(hi, _)] = args {
                            let n = ((*hi as u128) << 64) | *lo as u128;
                            if ty == Ty::I128 {
                                format!("{}i128", n as i128)
                            } else {
                                format!("{n}u128")
                            }
                        } else {
                            state.bind_expression(
                                "amount",
                                format!("(({hi} as {ident}) << 64) | ({lo} as u64 as {ident})"),
                                ident,
                            )
                        };
                        return Ok(Some(Flow::Value(Value::WideCanonical(
                            WideOrigin {
                                code,
                                ty,
                                raw: false,
                            },
                            WideRepr::Object,
                        ))));
                    }
                }
            }
        }
    }
    let [Value::Const(position, kind), input] = args else {
        return Ok(None);
    };
    if kind.bits() != 32 {
        return Ok(None);
    }
    let candidates = match input {
        Value::Sdk { ty: Ty::I128, .. } => vec![Ty::I128],
        Value::Sdk { ty: Ty::U128, .. } => vec![Ty::U128],
        Value::Raw(..) => vec![Ty::I128, Ty::U128],
        _ => return Ok(None),
    };
    for ty in candidates {
        if !prove_decoder(recovery, name, *position, &ty, state) {
            continue;
        }
        let origin = match input {
            Value::Sdk { code, .. } => WideOrigin {
                code: code.clone(),
                ty: ty.clone(),
                raw: false,
            },
            Value::Raw(code, _) => WideOrigin {
                code: code.clone(),
                ty: ty.clone(),
                raw: true,
            },
            _ => unreachable!(),
        };
        if position
            .checked_add(32)
            .is_none_or(|end| end > state.memory_len || end > 4 * 1024 * 1024)
        {
            return Err("Wide conversion result is outside WASM memory".into());
        }
        if origin.raw {
            let status = Value::Test {
                code: format!(
                    "{}::try_from_val(&env,&{}).is_err()",
                    soroban_spec_rust::types::generate_type_ident(&ty),
                    origin.code
                ),
                refinement: Some(Refinement::WideDecoded(
                    origin.code.clone(),
                    ty.clone(),
                    false,
                )),
            };
            state.write(*position, 8, status)?;
            state
                .pending_wide
                .entry(conversion_key(&origin.code, &origin.ty))
                .or_default()
                .push((*position, origin));
        } else {
            state.write(*position, 8, Value::Const(0, Kind::I64))?;
            state.write(
                *position + 16,
                8,
                Value::WidePart(WidePart {
                    origin: origin.clone(),
                    high: false,
                    kind: Kind::I64,
                }),
            )?;
            state.write(
                *position + 24,
                8,
                Value::WidePart(WidePart {
                    origin,
                    high: true,
                    kind: Kind::I64,
                }),
            )?;
        }
        return Ok(Some(Flow::Value(Value::Unit)));
    }
    Ok(None)
}
pub(super) fn lexicographic(
    recovery: &Recovery,
    branch: &syn::ExprIf,
    condition: &Value,
    state: &State,
) -> Result<Option<Value>, String> {
    let Value::WideComparison(eq) = condition else {
        return Ok(None);
    };
    if !eq.left.high || eq.op != "==" {
        return Ok(None);
    }
    let Some((_, other)) = &branch.else_branch else {
        return Ok(None);
    };
    let mut yes = state.clone();
    let mut no = state.clone();
    let (Ok(Flow::Value(Value::WideComparison(low))), Ok(Flow::Value(Value::WideComparison(high)))) = (
        recovery.block(&branch.then_branch, &mut yes),
        recovery.eval(other, &mut no),
    ) else {
        return Ok(None);
    };
    if !pure_state(state, &yes)
        || !pure_state(state, &no)
        || yes.cells != state.cells
        || no.cells != state.cells
        || yes.bytes != state.bytes
        || no.bytes != state.bytes
    {
        return Ok(None);
    }
    if low.left.high
        || low.right.high
        || !high.left.high
        || !high.right.high
        || low.op != high.op
        || !matches!(low.op.as_str(), "<" | "<=" | ">" | ">=")
        || low.left.kind != Kind::U64
        || low.right.kind != Kind::U64
    {
        return Ok(None);
    }
    if low.left.origin != eq.left.origin
        || low.right.origin != eq.right.origin
        || high.left.origin != eq.left.origin
        || high.right.origin != eq.right.origin
    {
        return Ok(None);
    }
    let required = if eq.left.origin.ty == Ty::I128 {
        Kind::I64
    } else {
        Kind::U64
    };
    if high.left.kind != required || high.right.kind != required {
        return Ok(None);
    }
    Ok(Some(Value::Test {
        code: format!(
            "{} {} {}",
            origin_code(&eq.left.origin, state)?,
            low.op,
            origin_code(&eq.right.origin, state)?
        ),
        refinement: None,
    }))
}
