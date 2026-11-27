//! Strict SDK reconstruction by abstract interpretation of the semantic lifter.
//! Unknown values, branches and effects are rejected; there are no default bodies.
use super::Model;
#[path = "sdk_docs.rs"]
mod docs;
#[path = "sdk_errors.rs"]
mod errors;
#[path = "sdk_maps.rs"]
mod maps;
#[path = "sdk_wide.rs"]
mod wide;
use quote::ToTokens;
use std::collections::{BTreeMap, HashMap};
use stellar_xdr::curr::{
    Limited, Limits, ReadXdr, ScSpecEntry, ScSpecFunctionV0, ScSpecTypeDef as Ty,
};
use syn::{Expr, FnArg, ImplItem, Item, Lit, Pat, Stmt};
use wasmparser::{DataKind, Operator, Parser, Payload};
use wide::{WideComparison, WideDomain, WideOrigin, WidePart, WideRepr, WideValue};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    I32,
    U32,
    I64,
    U64,
}
impl Kind {
    fn bits(self) -> u32 {
        if matches!(self, Self::I32 | Self::U32) {
            32
        } else {
            64
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::I32 => "i32",
            Self::U32 => "u32",
            Self::I64 => "i64",
            Self::U64 => "u64",
        }
    }
    fn mask(self, n: u64) -> u64 {
        if self.bits() == 32 {
            n & 0xffff_ffff
        } else {
            n
        }
    }
    fn signed(self, n: u64) -> i128 {
        match self {
            Self::I32 => n as i32 as i128,
            Self::I64 => n as i64 as i128,
            _ => n as i128,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
enum Refinement {
    Type(String, Ty, bool),
    Present(String, bool),
    WideDecoded(String, Ty, bool),
}
impl Refinement {
    fn invert(self) -> Self {
        match self {
            Self::Type(raw, ty, yes) => Self::Type(raw, ty, !yes),
            Self::Present(key, yes) => Self::Present(key, !yes),
            Self::WideDecoded(raw, ty, yes) => Self::WideDecoded(raw, ty, !yes),
        }
    }
}
#[derive(Clone, Debug, PartialEq)]
enum Value {
    // Used only to prove the boundary rejects other value categories. Payload
    // bits remain unknown; a zero object handle must never stand in for all.
    TaggedUnknown(u8),
    Const(u64, Kind),
    Bool(bool),
    Unit,
    Tuple(Vec<Value>),
    Sdk {
        code: String,
        ty: Ty,
    },
    Number(String, Kind),
    U32Number(String, Kind),
    Raw(String, Kind),
    LowWord(String),
    Tag(String),
    Test {
        code: String,
        refinement: Option<Refinement>,
    },
    PackedU32 {
        code: String,
        tag: u32,
        kind: Kind,
    },
    Sequence(Vec<Value>),
    Record {
        code: String,
        fields: Vec<(String, Value)>,
    },
    WideProbe(WideValue),
    WidePart(WidePart),
    WideComparison(WideComparison),
    WideShift(WideOrigin),
    WideSign(WideOrigin),
    WideBiased(WideOrigin),
    WideNonzero,
    WideCanonical(WideOrigin, WideRepr),
}
impl Value {
    fn constant(&self) -> Result<u64, String> {
        if let Self::Const(n, _) = self {
            Ok(*n)
        } else {
            Err("A memory address or loop bound is not statically known".into())
        }
    }
    fn scalar(&self) -> String {
        match self {
            Self::TaggedUnknown(_) => "<unknown payload>".into(),
            Self::LowWord(_) => "<unknown low word>".into(),
            Self::Const(n, k) => format!("{}{suffix}", k.signed(*n), suffix = k.name()),
            Self::Bool(v) => v.to_string(),
            Self::Number(code, _) => code.clone(),
            Self::U32Number(code, k) => format!("({code} as {})", k.name()),
            Self::Sdk { code, .. } => code.clone(),
            Self::Unit => "()".into(),
            Self::Tuple(_) => "<tuple>".into(),
            Self::Raw(code, _)
            | Self::Tag(code)
            | Self::Test { code, .. }
            | Self::PackedU32 { code, .. } => code.clone(),
            Self::Sequence(_) => "<sequence>".into(),
            Self::Record { code, .. } => code.clone(),
            Self::WideProbe(_)
            | Self::WidePart(_)
            | Self::WideComparison(_)
            | Self::WideShift(_)
            | Self::WideSign(_)
            | Self::WideBiased(_)
            | Self::WideNonzero
            | Self::WideCanonical(..) => "<unresolved wide operation>".into(),
        }
    }
    fn ty(&self) -> Option<Ty> {
        match self {
            Self::Sdk { ty, .. } => Some(ty.clone()),
            Self::Bool(_) => Some(Ty::Bool),
            Self::Record { .. } => Some(maps::map_ty()),
            _ => None,
        }
    }
    fn tag(&self) -> Option<u8> {
        match self {
            Self::TaggedUnknown(tag) => Some(*tag),
            Self::Record { .. } => Some(76),
            Self::Sdk { ty, .. } => match ty {
                Ty::String => Some(73),
                Ty::Symbol => None,
                Ty::Address => Some(77),
                Ty::Vec(_) => Some(75),
                Ty::Map(_) => Some(76),
                Ty::U32 => Some(4),
                Ty::I32 => Some(5),
                Ty::Bytes | Ty::BytesN(_) => Some(72),
                _ => None,
            },
            _ => None,
        }
    }
}

#[derive(Clone, Debug)]
enum Flow {
    Value(Value),
    Return(Value),
    Break(Option<String>),
    Continue(Option<String>),
    Trap,
    Panic(String),
}
impl Flow {
    fn value(self) -> Result<Value, String> {
        match self {
            Self::Value(v) => Ok(v),
            _ => Err("Control flow used where a scalar value was expected".into()),
        }
    }
}

#[derive(Clone)]
struct State {
    locals: HashMap<String, Value>,
    globals: HashMap<String, Value>,
    bytes: BTreeMap<u64, Option<u8>>,
    memory_len: u64,
    cells: BTreeMap<(u64, usize), Value>,
    effects: Vec<String>,
    names: HashMap<String, usize>,
    steps: usize,
    depth: usize,
    decisions: Vec<bool>,
    decision_cursor: usize,
    pending: Option<String>,
    validated_types: HashMap<String, Ty>,
    decoded_u32: HashMap<String, String>,
    keys: HashMap<String, String>,
    present_keys: std::collections::HashSet<String>,
    proof_mode: bool,
    wide_domain: Option<(WideOrigin, WideDomain)>,
    decoded_wide: HashMap<String, String>,
    pending_wide: HashMap<String, Vec<(u64, WideOrigin)>>,
    known_conditions: HashMap<String, bool>,
}
// Only immutable recovered expressions are memoized. Live host results are
// bound to fresh names before any condition is emitted.
fn canonical_condition(code: &str) -> (String, bool) {
    fn normalize(expr: syn::Expr) -> (syn::Expr, bool) {
        match expr {
            syn::Expr::Paren(p) => normalize(*p.expr),
            syn::Expr::Group(p) => normalize(*p.expr),
            syn::Expr::Unary(u) if matches!(u.op, syn::UnOp::Not(_)) => {
                let (e, yes) = normalize(*u.expr);
                (e, !yes)
            }
            syn::Expr::Binary(mut b) => {
                let inverse = match b.op {
                    syn::BinOp::Ne(_) => Some(syn::parse_quote!(==)),
                    syn::BinOp::Le(_) => Some(syn::parse_quote!(>)),
                    syn::BinOp::Ge(_) => Some(syn::parse_quote!(<)),
                    _ => None,
                };
                if let Some(op) = inverse {
                    b.op = op;
                    (syn::Expr::Binary(b), true)
                } else {
                    (syn::Expr::Binary(b), false)
                }
            }
            syn::Expr::MethodCall(mut m) if m.method == "is_err" && m.args.is_empty() => {
                m.method = syn::Ident::new("is_ok", m.method.span());
                (syn::Expr::MethodCall(m), true)
            }
            e => (e, false),
        }
    }
    match syn::parse_str(code) {
        Ok(expr) => {
            let (expr, inverse) = normalize(expr);
            (expr.to_token_stream().to_string(), inverse)
        }
        Err(_) => (code.into(), false),
    }
}
impl State {
    fn storage_key(&mut self, value: &Value) -> Result<String, String> {
        let code = wire_value(value)?;
        if !matches!(value, Value::Sequence(_)) {
            return Ok(code);
        }
        if let Some(key) = self.keys.get(&code) {
            return Ok(key.clone());
        }
        let n = self.names.entry("key".into()).or_default();
        *n += 1;
        let name = if *n == 1 {
            "key".into()
        } else {
            format!("key_{n}")
        };
        self.effects.push(format!("let {name} = {code};"));
        self.keys.insert(code, name.clone());
        Ok(name)
    }
    fn choose(&mut self, value: Value) -> Result<bool, String> {
        let value = wide::condition(value, self)?;
        match value {
            Value::Bool(value) => Ok(value),
            Value::Const(n, _) => Ok(n != 0),
            Value::Test { code, refinement } => {
                let (condition, inverted) = canonical_condition(&code);
                let taken = if let Some(known) = self.known_conditions.get(&condition) {
                    *known ^ inverted
                } else {
                    let i = self.decision_cursor;
                    self.decision_cursor += 1;
                    let Some(taken) = self.decisions.get(i).copied() else {
                        self.pending = Some(code);
                        return Err("Explore symbolic branch".into());
                    };
                    self.known_conditions.insert(condition, taken ^ inverted);
                    taken
                };
                match refinement {
                    Some(Refinement::Type(raw, ty, valid_when)) if taken == valid_when => {
                        self.validated_types.insert(raw, ty);
                    }
                    Some(Refinement::Present(key, present_when)) => {
                        if taken == present_when {
                            self.present_keys.insert(key);
                        } else {
                            self.present_keys.remove(&key);
                        }
                    }
                    Some(Refinement::WideDecoded(raw, ty, valid_when)) => {
                        let valid = taken == valid_when;
                        let key = wide::conversion_key(&raw, &ty);
                        if valid {
                            self.validated_types.insert(raw.clone(), ty.clone());
                            if !self.decoded_wide.contains_key(&key) {
                                let ident = soroban_spec_rust::types::generate_type_ident(&ty);
                                let preferred = if let Some(name) = raw.strip_suffix("_result") {
                                    name.to_string()
                                } else if let Some((name, index)) = raw
                                    .rsplit_once("_result_")
                                    .filter(|(_, i)| i.parse::<usize>().is_ok())
                                {
                                    format!("{name}_{index}")
                                } else {
                                    "decoded".into()
                                };
                                let Value::Sdk { code, .. } = self.bind(
                                    &preferred,
                                    format!("{ident}::try_from_val(&env,&{raw}).unwrap()"),
                                    ty,
                                ) else {
                                    unreachable!()
                                };
                                self.decoded_wide.insert(key.clone(), code);
                            }
                        }
                        for (position, origin) in self.pending_wide.remove(&key).unwrap_or_default()
                        {
                            self.write(position, 8, Value::Const(u64::from(!valid), Kind::I64))?;
                            if valid {
                                self.write(
                                    position + 16,
                                    8,
                                    Value::WidePart(WidePart {
                                        origin: origin.clone(),
                                        high: false,
                                        kind: Kind::I64,
                                    }),
                                )?;
                                self.write(
                                    position + 24,
                                    8,
                                    Value::WidePart(WidePart {
                                        origin,
                                        high: true,
                                        kind: Kind::I64,
                                    }),
                                )?;
                            } else {
                                self.write(position + 8, 8, Value::Const(34359740419, Kind::I64))?;
                            }
                        }
                    }
                    _ => {}
                }
                Ok(taken)
            }
            _ => Err("Dynamic control flow requires further SDK recovery".into()),
        }
    }
    fn tick(&mut self) -> Result<(), String> {
        self.steps += 1;
        if self.steps > 100_000 {
            Err("SDK analysis instruction limit reached".into())
        } else {
            Ok(())
        }
    }
    fn bind_expression(&mut self, preferred: &str, code: String, rust_ty: String) -> String {
        let n = self.names.entry(preferred.into()).or_default();
        *n += 1;
        let name = if *n == 1 {
            preferred.to_string()
        } else {
            format!("{preferred}_{n}")
        };
        self.effects
            .push(format!("let {name}: {rust_ty} = {code};"));
        name
    }
    fn bind(&mut self, preferred: &str, code: String, ty: Ty) -> Value {
        let rust_ty = soroban_spec_rust::types::generate_type_ident(&ty).to_string();
        let code = self.bind_expression(preferred, code, rust_ty);
        Value::Sdk { code, ty }
    }
    fn write(&mut self, position: u64, width: usize, value: Value) -> Result<(), String> {
        if self
            .pending_wide
            .values()
            .flatten()
            .any(|(p, _)| position < p + 32 && position + width as u64 > *p)
        {
            return Err(
                "Overwriting a deferred wide conversion requires resolving its original branch"
                    .into(),
            );
        }
        if position
            .checked_add(width as u64)
            .is_none_or(|end| end > self.memory_len || end > 4 * 1024 * 1024)
        {
            return Err("SDK memory analysis exceeds its limit".into());
        }
        self.cells
            .retain(|(p, w), _| *p + *w as u64 <= position || *p >= position + width as u64);
        if let Value::Const(n, _) = &value {
            for (i, b) in n.to_le_bytes().iter().enumerate().take(width) {
                self.bytes.insert(position + i as u64, Some(*b));
            }
        }
        if !matches!(value, Value::Const(..)) {
            for i in 0..width {
                self.bytes.insert(position + i as u64, None);
            }
        }
        self.cells.insert((position, width), value);
        Ok(())
    }
    fn read(&self, position: u64, width: usize) -> Result<Value, String> {
        if self.proof_mode {
            return Err("Numeric helper proof cannot assume mutable memory contents".into());
        }
        if self
            .pending_wide
            .values()
            .flatten()
            .any(|(p, _)| position < p + 32 && position + width as u64 > p + 8)
        {
            return Err("Wide conversion fields need their original success/failure branch".into());
        }
        if width > 8
            || position
                .checked_add(width as u64)
                .is_none_or(|end| end > self.memory_len)
        {
            return Err("Read outside the declared WASM memory".into());
        }
        if let Some(value) = self.cells.get(&(position, width)) {
            if !matches!(value, Value::Const(..)) {
                return Ok(value.clone());
            }
        }
        if let Some(((start, stored_width), value)) = self
            .cells
            .iter()
            .find(|((p, w), _)| *p <= position && *w as u64 + *p >= position + width as u64)
        {
            let offset = position - start;
            if *stored_width == 8 && offset + width as u64 <= 4 {
                let low = match value {
                    Value::PackedU32 { tag, .. } => Some(*tag as u64),
                    Value::Sdk { .. } => value.tag().map(u64::from),
                    _ => None,
                };
                if let Some(low) = low {
                    let mask = (1u64 << (width * 8)) - 1;
                    return Ok(Value::Const((low >> (offset * 8)) & mask, Kind::I32));
                }
                if offset == 0 && width == 4 {
                    if let Value::Raw(raw, _) = value {
                        return Ok(Value::LowWord(raw.clone()));
                    }
                }
            }
            if *stored_width == 8 && offset == 4 && width == 4 {
                match value {
                    Value::Sdk { code, ty: Ty::U32 } | Value::PackedU32 { code, .. } => {
                        return Ok(Value::U32Number(code.clone(), Kind::I32));
                    }
                    Value::Sdk { code, ty: Ty::I32 } => {
                        return Ok(Value::Number(code.clone(), Kind::I32));
                    }
                    _ => {}
                }
            }
        }
        if self.cells.iter().any(|((p, w), v)| {
            !matches!(v, Value::Const(..))
                && *p < position + width as u64
                && *p + *w as u64 > position
        }) {
            return Err("Partial reads of symbolic memory are not yet recovered".into());
        }
        let mut bytes = [0_u8; 8];
        for (i, b) in bytes.iter_mut().enumerate().take(width) {
            *b = self
                .bytes
                .get(&(position + i as u64))
                .copied()
                .unwrap_or(Some(0))
                .ok_or("Unknown byte after partial symbolic write")?;
        }
        Ok(Value::Const(
            u64::from_le_bytes(bytes),
            if width <= 4 { Kind::I32 } else { Kind::I64 },
        ))
    }
}

struct Recovery<'a> {
    model: &'a Model,
    entries: &'a [ScSpecEntry],
    ambiguous_types: &'a std::collections::HashSet<String>,
    error_names: BTreeMap<u32, String>,
    functions: HashMap<String, syn::ImplItemFn>,
    free: HashMap<String, syn::ItemFn>,
    wide_proofs: std::cell::RefCell<HashMap<String, bool>>,
}

fn coerce(value: Value, ty: &syn::Type) -> Result<Value, String> {
    if let (Value::Tuple(values), syn::Type::Tuple(types)) = (&value, ty) {
        return values
            .iter()
            .cloned()
            .zip(&types.elems)
            .map(|(v, t)| coerce(v, t))
            .collect::<Result<Vec<_>, _>>()
            .map(Value::Tuple);
    }
    let kind = match ty.to_token_stream().to_string().as_str() {
        "i32" => Kind::I32,
        "u32" | "usize" => Kind::U32,
        "i64" => Kind::I64,
        "u64" => Kind::U64,
        _ => {
            return Err(format!(
                "Unexpected type in WASM lowering: {}",
                ty.to_token_stream()
            ))
        }
    };
    if let Some(value) = wide::coerce(&value, kind)? {
        return Ok(value);
    }
    Ok(match value {
        Value::TaggedUnknown(_) => value,
        Value::Sdk { code, ty: Ty::U32 } if kind.bits() == 64 => {
            Value::PackedU32 { code, tag: 4, kind }
        }
        Value::Record { .. } if kind.bits() == 32 => Value::Const(76, kind),
        Value::Sdk { ref ty, .. } if kind.bits() == 32 => {
            let tag = value
                .tag()
                .ok_or("This SDK wire cast does not have a known low word")?;
            if !matches!(
                ty,
                Ty::U32
                    | Ty::I32
                    | Ty::String
                    | Ty::Address
                    | Ty::Bytes
                    | Ty::BytesN(_)
                    | Ty::Vec(_)
                    | Ty::Map(_)
            ) {
                return Err("Unsupported SDK wire cast".into());
            }
            Value::Const(tag as u64, kind)
        }
        Value::PackedU32 { tag, .. } if kind.bits() == 32 => Value::Const(tag as u64, kind),
        Value::PackedU32 { code, tag, .. } => Value::PackedU32 { code, tag, kind },
        Value::Raw(code, _) if kind.bits() == 32 => Value::LowWord(code),
        Value::Raw(code, _) => Value::Raw(code, kind),
        Value::LowWord(_) if kind.bits() == 64 => {
            return Err("Widening an unknown SDK low word is not recovered".into())
        }
        Value::Const(n, k) => Value::Const(kind.mask(k.signed(n) as u64), kind),
        Value::U32Number(code, k) => {
            if k == Kind::I32 && kind.bits() == 64 {
                Value::Number(format!("({code} as i32 as {})", kind.name()), kind)
            } else {
                Value::U32Number(code, kind)
            }
        }
        Value::Number(code, k) if k != kind => {
            Value::Number(format!("({code} as {})", kind.name()), kind)
        }
        other => other,
    })
}
impl Recovery<'_> {
    fn assign(place: &Expr, value: Value, state: &mut State) -> Result<(), String> {
        match place {
            Expr::Paren(p) => Self::assign(&p.expr, value, state),
            Expr::Group(p) => Self::assign(&p.expr, value, state),
            Expr::Path(path) => {
                state.locals.insert(
                    path.path
                        .segments
                        .last()
                        .ok_or("Empty assignment target")?
                        .ident
                        .to_string(),
                    value,
                );
                Ok(())
            }
            Expr::Tuple(tuple) => {
                let Value::Tuple(values) = value else {
                    return Err("Tuple assignment received a scalar".into());
                };
                if tuple.elems.len() != values.len() {
                    return Err("Tuple assignment arity mismatch".into());
                }
                for (place, value) in tuple.elems.iter().zip(values) {
                    Self::assign(place, value, state)?;
                }
                Ok(())
            }
            Expr::Infer(_) => Ok(()),
            Expr::Field(field) => {
                if state.proof_mode {
                    return Err("Numeric helper proofs cannot access mutable globals".into());
                }
                if !matches!(field.base.as_ref(),Expr::Path(p)if p.path.is_ident("self")) {
                    return Err("Unsupported local field assignment".into());
                }
                let syn::Member::Named(name) = &field.member else {
                    return Err("Unsupported assignment".into());
                };
                state.globals.insert(name.to_string(), value);
                Ok(())
            }
            _ => Err(format!(
                "Unsupported state assignment: {}",
                place.to_token_stream()
            )),
        }
    }
    fn call(&self, name: &str, args: Vec<Value>, state: &mut State) -> Result<Flow, String> {
        if !state.proof_mode {
            if let Some(flow) = wide::summarize(self, name, &args, state)? {
                return Ok(flow);
            }
        }
        if name == "trap_unreachable" || name == "trap_indirect_type_mismatch" {
            return Ok(Flow::Trap);
        }
        if state.depth >= 32 {
            return Err("SDK analysis call-depth limit reached".into());
        }
        let (sig, block) = if let Some(f) = self.functions.get(name) {
            (&f.sig, &f.block)
        } else if let Some(f) = self.free.get(name) {
            (&f.sig, f.block.as_ref())
        } else {
            return Err(format!("Unsupported SDK helper {name}"));
        };
        let saved = std::mem::take(&mut state.locals);
        state.depth += 1;
        let mut i = 0;
        for arg in &sig.inputs {
            if let FnArg::Typed(arg) = arg {
                let Pat::Ident(pat) = arg.pat.as_ref() else {
                    return Err("Unrecognized argument binding".into());
                };
                state.locals.insert(
                    pat.ident.to_string(),
                    args.get(i).cloned().ok_or("Missing function argument")?,
                );
                i += 1;
            }
        }
        let result = self.block(block, state);
        state.locals = saved;
        state.depth -= 1;
        result.map(|flow| match flow {
            Flow::Return(value) => Flow::Value(value),
            other => other,
        })
    }
    fn block(&self, block: &syn::Block, state: &mut State) -> Result<Flow, String> {
        let mut result = Flow::Value(Value::Unit);
        for stmt in &block.stmts {
            state.tick()?;
            result = match stmt {
                Stmt::Local(local) => {
                    let value = if let Some(init) = &local.init {
                        match self.eval(&init.expr, state)? {
                            Flow::Value(v) => v,
                            other => return Ok(other),
                        }
                    } else {
                        return Err("Uninitialized local in SDK recovery".into());
                    };
                    Self::bind_pattern(&local.pat, value, state)?;
                    Flow::Value(Value::Unit)
                }
                Stmt::Expr(expr, semi) => {
                    let result = self.eval(expr, state)?;
                    if semi.is_some() && matches!(result, Flow::Value(_)) {
                        Flow::Value(Value::Unit)
                    } else {
                        result
                    }
                }
                _ => return Err("Unsupported generated SDK statement".into()),
            };
            if !matches!(result, Flow::Value(_)) {
                return Ok(result);
            }
        }
        Ok(result)
    }
    fn bind_pattern(pattern: &Pat, value: Value, state: &mut State) -> Result<(), String> {
        match pattern {
            Pat::Ident(pat) => {
                state.locals.insert(pat.ident.to_string(), value);
                Ok(())
            }
            Pat::Type(pat) => Self::bind_pattern(&pat.pat, coerce(value, &pat.ty)?, state),
            Pat::Tuple(pat) => {
                let Value::Tuple(values) = value else {
                    return Err("Tuple binding received a scalar".into());
                };
                if values.len() != pat.elems.len() {
                    return Err("Tuple arity mismatch".into());
                }
                for (p, v) in pat.elems.iter().zip(values) {
                    Self::bind_pattern(p, v, state)?;
                }
                Ok(())
            }
            Pat::Wild(_) => Ok(()),
            _ => Err("Unsupported generated binding shape".into()),
        }
    }
    fn eval(&self, expr: &Expr, state: &mut State) -> Result<Flow, String> {
        state.tick()?;
        let value = match expr {
            Expr::Paren(e) => return self.eval(&e.expr, state),
            Expr::Group(e) => return self.eval(&e.expr, state),
            Expr::Lit(lit) => match &lit.lit {
                Lit::Int(n) => {
                    let kind = match n.suffix() {
                        "i32" => Kind::I32,
                        "u32" | "usize" => Kind::U32,
                        "u64" => Kind::U64,
                        _ => Kind::I64,
                    };
                    Value::Const(
                        kind.mask(n.base10_parse::<u64>().map_err(|e| e.to_string())?),
                        kind,
                    )
                }
                Lit::Bool(b) => Value::Bool(b.value),
                _ => return Err("Unexpected literal in instruction lowering".into()),
            },
            Expr::Path(path) => {
                let name = path
                    .path
                    .segments
                    .last()
                    .ok_or("Empty path")?
                    .ident
                    .to_string();
                state
                    .locals
                    .get(&name)
                    .cloned()
                    .ok_or_else(|| format!("Unresolved instruction local {name}"))?
            }
            Expr::Field(field) => {
                if state.proof_mode {
                    return Err("Numeric helper proofs cannot access mutable globals".into());
                }
                let syn::Member::Named(name) = &field.member else {
                    return Err("Unsupported field access".into());
                };
                state
                    .globals
                    .get(&name.to_string())
                    .cloned()
                    .ok_or("Unknown module global")?
            }
            Expr::Cast(cast) => {
                let value = self.eval(&cast.expr, state)?.value()?;
                let value = wide::condition(value, state)?;
                coerce(value, &cast.ty)?
            }
            Expr::Unary(unary) => {
                let value = self.eval(&unary.expr, state)?.value()?;
                match (&unary.op, value) {
                    (syn::UnOp::Neg(_), Value::Const(n, k)) => {
                        Value::Const(k.mask(n.wrapping_neg()), k)
                    }
                    (syn::UnOp::Not(_), Value::Bool(v)) => Value::Bool(!v),
                    (syn::UnOp::Not(_), Value::Const(n, k)) => Value::Const(k.mask(!n), k),
                    _ => return Err("Unsupported symbolic unary operation".into()),
                }
            }
            Expr::Binary(binary) => {
                let a = self.eval(&binary.left, state)?.value()?;
                let b = self.eval(&binary.right, state)?.value()?;
                self.binary(&binary.op.to_token_stream().to_string(), a, b, state)?
            }
            Expr::Assign(assign) => {
                let value = self.eval(&assign.right, state)?.value()?;
                Self::assign(&assign.left, value, state)?;
                Value::Unit
            }
            Expr::If(branch) => {
                let condition = self.eval(&branch.cond, state)?.value()?;
                if let Some(value) = wide::lexicographic(self, branch, &condition, state)? {
                    return Ok(Flow::Value(value));
                }
                let known = state.choose(condition)?;
                return if known {
                    self.block(&branch.then_branch, state)
                } else if let Some((_, other)) = &branch.else_branch {
                    self.eval(other, state)
                } else {
                    Ok(Flow::Value(Value::Unit))
                };
            }
            Expr::Match(branch) => {
                let value = self.eval(&branch.expr, state)?.value()?;
                for arm in &branch.arms {
                    if arm.guard.is_some() {
                        return Err("Guarded instruction match is not recovered".into());
                    }
                    let taken = match &arm.pat {
                        Pat::Wild(_) => true,
                        Pat::Lit(literal) => {
                            let pattern = self.eval(&Expr::Lit(literal.clone()), state)?.value()?;
                            let test = self.binary("==", value.clone(), pattern, state)?;
                            state.choose(test)?
                        }
                        _ => return Err("Unsupported instruction match pattern".into()),
                    };
                    if taken {
                        return self.eval(&arm.body, state);
                    }
                }
                return Err("Non-exhaustive instruction match".into());
            }
            Expr::Block(block) => {
                let label = block.label.as_ref().map(|l| l.name.ident.to_string());
                let result = self.block(&block.block, state)?;
                return Ok(match result {
                    Flow::Break(ref target) if target == &label => Flow::Value(Value::Unit),
                    other => other,
                });
            }
            Expr::Loop(loop_) => {
                let label = loop_.label.as_ref().map(|l| l.name.ident.to_string());
                for _ in 0..4096 {
                    let result = self.block(&loop_.body, state)?;
                    match result {
                        Flow::Break(ref target) if target.is_none() || target == &label => {
                            return Ok(Flow::Value(Value::Unit))
                        }
                        Flow::Continue(ref target) if target.is_none() || target == &label => {
                            continue
                        }
                        Flow::Value(_) => continue,
                        other => return Ok(other),
                    }
                }
                return Err("A non-static loop could not be recovered as SDK Rust".into());
            }
            Expr::Break(b) => {
                if b.expr.is_some() {
                    return Err("Break value not recovered".into());
                }
                return Ok(Flow::Break(b.label.as_ref().map(|l| l.ident.to_string())));
            }
            Expr::Continue(c) => {
                return Ok(Flow::Continue(
                    c.label.as_ref().map(|l| l.ident.to_string()),
                ))
            }
            Expr::Return(r) => {
                return Ok(Flow::Return(if let Some(v) = &r.expr {
                    self.eval(v, state)?.value()?
                } else {
                    Value::Unit
                }))
            }
            Expr::Call(call) => {
                let Expr::Path(path) = call.func.as_ref() else {
                    return Err("Unsupported direct call".into());
                };
                let names: Vec<_> = path
                    .path
                    .segments
                    .iter()
                    .map(|s| s.ident.to_string())
                    .collect();
                let args = call
                    .args
                    .iter()
                    .map(|a| self.eval(a, state)?.value())
                    .collect::<Result<Vec<_>, String>>()?;
                if names.len() == 2 && names[1] == "from" {
                    if let Some(Value::Bool(v)) = args.first() {
                        Value::Const(u64::from(*v), Kind::I32)
                    } else if let Some(Value::Test { .. } | Value::WideComparison(_)) = args.first()
                    {
                        args[0].clone()
                    } else {
                        return Err("Unsupported scalar conversion".into());
                    }
                } else {
                    return self.call(names.last().ok_or("Empty function name")?, args, state);
                }
            }
            Expr::MethodCall(call) => {
                let name = call.method.to_string();
                let args = call
                    .args
                    .iter()
                    .map(|a| self.eval(a, state)?.value())
                    .collect::<Result<Vec<_>, String>>()?;
                if let Expr::Field(field) = call.receiver.as_ref() {
                    if matches!(&field.member,syn::Member::Named(n) if n=="imports") {
                        let index = name
                            .strip_prefix("import")
                            .and_then(|n| n.parse::<usize>().ok())
                            .ok_or("Unknown host binding")?;
                        return self.host(index, args, state);
                    }
                }
                if name.starts_with("func") {
                    return self.call(&name, args, state);
                }
                if let Some(operation) = name.strip_prefix("wrapping_") {
                    let a = self.eval(&call.receiver, state)?.value()?;
                    let b = args.into_iter().next().ok_or("Missing numeric argument")?;
                    self.binary(
                        match operation {
                            "add" => "+",
                            "sub" => "-",
                            "mul" => "*",
                            "shl" => "<<",
                            "shr" => ">>",
                            _ => return Err(format!("Unsupported numeric operation {operation}")),
                        },
                        a,
                        b,
                        state,
                    )?
                } else if matches!(
                    name.as_str(),
                    "w64" | "w32" | "w8" | "w16" | "w8_64" | "w16_64" | "w32_64"
                ) {
                    let width = match name.as_str() {
                        "w64" => 8,
                        "w32" | "w32_64" => 4,
                        "w16" | "w16_64" => 2,
                        _ => 1,
                    };
                    let pos = args[0]
                        .constant()?
                        .checked_add(args[1].constant()?)
                        .ok_or("Memory overflow")?;
                    let value = if name.ends_with("_64") {
                        coerce(args[2].clone(), &syn::parse_quote!(i32))?
                    } else {
                        args[2].clone()
                    };
                    state.write(pos, width, value)?;
                    Value::Unit
                } else if matches!(
                    name.as_str(),
                    "r64"
                        | "r32"
                        | "r8u"
                        | "r16u"
                        | "r8s"
                        | "r16s"
                        | "r8u64"
                        | "r8s64"
                        | "r16u64"
                        | "r16s64"
                        | "r32u64"
                        | "r32s64"
                ) {
                    let width = match name.as_str() {
                        "r64" => 8,
                        "r32" | "r32u64" | "r32s64" => 4,
                        "r16u" | "r16s" | "r16u64" | "r16s64" => 2,
                        _ => 1,
                    };
                    let pos = args[0]
                        .constant()?
                        .checked_add(args[1].constant()?)
                        .ok_or("Memory overflow")?;
                    let value = state.read(pos, width)?;
                    let signed = name.contains('s');
                    let kind = if name.ends_with("64") {
                        Kind::I64
                    } else {
                        Kind::I32
                    };
                    if let Value::Const(n, _) = value {
                        let n = if signed {
                            ((n << (64 - width * 8)) as i64 >> (64 - width * 8)) as u64
                        } else {
                            n
                        };
                        Value::Const(kind.mask(n), kind)
                    } else if name == "r64" {
                        coerce(value, &syn::parse_quote!(i64))?
                    } else if name == "r32u64" {
                        coerce(
                            coerce(value, &syn::parse_quote!(u32))?,
                            &syn::parse_quote!(i64),
                        )?
                    } else if name == "r32s64" {
                        coerce(
                            coerce(value, &syn::parse_quote!(i32))?,
                            &syn::parse_quote!(i64),
                        )?
                    } else {
                        value
                    }
                } else {
                    return Err(format!("Unsupported generated method {name}"));
                }
            }
            Expr::Tuple(tuple) => {
                if tuple.elems.is_empty() {
                    Value::Unit
                } else {
                    Value::Tuple(
                        tuple
                            .elems
                            .iter()
                            .map(|e| self.eval(e, state)?.value())
                            .collect::<Result<Vec<_>, _>>()?,
                    )
                }
            }
            _ => {
                return Err(format!(
                    "Unsupported instruction expression: {}",
                    expr.to_token_stream()
                ))
            }
        };
        Ok(Flow::Value(value))
    }
    fn binary(&self, op: &str, a: Value, b: Value, state: &mut State) -> Result<Value, String> {
        if let Value::Sdk { code, ty: Ty::Val } = &a {
            return self.binary(op, Value::Raw(code.clone(), Kind::I64), b, state);
        }
        if let Some(value) = wide::binary(op, &a, &b, state)? {
            return Ok(value);
        }
        if !state.proof_mode {
            if let Some(value) = wide::scalar_limb(&a, state)? {
                return self.binary(op, value, b, state);
            }
            if let Some(value) = wide::scalar_limb(&b, state)? {
                return self.binary(op, a, value, state);
            }
        }
        if matches!(op, "+" | "-" | "*") {
            let number_kind = |v: &Value| match v {
                Value::Number(_, k) | Value::Const(_, k) => Some(*k),
                _ => None,
            };
            if let (Value::Test { code, .. }, Some(kind)) = (&a, number_kind(&b)) {
                return self.binary(
                    op,
                    Value::Number(format!("{}::from({code})", kind.name()), kind),
                    b,
                    state,
                );
            }
            if let (Some(kind), Value::Test { code, .. }) = (number_kind(&a), &b) {
                return self.binary(
                    op,
                    a,
                    Value::Number(format!("{}::from({code})", kind.name()), kind),
                    state,
                );
            }
        }
        if let (Value::TaggedUnknown(tag), Value::Const(n, _)) = (&a, &b) {
            if matches!(op, "==" | "!=") && *tag != *n as u8 {
                return Ok(Value::Bool(op == "!="));
            }
        }
        if matches!(a, Value::Const(..))
            && matches!(b, Value::TaggedUnknown(_))
            && matches!(op, "==" | "!=")
        {
            return self.binary(op, b, a, state);
        }
        if let (Value::Const(x, k), Value::Const(y, _)) = (&a, &b) {
            let result = match op {
                "+" => x.wrapping_add(*y),
                "-" => x.wrapping_sub(*y),
                "*" => x.wrapping_mul(*y),
                "&" => x & y,
                "|" => x | y,
                "^" => x ^ y,
                "<<" => x.wrapping_shl((*y as u32) % k.bits()),
                ">>" => {
                    if matches!(k, Kind::I32 | Kind::I64) {
                        (k.signed(*x) >> ((*y as u32) % k.bits())) as u64
                    } else {
                        x.wrapping_shr((*y as u32) % k.bits())
                    }
                }
                "==" => return Ok(Value::Bool(x == y)),
                "!=" => return Ok(Value::Bool(x != y)),
                "<" => return Ok(Value::Bool(k.signed(*x) < k.signed(*y))),
                "<=" => return Ok(Value::Bool(k.signed(*x) <= k.signed(*y))),
                ">" => return Ok(Value::Bool(k.signed(*x) > k.signed(*y))),
                ">=" => return Ok(Value::Bool(k.signed(*x) >= k.signed(*y))),
                _ => return Err(format!("Unknown scalar operator {op}")),
            };
            return Ok(Value::Const(k.mask(result), *k));
        }
        if matches!(a, Value::Const(..)) && !matches!(b, Value::Const(..)) {
            let reverse = match op {
                "==" | "!=" | "&" | "|" | "^" => Some(op),
                "<" => Some(">"),
                "<=" => Some(">="),
                ">" => Some("<"),
                ">=" => Some("<="),
                _ => None,
            };
            if let Some(reverse) = reverse {
                return self.binary(reverse, b, a, state);
            }
        }
        if op == "&" && matches!(b, Value::Const(255, _)) {
            if let Some(tag) = a.tag() {
                return Ok(Value::Const(tag as u64, Kind::I64));
            }
        }
        if let Value::Sdk { code, ty: Ty::U32 } = &a {
            let kind = match &b {
                Value::Const(_, kind) if kind.bits() == 64 => *kind,
                _ => Kind::I64,
            };
            return self.binary(
                op,
                Value::PackedU32 {
                    code: code.clone(),
                    tag: 4,
                    kind,
                },
                b,
                state,
            );
        }
        if let Value::Raw(raw, kind) = &a {
            if state.validated_types.get(raw) == Some(&Ty::U32)
                && !matches!(op,"&" if matches!(b,Value::Const(255,_)))
            {
                let code = if let Some(code) = state.decoded_u32.get(raw) {
                    code.clone()
                } else {
                    let Value::Sdk { code, .. } = state.bind(
                        "count",
                        format!("u32::try_from_val(&env,&{raw}).unwrap()"),
                        Ty::U32,
                    ) else {
                        unreachable!()
                    };
                    state.decoded_u32.insert(raw.clone(), code.clone());
                    code
                };
                return self.binary(
                    op,
                    Value::PackedU32 {
                        code,
                        tag: 4,
                        kind: *kind,
                    },
                    b,
                    state,
                );
            }
        }
        if let (Value::PackedU32 { code, tag, kind }, Value::Const(n, _)) = (&a, &b) {
            if matches!(op, "&" | "|" | "^") {
                let high = (*n >> 32) as u32;
                let low = *n as u32;
                let payload = match (op, high) {
                    ("&", u32::MAX) | ("|", 0) | ("^", 0) => code.clone(),
                    _ => format!("({code} {op} {high}u32)"),
                };
                let tag = match op {
                    "&" => tag & low,
                    "|" => tag | low,
                    _ => tag ^ low,
                };
                return Ok(Value::PackedU32 {
                    code: payload,
                    tag,
                    kind: *kind,
                });
            }
            if op == ">>" && *n == 32 {
                return Ok(if *kind == Kind::I64 {
                    Value::Number(format!("({code} as i32 as i64)"), Kind::I64)
                } else {
                    Value::U32Number(code.clone(), Kind::U64)
                });
            }
            if matches!(op, "==" | "!=" | "<" | "<=" | ">" | ">=") {
                let bound_code = if *kind == Kind::I64 {
                    format!("{}i32", (*n >> 32) as u32 as i32)
                } else {
                    format!("{}u32", *n >> 32)
                };
                let left = if *kind == Kind::I64 {
                    format!("({code} as i32)")
                } else {
                    code.clone()
                };
                let low = *n as u32;
                let comparison = match op {
                    "==" | "!=" if *tag != low => return Ok(Value::Bool(op == "!=")),
                    "==" => "==",
                    "!=" => "!=",
                    "<" if *tag < low => "<=",
                    "<" => "<",
                    "<=" if *tag <= low => "<=",
                    "<=" => "<",
                    ">" if *tag > low => ">=",
                    ">" => ">",
                    ">=" if *tag >= low => ">=",
                    _ => ">",
                };
                return Ok(Value::Test {
                    code: format!("{left} {comparison} {bound_code}"),
                    refinement: None,
                });
            }
        }
        if op == "&" && matches!(b, Value::Const(255, _)) {
            if let Value::Raw(code, _) | Value::LowWord(code) = a {
                return Ok(Value::Tag(code));
            }
            if let Value::PackedU32 { tag, .. } = a {
                return Ok(Value::Const((tag & 255) as u64, Kind::I64));
            }
        }
        if let (Value::Const(n, _), Value::Test { .. }) = (&a, &b) {
            if matches!(op, "==" | "!=") {
                return self.binary(op, b, a, state);
            }
            if (op == "|" && *n == 0) || (op == "&" && *n == 1) {
                return Ok(b);
            }
        }
        if let (Value::Test { .. }, Value::Const(n, _)) = (&a, &b) {
            if (op == "|" && *n == 0) || (op == "&" && *n == 1) {
                return Ok(a);
            }
            if op == "^" && *n <= 1 {
                if *n == 0 {
                    return Ok(a);
                }
                let Value::Test { code, refinement } = a else {
                    unreachable!()
                };
                return Ok(Value::Test {
                    code: format!("!({code})"),
                    refinement: refinement.map(Refinement::invert),
                });
            }
        }
        if let (Value::Test { code: a, .. }, Value::Test { code: b, .. }) = (&a, &b) {
            if matches!(op, "|" | "&" | "^" | "==" | "!=") {
                return Ok(Value::Test {
                    code: format!("({a}) {op} ({b})"),
                    refinement: None,
                });
            }
        }
        if let (Value::Tag(raw), Value::Const(tag, _)) = (&a, &b) {
            if matches!(op, "==" | "!=") {
                let (name, ty) = match tag {
                    2 => ("()", Ty::Void),
                    4 => ("u32", Ty::U32),
                    5 => ("i32", Ty::I32),
                    72 => ("soroban_sdk::Bytes", Ty::Bytes),
                    73 => ("soroban_sdk::String", Ty::String),
                    75 => (
                        "soroban_sdk::Vec<soroban_sdk::Val>",
                        Ty::Vec(Box::new(stellar_xdr::curr::ScSpecTypeVec {
                            element_type: Box::new(Ty::Val),
                        })),
                    ),
                    76 => (
                        "soroban_sdk::Map<soroban_sdk::Val,soroban_sdk::Val>",
                        Ty::Map(Box::new(stellar_xdr::curr::ScSpecTypeMap {
                            key_type: Box::new(Ty::Val),
                            value_type: Box::new(Ty::Val),
                        })),
                    ),
                    77 => ("soroban_sdk::Address", Ty::Address),
                    _ => return Err("This stored value category is not yet recovered".into()),
                };
                let valid = op == "==";
                let name = if name.contains('<') || name == "()" {
                    format!("<{name}>")
                } else {
                    name.to_string()
                };
                return Ok(Value::Test {
                    code: format!(
                        "{name}::try_from_val(&env, &{raw}).is_{}()",
                        if valid { "ok" } else { "err" }
                    ),
                    refinement: Some(Refinement::Type(raw.clone(), ty, valid)),
                });
            }
        }
        if let (Value::Raw(raw, _), Value::Const(n, _)) = (&a, &b) {
            if matches!(op, "==" | "!=") && *n <= 1 {
                return Ok(Value::Test {
                    code: format!(
                        "bool::try_from_val(&env, &{raw}).ok() {op} Some({})",
                        *n == 1
                    ),
                    refinement: Some(Refinement::Type(raw.clone(), Ty::Bool, op == "==")),
                });
            }
        }
        if let (Value::Test { code, refinement }, Value::Const(n, _)) = (&a, &b) {
            if matches!(op, "==" | "!=") && *n <= 1 {
                let same = (op == "==") == (*n == 1);
                return Ok(Value::Test {
                    code: if same {
                        code.clone()
                    } else {
                        format!("!({code})")
                    },
                    refinement: refinement.as_ref().map(|proof| {
                        if same {
                            proof.clone()
                        } else {
                            proof.clone().invert()
                        }
                    }),
                });
            }
        }
        if let (Value::Raw(raw, _), Value::Const(n, _)) = (&a, &b) {
            if state.validated_types.get(raw) == Some(&Ty::U32)
                && *n as u32 == 0
                && matches!(op, ">=" | "<")
            {
                let count = state
                    .decoded_u32
                    .get(raw)
                    .ok_or("U32 comparison lacks a validated payload")?;
                return Ok(Value::Test {
                    code: format!("{count} {op} {}u32", n >> 32),
                    refinement: None,
                });
            }
        }
        if op == ">>" && matches!(b, Value::Const(32, _)) {
            match &a {
                Value::Sdk { code, ty: Ty::U32 } | Value::PackedU32 { code, .. } => {
                    return Ok(Value::U32Number(code.clone(), Kind::U64))
                }
                Value::Raw(raw, _) if state.validated_types.get(raw) == Some(&Ty::U32) => {
                    let name = if let Some(name) = state.decoded_u32.get(raw) {
                        name.clone()
                    } else {
                        let Value::Sdk { code, .. } = state.bind(
                            "count",
                            format!("u32::try_from_val(&env, &{raw}).unwrap()"),
                            Ty::U32,
                        ) else {
                            unreachable!()
                        };
                        state.decoded_u32.insert(raw.clone(), code.clone());
                        code
                    };
                    return Ok(Value::U32Number(name, Kind::U64));
                }
                _ => {}
            }
        }
        if let Value::U32Number(left, k) = &a {
            if op == "<<" && matches!(b, Value::Const(32, _)) && k.bits() == 64 {
                return Ok(Value::PackedU32 {
                    code: left.clone(),
                    tag: 0,
                    kind: *k,
                });
            }
            if let Value::U32Number(_, _) | Value::Const(..) = &b {
                let source_kind = if *k == Kind::I32 {
                    Kind::I32
                } else {
                    Kind::U32
                };
                let left = if source_kind == Kind::I32 {
                    format!("({left} as i32)")
                } else {
                    left.clone()
                };
                let right = match &b {
                    Value::U32Number(code, _) => {
                        if source_kind == Kind::I32 {
                            format!("({code} as i32)")
                        } else {
                            code.clone()
                        }
                    }
                    Value::Const(n, old) => {
                        let signed = old.signed(*n);
                        if signed < 0 || signed > u32::MAX as i128 {
                            return Err("Numeric constant exceeds recovered range".into());
                        }
                        format!(
                            "{}{suffix}",
                            source_kind.signed(*n),
                            suffix = source_kind.name()
                        )
                    }
                    _ => unreachable!(),
                };
                if matches!(op, "==" | "!=" | "<" | "<=" | ">" | ">=") {
                    return Ok(Value::Test {
                        code: format!("{left} {op} {right}"),
                        refinement: None,
                    });
                }
                if k.bits() == 32 && matches!(op, "+" | "-" | "*") {
                    let Value::U32Number(left, _) = &a else {
                        unreachable!()
                    };
                    let right = match &b {
                        Value::U32Number(code, _) => code.clone(),
                        Value::Const(n, _) => format!("{}u32", *n as u32),
                        _ => unreachable!(),
                    };
                    return Ok(Value::U32Number(
                        format!(
                            "({left}).{}({right})",
                            match op {
                                "+" => "wrapping_add",
                                "-" => "wrapping_sub",
                                _ => "wrapping_mul",
                            }
                        ),
                        *k,
                    ));
                }
            }
        }
        if let (Value::U32Number(left, k), Value::Const(n, other)) = (&a, &b) {
            if k.bits() == 64 && matches!(op, "+" | "-" | "*") {
                return Ok(Value::Number(
                    format!(
                        "({left} as {}).{}({}{})",
                        k.name(),
                        match op {
                            "+" => "wrapping_add",
                            "-" => "wrapping_sub",
                            _ => "wrapping_mul",
                        },
                        other.signed(*n),
                        k.name()
                    ),
                    *k,
                ));
            }
        }
        if op == "<<" && matches!(b, Value::Const(32, _)) {
            if let Value::Number(code, kind) = &a {
                if kind.bits() == 64 {
                    return Ok(Value::PackedU32 {
                        code: format!("({code} as u32)"),
                        tag: 0,
                        kind: *kind,
                    });
                }
            }
        }
        if let (Value::PackedU32 { code, tag, kind }, Value::Const(n, _)) = (&a, &b) {
            if op == "|" && *n <= u32::MAX as u64 {
                return Ok(Value::PackedU32 {
                    code: code.clone(),
                    tag: *tag | *n as u32,
                    kind: *kind,
                });
            }
            if op == "+" {
                let low = *tag as u64 + (*n & 0xffff_ffff);
                let increment = ((*n >> 32) as u32).wrapping_add((low >> 32) as u32);
                return Ok(Value::PackedU32 {
                    code: format!("({code}).wrapping_add({increment}u32)"),
                    tag: low as u32,
                    kind: *kind,
                });
            }
        }
        if let Value::Number(left, kind) = &a {
            if let Value::Number(_, _) | Value::Const(..) = &b {
                let right = b.scalar();
                return match op {
                    "+" | "-" | "*" => Ok(Value::Number(
                        format!(
                            "({left}).{}({right})",
                            match op {
                                "+" => "wrapping_add",
                                "-" => "wrapping_sub",
                                _ => "wrapping_mul",
                            }
                        ),
                        *kind,
                    )),
                    "&" | "|" | "^" => {
                        Ok(Value::Number(format!("(({left}) {op} ({right}))"), *kind))
                    }
                    "<<" | ">>" => Ok(Value::Number(
                        format!(
                            "({left}).{}({right} as u32)",
                            if op == "<<" {
                                "wrapping_shl"
                            } else {
                                "wrapping_shr"
                            }
                        ),
                        *kind,
                    )),
                    "==" | "!=" | "<" | "<=" | ">" | ">=" => Ok(Value::Test {
                        code: format!("{left} {op} {right}"),
                        refinement: None,
                    }),
                    _ => Err(format!(
                        "A symbolic {op} operation is not yet represented safely"
                    )),
                };
            }
        }
        Err(format!(
            "A symbolic {op} operation is not yet represented safely: {a:?}, {b:?}"
        ))
    }
    fn return_value(&self, value: &Value, ty: &Ty, state: &State) -> Result<String, String> {
        if let Some(code) = maps::return_record(value, ty, self, state)? {
            return Ok(code);
        }
        if *ty == Ty::Val {
            return match value {
                Value::Raw(code, _) | Value::Sdk { code, ty: Ty::Val } => Ok(code.clone()),
                _ => wire_value(value).map(|code| format!("({code}).into_val(&env)")),
            };
        }
        if let Value::Raw(raw, _) = value {
            if state.validated_types.get(raw) == Some(ty) {
                let name = soroban_spec_rust::types::generate_type_ident(ty).to_string();
                let name = if name.contains('<') {
                    format!("<{name}>")
                } else {
                    name
                };
                return Ok(format!("{name}::try_from_val(&env, &{raw}).unwrap()"));
            }
        }
        if let Ty::Result(result) = ty {
            if let Value::Const(n, _) = value {
                if *n as u32 == 3 {
                    let Ty::Udt(error) = result.error_type.as_ref() else {
                        return Err("Contract error has an unsupported result type".into());
                    };
                    for entry in self.entries {
                        let ScSpecEntry::UdtErrorEnumV0(def) = entry else {
                            continue;
                        };
                        if def.name != error.name {
                            continue;
                        }
                        if let Some(case) = def.cases.iter().find(|c| c.value == (*n >> 32) as u32)
                        {
                            return Ok(format!(
                                "Err({}::{})",
                                def.name.to_utf8_string().map_err(|e| e.to_string())?,
                                case.name.to_utf8_string().map_err(|e| e.to_string())?
                            ));
                        }
                    }
                    return Err("Contract error code has no matching interface case".into());
                }
            }
            return Ok(format!(
                "Ok({})",
                self.return_value(value, &result.ok_type, state)?
            ));
        }
        sdk_value(value, ty, false)
    }
    fn typed_union(&self, values: &[Value]) -> Result<Option<Value>, String> {
        let Some(Value::Const(tag, _)) = values.first() else {
            return Ok(None);
        };
        if *tag as u8 != 14 {
            return Ok(None);
        }
        let variant = small_symbol(*tag)?;
        for entry in self.entries {
            let ScSpecEntry::UdtUnionV0(union) = entry else {
                continue;
            };
            for case in union.cases.iter() {
                let stellar_xdr::curr::ScSpecUdtUnionCaseV0::TupleV0(case) = case else {
                    continue;
                };
                if case.name.to_utf8_string().map_err(|e| e.to_string())? != variant
                    || case.type_.len() + 1 != values.len()
                {
                    continue;
                }
                let fields = values[1..]
                    .iter()
                    .zip(case.type_.iter())
                    .map(|(v, t)| sdk_value(v, t, true))
                    .collect::<Result<Vec<_>, _>>();
                let Ok(fields) = fields else {
                    continue;
                };
                let name = union.name.to_utf8_string().map_err(|e| e.to_string())?;
                return Ok(Some(Value::Sdk {
                    code: format!("{name}::{variant}({})", fields.join(",")),
                    ty: Ty::Udt(stellar_xdr::curr::ScSpecTypeUdt {
                        name: union.name.clone(),
                    }),
                }));
            }
        }
        Ok(None)
    }
    fn host(&self, index: usize, args: Vec<Value>, state: &mut State) -> Result<Flow, String> {
        let import = self.model.imports.get(index).ok_or("Missing host import")?;
        let name = import.definition["name"]
            .as_str()
            .ok_or("Missing host name")?;
        if let Some(value) = maps::host(name, &args, state)? {
            return Ok(Flow::Value(value));
        }
        if let Some(value) = wide::host(name, &args, state)? {
            return Ok(Flow::Value(value));
        }
        let val = match name {
            "call" => {
                let address = match &args[0] {
                    Value::Raw(raw, _) if state.validated_types.get(raw) == Some(&Ty::Address) => {
                        format!("soroban_sdk::Address::try_from_val(&env,&{raw}).unwrap()")
                    }
                    _ => sdk_value(&args[0], &Ty::Address, false)?,
                };
                let symbol = match &args[1] {
                    Value::Sdk { ty: Ty::Symbol, .. } => sdk_value(&args[1], &Ty::Symbol, false)?,
                    Value::Const(raw, _) if *raw as u8 == 14 => wire_value(&args[1])?,
                    _ => {
                        return Err("Nested call function name is not proved to be a Symbol".into())
                    }
                };
                let arguments = match &args[2] {
                    Value::Sequence(values) => {
                        let values = values
                            .iter()
                            .map(|v| wire_value(v).map(|code| format!("({code}).into_val(&env)")))
                            .collect::<Result<Vec<_>, _>>()?;
                        format!("soroban_sdk::Vec::from_array(&env,[{}])", values.join(","))
                    }
                    Value::Sdk {
                        code,
                        ty: Ty::Vec(_),
                    } => format!("{code}.to_vals()"),
                    _ => return Err("Nested call arguments are not completely recovered".into()),
                };
                let preferred = if let Value::Const(raw, _) = &args[1] {
                    small_symbol(*raw)
                        .ok()
                        .filter(|name| syn::parse_str::<syn::Ident>(name).is_ok())
                        .map(|name| format!("{name}_result"))
                } else {
                    None
                };
                let Value::Sdk{code,..}=state.bind(preferred.as_deref().unwrap_or("call_result"),format!("env.invoke_contract::<soroban_sdk::Val>(&({address}),&({symbol}),{arguments})"),Ty::Val) else {unreachable!()};
                state.present_keys.clear();
                Value::Raw(code, Kind::I64)
            }
            "obj_cmp" => {
                let ty = args
                    .iter()
                    .find_map(|value| match value {
                        Value::Sdk { ty, .. } => Some(ty.clone()),
                        Value::Raw(raw, _) => state.validated_types.get(raw).cloned(),
                        _ => None,
                    })
                    .ok_or("Object comparison lacks a proven type")?;
                if !matches!(ty, Ty::Address | Ty::Bytes | Ty::String) {
                    return Err("Object comparison requires matching proved object types".into());
                }
                let values = args
                    .iter()
                    .map(|v| {
                        if let Value::Raw(raw, _) = v {
                            if state.validated_types.get(raw) != Some(&ty) {
                                return Err("Compared stored value lacks its original type guard"
                                    .to_string());
                            }
                            let name = soroban_spec_rust::types::generate_type_ident(&ty);
                            Ok(format!("{name}::try_from_val(&env,&{raw}).unwrap()"))
                        } else {
                            sdk_value(v, &ty, false)
                        }
                    })
                    .collect::<Result<Vec<_>, String>>()?;
                let Value::Sdk {code,..}=state.bind("comparison",format!("match ({}).cmp(&({})) {{ core::cmp::Ordering::Less => -1i64, core::cmp::Ordering::Equal => 0i64, core::cmp::Ordering::Greater => 1i64 }}",values[0],values[1]),Ty::I64) else {unreachable!()};
                Value::Number(code, Kind::I64)
            }
            "del_contract_data" => {
                let storage = storage(&args[1])?;
                let key = state.storage_key(&args[0])?;
                state.present_keys.remove(&format!("{storage}:{key}"));
                state
                    .effects
                    .push(format!("env.storage().{storage}().remove(&{key});"));
                Value::Const(2, Kind::I64)
            }
            "extend_contract_data_ttl" => {
                let storage = storage(&args[1])?;
                if storage == "instance" {
                    return Err("Instance TTL must use its contract-instance host operation".into());
                }
                let key = state.storage_key(&args[0])?;
                let threshold = sdk_u32(&args[2], state)?;
                let extend_to = sdk_u32(&args[3], state)?;
                state.effects.push(format!(
                    "env.storage().{storage}().extend_ttl(&{key},{threshold},{extend_to});"
                ));
                Value::Const(2, Kind::I64)
            }
            "get_ledger_sequence" | "get_ledger_version" => state.bind(
                if name == "get_ledger_sequence" {
                    "ledger_sequence"
                } else {
                    "protocol_version"
                },
                format!(
                    "env.ledger().{}()",
                    if name == "get_ledger_sequence" {
                        "sequence"
                    } else {
                        "protocol_version"
                    }
                ),
                Ty::U32,
            ),
            "get_ledger_timestamp" => {
                state.bind("timestamp", "env.ledger().timestamp()".into(), Ty::U64)
            }
            "get_current_contract_address" => state.bind(
                "contract_address",
                "env.current_contract_address()".into(),
                Ty::Address,
            ),
            "fail_with_error" => {
                let raw = args[0].constant()?;
                if raw as u32 != 3 {
                    return Err("Only proven contract error codes can be recovered".into());
                }
                let code = (raw >> 32) as u32;
                let error = self.error_names.get(&code).cloned().unwrap_or_else(|| {
                    format!("soroban_sdk::Error::from_contract_error({code}u32)")
                });
                return Ok(Flow::Panic(format!("env.panic_with_error({error})")));
            }
            "bytes_len" | "vec_len" | "map_len" => {
                if let Value::Sequence(values) = &args[0] {
                    if name == "vec_len" {
                        return Ok(Flow::Value(Value::Const(
                            ((values.len() as u64) << 32) | 4,
                            Kind::I64,
                        )));
                    }
                }
                let Value::Sdk { code, ty } = &args[0] else {
                    return Err("Collection length requires its recovered original type".into());
                };
                if !matches!(
                    (name, ty),
                    ("bytes_len", Ty::Bytes | Ty::BytesN(_))
                        | ("vec_len", Ty::Vec(_))
                        | ("map_len", Ty::Map(_))
                ) {
                    return Err("Collection length does not match its original host type".into());
                }
                state.bind("length", format!("{code}.len()"), Ty::U32)
            }
            "contract_event" => {
                let Value::Sequence(topics) = &args[0] else {
                    return Err("Event topics are not completely recovered".into());
                };
                let mut emitted = None;
                for entry in self.entries {
                    let ScSpecEntry::EventV0(event) = entry else {
                        continue;
                    };
                    if event.data_format != stellar_xdr::curr::ScSpecEventDataFormat::SingleValue
                        || event.params.len() != 1
                        || event.prefix_topics.len() != topics.len()
                    {
                        continue;
                    }
                    if !event.prefix_topics.iter().zip(topics).all(|(topic,v)|matches!(v,Value::Const(n,_) if *n as u8==14 && small_symbol(*n).ok().as_deref()==Some(&topic.to_utf8_string_lossy()))){continue;}
                    let param = &event.params[0];
                    if param.location != stellar_xdr::curr::ScSpecEventParamLocationV0::Data {
                        continue;
                    }
                    let data = sdk_value(&args[1], &param.type_, true)?;
                    emitted = Some(format!(
                        "{} {{ {}: {data} }}.publish(&env);",
                        event.name.to_utf8_string().map_err(|e| e.to_string())?,
                        param.name.to_utf8_string().map_err(|e| e.to_string())?
                    ));
                    break;
                }
                state.effects.push(
                    emitted.ok_or("Published event does not match a supported event interface")?,
                );
                Value::Const(2, Kind::I64)
            }
            "has_contract_data" => {
                let storage = storage(&args[1])?;
                let key = state.storage_key(&args[0])?;
                let Value::Sdk { code, .. } = state.bind(
                    "exists",
                    format!("env.storage().{storage}().has(&{key})"),
                    Ty::Bool,
                ) else {
                    unreachable!()
                };
                Value::Test {
                    code,
                    refinement: Some(Refinement::Present(format!("{storage}:{key}"), true)),
                }
            }
            "get_contract_data" => {
                let storage = storage(&args[1])?;
                let key = state.storage_key(&args[0])?;
                if !state.present_keys.contains(&format!("{storage}:{key}")) {
                    return Err("Storage presence is not proven; SDK unwrap would change MissingValue into a VM trap".into());
                }
                let Value::Sdk { code, .. } = state.bind(
                    "stored",
                    format!(
                        "env.storage().{storage}().get::<_, soroban_sdk::Val>(&{key}).unwrap()"
                    ),
                    Ty::Val,
                ) else {
                    unreachable!()
                };
                Value::Raw(code, Kind::I64)
            }
            "put_contract_data" => {
                let storage = storage(&args[2])?;
                let key = state.storage_key(&args[0])?;
                state.present_keys.insert(format!("{storage}:{key}"));
                let value = wire_value(&args[1])?;
                state
                    .effects
                    .push(format!("env.storage().{storage}().set(&{key}, &{value});"));
                Value::Const(2, Kind::I64)
            }
            "extend_current_contract_instance_and_code_ttl" => {
                let threshold = tagged_u32(&args[0])?;
                let extend = tagged_u32(&args[1])?;
                state.effects.push(format!(
                    "env.storage().instance().extend_ttl({threshold}, {extend});"
                ));
                Value::Const(2, Kind::I64)
            }
            "require_auth" => {
                let address = if let Value::Raw(raw, _) = &args[0] {
                    if state.validated_types.get(raw) != Some(&Ty::Address) {
                        return Err("Authorization address lacks its original type guard".into());
                    }
                    let Value::Sdk { code, .. } = state.bind(
                        "address",
                        format!("soroban_sdk::Address::try_from_val(&env,&{raw}).unwrap()"),
                        Ty::Address,
                    ) else {
                        unreachable!()
                    };
                    code
                } else {
                    sdk_value(&args[0], &Ty::Address, false)?
                };
                state.effects.push(format!("{address}.require_auth();"));
                Value::Const(2, Kind::I64)
            }
            "string_new_from_linear_memory" | "symbol_new_from_linear_memory" => {
                let pos = tagged_u32(&args[0])?;
                let len = tagged_u32(&args[1])?;
                if len > 1024 * 1024 {
                    return Err("String exceeds SDK analysis limit".into());
                }
                let data = (0..len)
                    .map(|i| state.read(pos + i, 1)?.constant().map(|b| b as u8))
                    .collect::<Result<Vec<_>, String>>()?;
                let text = String::from_utf8(data).map_err(|_| "Non-UTF8 SDK string")?;
                let (ty, name_) = if name.starts_with("string") {
                    (Ty::String, "String")
                } else {
                    (Ty::Symbol, "Symbol")
                };
                state.bind(
                    "text",
                    format!(
                        "soroban_sdk::{name_}::{}(&env,{text:?})",
                        if name_ == "String" { "from_str" } else { "new" }
                    ),
                    ty,
                )
            }
            "vec_new_from_linear_memory" => {
                let pos = tagged_u32(&args[0])?;
                let count = tagged_u32(&args[1])?;
                if count > 1024 {
                    return Err("SDK vector construction exceeds analysis limit".into());
                }
                let values = (0..count)
                    .map(|i| state.read(pos + i * 8, 8))
                    .collect::<Result<Vec<_>, _>>()?;
                if let Some(value) = self.typed_union(&values)? {
                    return Ok(Flow::Value(value));
                }
                let ty = values.first().and_then(Value::ty);
                if ty.is_none() || values.iter().any(|v| v.ty() != ty) {
                    return Ok(Flow::Value(Value::Sequence(values)));
                }
                let ty = ty.unwrap();
                let exprs = values
                    .iter()
                    .map(|v| sdk_value(v, &ty, true))
                    .collect::<Result<Vec<_>, _>>()?;
                let ty = Ty::Vec(Box::new(stellar_xdr::curr::ScSpecTypeVec {
                    element_type: Box::new(ty),
                }));
                state.bind(
                    "values",
                    format!("soroban_sdk::Vec::from_array(&env,[{}])", exprs.join(",")),
                    ty,
                )
            }
            _ => return Err(format!("SDK host operation {name} is not yet recovered")),
        };
        Ok(Flow::Value(val))
    }
}

fn tagged_u32(value: &Value) -> Result<u64, String> {
    let raw = value.constant()?;
    if raw as u32 != 4 {
        return Err("Invalid encoded U32Val in SDK memory operation".into());
    }
    Ok(raw >> 32)
}
fn sdk_u32(value: &Value, state: &State) -> Result<String, String> {
    match value {
        Value::Raw(raw, _) if state.validated_types.get(raw) == Some(&Ty::U32) => {
            Ok(format!("u32::try_from_val(&env,&{raw}).unwrap()"))
        }
        _ => sdk_value(value, &Ty::U32, false),
    }
}
fn storage(value: &Value) -> Result<&'static str, String> {
    match value.constant()? {
        0 => Ok("temporary"),
        1 => Ok("persistent"),
        2 => Ok("instance"),
        _ => Err("Unrecognized contract storage kind".into()),
    }
}
fn small_symbol(value: u64) -> Result<String, String> {
    let mut body = value >> 8;
    if body >> 54 != 0 {
        return Err("Malformed short symbol".into());
    }
    let mut text = Vec::new();
    while body != 0 {
        let code = (body & 63) as u8;
        let ch = match code {
            1 => b'_',
            2..=11 => b'0' + code - 2,
            12..=37 => b'A' + code - 12,
            38..=63 => b'a' + code - 38,
            _ => return Err("Malformed short symbol".into()),
        };
        text.push(ch);
        body >>= 6;
    }
    text.reverse();
    String::from_utf8(text).map_err(|e| e.to_string())
}
fn wire_value(value: &Value) -> Result<String, String> {
    match value {
        Value::Const(n, _) if *n as u8 == 11 => Ok(format!("{}i128", (*n as i64) >> 8)),
        Value::Const(n, _) if *n as u8 == 10 => Ok(format!("{}u128", n >> 8)),
        Value::Const(n, _) if *n as u8 == 14 => Ok(format!(
            "soroban_sdk::symbol_short!({:?})",
            small_symbol(*n)?
        )),
        Value::Const(n, _) if *n as u32 == 4 => Ok(format!("{}u32", n >> 32)),
        Value::Const(0, _) => Ok("false".into()),
        Value::Const(1, _) => Ok("true".into()),
        Value::Const(2, _) | Value::Unit => Ok("()".into()),
        Value::Sdk {
            ty: Ty::U128 | Ty::I128,
            ..
        } => Err(
            "A wide argument must be decoded and re-encoded before SDK wire substitution".into(),
        ),
        Value::WideCanonical(origin, _) if !origin.raw => Ok(origin.code.clone()),
        Value::Record { code, .. } => Ok(format!("{code}.clone()")),
        Value::Sdk { code, .. } | Value::Raw(code, _) => Ok(code.clone()),
        Value::Sequence(values) => Ok(format!(
            "({},)",
            values
                .iter()
                .map(|v| match v {
                    Value::Sdk { ty, .. } => sdk_value(v, ty, true),
                    _ => wire_value(v),
                })
                .collect::<Result<Vec<_>, _>>()?
                .join(",")
        )),
        Value::PackedU32 { code, tag: 4, .. } => Ok(code.clone()),
        _ => Err(format!("A host value is not yet recovered: {value:?}")),
    }
}
fn sdk_value(value: &Value, ty: &Ty, clone: bool) -> Result<String, String> {
    match (value, ty) {
        (Value::Const(n, _), Ty::I128) if *n as u8 == 11 => wire_value(value),
        (Value::Const(n, _), Ty::U128) if *n as u8 == 10 => wire_value(value),
        (Value::Record { code, .. }, Ty::Map(t))
            if *t.key_type == Ty::Val && *t.value_type == Ty::Val =>
        {
            Ok(code.clone())
        }
        (Value::WideCanonical(origin, _), _) if &origin.ty == ty && !origin.raw => {
            Ok(origin.code.clone())
        }
        (
            Value::Sdk {
                ty: Ty::U128 | Ty::I128,
                ..
            },
            _,
        ) => Err("Wide wire representation has not been reconstructed".into()),
        (Value::Sdk { code, ty: actual }, _) if actual == ty => Ok(
            if clone
                && !matches!(
                    ty,
                    Ty::Val
                        | Ty::U32
                        | Ty::I32
                        | Ty::Bool
                        | Ty::U64
                        | Ty::I64
                        | Ty::U128
                        | Ty::I128
                )
            {
                format!("{code}.clone()")
            } else {
                code.clone()
            },
        ),
        (Value::Const(n, _), Ty::Void) if *n == 2 => Ok("()".into()),
        (Value::Unit, Ty::Void) => Ok("()".into()),
        (Value::Const(n, _), Ty::U32) if *n as u32 == 4 => Ok(format!("{}u32", n >> 32)),
        (Value::PackedU32 { code, tag: 4, .. }, Ty::U32) => Ok(code.clone()),
        (Value::Test { code, .. }, Ty::Bool) => Ok(code.clone()),
        (Value::Const(n, _), Ty::Bool) if *n <= 1 => Ok((*n == 1).to_string()),
        _ => Err("Returned SDK type is not yet recovered".into()),
    }
}

fn validate_ident(bytes: &[u8]) -> Result<(), String> {
    let name = std::str::from_utf8(bytes).map_err(|_| "Interface name is not UTF-8")?;
    syn::parse_str::<syn::Ident>(name)
        .map_err(|_| format!("Interface name {name:?} is not a Rust identifier"))?;
    Ok(())
}
fn validate_ty(ty: &Ty) -> Result<(), String> {
    match ty {
        Ty::Udt(t) => validate_ident(t.name.as_ref())?,
        Ty::Option(t) => validate_ty(&t.value_type)?,
        Ty::Result(t) => {
            validate_ty(&t.ok_type)?;
            validate_ty(&t.error_type)?;
        }
        Ty::Vec(t) => validate_ty(&t.element_type)?,
        Ty::Map(t) => {
            validate_ty(&t.key_type)?;
            validate_ty(&t.value_type)?;
        }
        Ty::Tuple(t) => {
            for ty in t.value_types.iter() {
                validate_ty(ty)?;
            }
        }
        _ => {}
    }
    Ok(())
}
fn declared_type_name(entry: &ScSpecEntry) -> Option<String> {
    match entry {
        ScSpecEntry::UdtStructV0(s) => s.name.to_utf8_string().ok(),
        ScSpecEntry::UdtUnionV0(s) => s.name.to_utf8_string().ok(),
        ScSpecEntry::UdtEnumV0(s) => s.name.to_utf8_string().ok(),
        ScSpecEntry::UdtErrorEnumV0(s) => s.name.to_utf8_string().ok(),
        ScSpecEntry::EventV0(s) => s.name.to_utf8_string().ok(),
        _ => None,
    }
}
fn validate_entries(entries: &[ScSpecEntry]) -> Result<std::collections::HashSet<String>, String> {
    if entries.len() > 1024 {
        return Err("Contract interface exceeds the SDK analysis limit".into());
    }
    let mut type_names = std::collections::HashSet::new();
    let mut ambiguous_types = std::collections::HashSet::new();
    let mut method_names = std::collections::HashSet::new();
    for entry in entries {
        let name = match entry {
            ScSpecEntry::UdtStructV0(s) => {
                Some(s.name.to_utf8_string().map_err(|e| e.to_string())?)
            }
            ScSpecEntry::UdtUnionV0(s) => Some(s.name.to_utf8_string().map_err(|e| e.to_string())?),
            ScSpecEntry::UdtEnumV0(s) => Some(s.name.to_utf8_string().map_err(|e| e.to_string())?),
            ScSpecEntry::UdtErrorEnumV0(s) => {
                Some(s.name.to_utf8_string().map_err(|e| e.to_string())?)
            }
            ScSpecEntry::EventV0(s) => Some(s.name.to_utf8_string().map_err(|e| e.to_string())?),
            _ => None,
        };
        if let Some(name) = name {
            if matches!(
                name.as_str(),
                "Env"
                    | "ReconstructedContract"
                    | "IntoVal"
                    | "TryFromVal"
                    | "bool"
                    | "i32"
                    | "u32"
                    | "i64"
                    | "u64"
                    | "i128"
                    | "u128"
            ) {
                return Err("Contract type conflicts with another SDK binding".into());
            }
            if !type_names.insert(name.clone()) {
                ambiguous_types.insert(name);
            }
        }
        if let ScSpecEntry::FunctionV0(f) = entry {
            if !method_names.insert(f.name.to_utf8_string().map_err(|e| e.to_string())?) {
                return Err("Contract interface repeats a method name".into());
            }
        }
    }
    for entry in entries {
        match entry {
            ScSpecEntry::FunctionV0(f) => {
                validate_ident(f.name.as_ref())?;
                for input in f.inputs.iter() {
                    validate_ident(input.name.as_ref())?;
                    if input.name.to_utf8_string().map_err(|e| e.to_string())? == "env" {
                        return Err(
                            "Contract input conflicts with the generated environment binding"
                                .into(),
                        );
                    }
                    validate_ty(&input.type_)?;
                }
                for output in f.outputs.iter() {
                    validate_ty(output)?;
                }
            }
            ScSpecEntry::UdtStructV0(s) => {
                validate_ident(s.name.as_ref())?;
                if s.lib.len() > 0 {
                    return Err("External SDK type dependencies are unavailable".into());
                }
                let tuple = s.fields.iter().all(|f| {
                    f.name
                        .to_utf8_string()
                        .ok()
                        .is_some_and(|name| name.parse::<usize>().is_ok())
                });
                for f in s.fields.iter() {
                    if !tuple {
                        validate_ident(f.name.as_ref())?;
                    }
                    validate_ty(&f.type_)?;
                }
            }
            ScSpecEntry::UdtUnionV0(s) => {
                validate_ident(s.name.as_ref())?;
                if s.lib.len() > 0 {
                    return Err("External SDK type dependencies are unavailable".into());
                }
                for c in s.cases.iter() {
                    match c {
                        stellar_xdr::curr::ScSpecUdtUnionCaseV0::VoidV0(c) => {
                            validate_ident(c.name.as_ref())?
                        }
                        stellar_xdr::curr::ScSpecUdtUnionCaseV0::TupleV0(c) => {
                            validate_ident(c.name.as_ref())?;
                            for t in c.type_.iter() {
                                validate_ty(t)?;
                            }
                        }
                    }
                }
            }
            ScSpecEntry::UdtEnumV0(s) => {
                validate_ident(s.name.as_ref())?;
                if s.lib.len() > 0 {
                    return Err("External SDK type dependencies are unavailable".into());
                }
                for c in s.cases.iter() {
                    validate_ident(c.name.as_ref())?;
                }
            }
            ScSpecEntry::UdtErrorEnumV0(s) => {
                validate_ident(s.name.as_ref())?;
                if s.lib.len() > 0 {
                    return Err("External SDK type dependencies are unavailable".into());
                }
                for c in s.cases.iter() {
                    validate_ident(c.name.as_ref())?;
                }
            }
            ScSpecEntry::EventV0(s) => {
                validate_ident(s.name.as_ref())?;
                if s.lib.len() > 0 {
                    return Err("External SDK type dependencies are unavailable".into());
                }
                for p in s.params.iter() {
                    validate_ident(p.name.as_ref())?;
                    validate_ty(&p.type_)?;
                }
            }
        }
    }
    Ok(ambiguous_types)
}

fn require_unambiguous_type(
    ty: &Ty,
    recovery: &Recovery,
    seen: &mut std::collections::HashSet<String>,
) -> Result<(), String> {
    match ty {
        Ty::Udt(t) => {
            let name = t.name.to_utf8_string().map_err(|e| e.to_string())?;
            if recovery.ambiguous_types.contains(&name) {
                return Err(format!("Referenced interface type {name} is ambiguous"));
            }
            if !seen.insert(name.clone()) {
                return Ok(());
            }
            let entry = recovery
                .entries
                .iter()
                .find(|e| declared_type_name(e).as_ref() == Some(&name))
                .ok_or_else(|| format!("Referenced interface type {name} is missing"))?;
            match entry {
                ScSpecEntry::UdtStructV0(s) => {
                    for f in s.fields.iter() {
                        require_unambiguous_type(&f.type_, recovery, seen)?;
                    }
                }
                ScSpecEntry::UdtUnionV0(s) => {
                    for c in s.cases.iter() {
                        if let stellar_xdr::curr::ScSpecUdtUnionCaseV0::TupleV0(c) = c {
                            for t in c.type_.iter() {
                                require_unambiguous_type(t, recovery, seen)?;
                            }
                        }
                    }
                }
                ScSpecEntry::EventV0(s) => {
                    for p in s.params.iter() {
                        require_unambiguous_type(&p.type_, recovery, seen)?;
                    }
                }
                _ => {}
            }
        }
        Ty::Vec(t) => require_unambiguous_type(&t.element_type, recovery, seen)?,
        Ty::Map(t) => {
            require_unambiguous_type(&t.key_type, recovery, seen)?;
            require_unambiguous_type(&t.value_type, recovery, seen)?;
        }
        Ty::Option(t) => require_unambiguous_type(&t.value_type, recovery, seen)?,
        Ty::Result(t) => {
            require_unambiguous_type(&t.ok_type, recovery, seen)?;
            require_unambiguous_type(&t.error_type, recovery, seen)?;
        }
        Ty::Tuple(t) => {
            for ty in t.value_types.iter() {
                require_unambiguous_type(ty, recovery, seen)?;
            }
        }
        _ => {}
    }
    Ok(())
}

pub(super) fn recover_report(
    bytes: &[u8],
    raw: &str,
    model: &Model,
) -> Result<super::SdkReport, String> {
    if model.exports.len() > 1024 {
        return Err("Contract exports exceed the SDK analysis limit".into());
    }
    let tree = syn::parse_file(raw).map_err(|e| e.to_string())?;
    let mut functions = HashMap::new();
    let mut free = HashMap::new();
    for item in tree.items {
        match item {
            Item::Impl(impl_) => {
                for item in impl_.items {
                    if let ImplItem::Fn(f) = item {
                        functions.insert(f.sig.ident.to_string(), f);
                    }
                }
            }
            Item::Fn(f) => {
                free.insert(f.sig.ident.to_string(), f);
            }
            _ => {}
        }
    }
    let mut entries = Vec::new();
    for (_, data) in model
        .custom
        .iter()
        .filter(|(name, _)| name == "contractspecv0")
    {
        let mut input = Limited::new(
            std::io::Cursor::new(data),
            Limits {
                depth: 64,
                len: 3 * 1024 * 1024,
            },
        );
        entries.extend(
            ScSpecEntry::read_xdr_iter(&mut input)
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?,
        );
    }
    let ambiguous_types = validate_entries(&entries)?;
    // Count all candidates before quarantining conflicting type definitions.
    // Removing a conflicting definition must never manufacture uniqueness.
    let error_names = errors::names(&entries, &ambiguous_types);
    // Conflicting names from independent libraries do not identify a unique
    // Rust type. Quarantine every conflicting definition, and reject methods
    // that refer to one transitively. Never choose whichever appeared first.
    entries.retain(|entry| {
        declared_type_name(entry).is_none_or(|name| !ambiguous_types.contains(&name))
    });
    let specs = entries
        .iter()
        .filter_map(|entry| {
            if let ScSpecEntry::FunctionV0(f) = entry {
                Some(f)
            } else {
                None
            }
        })
        .collect::<Vec<_>>();
    if specs.is_empty() {
        return Err("No typed Stellar interface is available".into());
    }
    let mut initial = State {
        locals: HashMap::new(),
        globals: HashMap::new(),
        bytes: BTreeMap::new(),
        memory_len: model.memory.map_or(0, |m| m.initial * 65536),
        cells: BTreeMap::new(),
        effects: Vec::new(),
        names: HashMap::new(),
        steps: 0,
        depth: 0,
        decisions: Vec::new(),
        decision_cursor: 0,
        pending: None,
        validated_types: Default::default(),
        decoded_u32: HashMap::new(),
        keys: HashMap::new(),
        present_keys: Default::default(),
        proof_mode: false,
        wide_domain: None,
        decoded_wide: HashMap::new(),
        pending_wide: HashMap::new(),
        known_conditions: HashMap::new(),
    };
    let mut global_index = 0;
    for payload in Parser::new(0).parse_all(bytes) {
        match payload.map_err(|e| e.to_string())? {
            Payload::StartSection { .. } => {
                return Err("SDK reconstruction does not yet recover module start functions".into())
            }
            Payload::GlobalSection(globals) => {
                for g in globals {
                    let g = g.map_err(|e| e.to_string())?;
                    let value = match g
                        .init_expr
                        .get_operators_reader()
                        .read()
                        .map_err(|e| e.to_string())?
                    {
                        Operator::I32Const { value } => {
                            Value::Const(value as u32 as u64, Kind::I32)
                        }
                        Operator::I64Const { value } => Value::Const(value as u64, Kind::I64),
                        _ => return Err("Unsupported global initializer".into()),
                    };
                    initial.globals.insert(format!("g{global_index}"), value);
                    global_index += 1;
                }
            }
            Payload::DataSection(data) => {
                for d in data {
                    let d = d.map_err(|e| e.to_string())?;
                    if let DataKind::Active { offset_expr, .. } = d.kind {
                        let Operator::I32Const { value } = offset_expr
                            .get_operators_reader()
                            .read()
                            .map_err(|e| e.to_string())?
                        else {
                            return Err("Unsupported data address".into());
                        };
                        for (i, b) in d.data.iter().enumerate() {
                            initial
                                .bytes
                                .insert(value as u32 as u64 + i as u64, Some(*b));
                        }
                    }
                }
            }
            _ => {}
        }
    }
    let recovery = Recovery {
        model,
        entries: &entries,
        ambiguous_types: &ambiguous_types,
        error_names,
        functions,
        free,
        wide_proofs: Default::default(),
    };
    let mut source=String::from("// Reconstructed SDK Rust. Validate against the deployed contract before reuse.\n#![no_std]\nuse soroban_sdk::{contract, contractimpl, Env, IntoVal, TryFromVal};\n");
    for entry in &entries {
        let tokens = match entry {
            ScSpecEntry::UdtStructV0(s) => soroban_spec_rust::types::generate_struct(s),
            ScSpecEntry::UdtUnionV0(s) => soroban_spec_rust::types::generate_union(s),
            ScSpecEntry::UdtEnumV0(s) => soroban_spec_rust::types::generate_enum(s),
            ScSpecEntry::UdtErrorEnumV0(s) => {
                let generated = soroban_spec_rust::types::generate_error_enum(s);
                // Contract codes occupy the full u32 domain. Rust's default
                // isize representation rejects codes above i32::MAX on WASM.
                quote::quote!(#[repr(u32)] #generated)
            }
            ScSpecEntry::EventV0(s) => {
                let mut tokens = soroban_spec_rust::types::generate_event(s).to_string();
                let format = match s.data_format {
                    stellar_xdr::curr::ScSpecEventDataFormat::SingleValue => "single-value",
                    stellar_xdr::curr::ScSpecEventDataFormat::Vec => "vec",
                    stellar_xdr::curr::ScSpecEventDataFormat::Map => "map",
                };
                tokens = tokens.replace(
                    "export = false",
                    &format!("export = false, data_format = {format:?}"),
                );
                tokens
                    .parse::<proc_macro2::TokenStream>()
                    .map_err(|e| e.to_string())?
            }
            _ => continue,
        };
        source.push_str(
            &tokens
                .to_string()
                .replace("export = false ,", "")
                .replace(", export = false", "")
                .replace("(export = false)", ""),
        );
    }
    source.push_str("#[contract]\npub struct ReconstructedContract;\n#[contractimpl]\nimpl ReconstructedContract {\n");
    let mut functions = Vec::new();
    for spec in &specs {
        let name = spec.name.to_utf8_string().map_err(|e| e.to_string())?;
        match recover_function(&recovery, spec, &initial) {
            Ok(code) => {
                source.push_str(&code);
                functions.push(super::SdkFunction {
                    name,
                    recovered: true,
                    reason: None,
                });
            }
            Err(reason) => functions.push(super::SdkFunction {
                name,
                recovered: false,
                reason: Some(
                    reason
                        .strip_prefix(&format!("{}: ", spec.name.to_utf8_string_lossy()))
                        .unwrap_or(&reason)
                        .chars()
                        .take(1024)
                        .collect(),
                ),
            }),
        }
    }
    for export in &model.exports {
        if !functions.iter().any(|f| f.name == export.name) {
            functions.push(super::SdkFunction {
                name: export.name.clone(),
                recovered: false,
                reason: Some("No typed interface was retained for this export".into()),
            });
        }
    }
    if functions.iter().all(|f| !f.recovered) {
        return Ok(super::SdkReport {
            code: None,
            complete: false,
            functions,
        });
    }
    source.push_str("}\n");
    let tree =
        syn::parse_file(&source).map_err(|e| format!("SDK source formatting failed: {e}"))?;
    let mut tree = super::sdk_clean::clean(tree);
    super::sdk_clean::prune_unused_types(&mut tree);
    super::sdk_clean::format_sdk_paths(&mut tree);
    Ok(super::SdkReport {
        complete: functions.iter().all(|f| f.recovered),
        functions,
        code: Some(format!(
            "// Reconstructed SDK Rust, not the original source.\n{}",
            docs::annotate(
                super::sdk_clean::format_sdk_layout(&prettyplease::unparse(&tree)),
                &specs
            )
        )),
    })
}
fn recover_function(
    recovery: &Recovery,
    spec: &ScSpecFunctionV0,
    initial: &State,
) -> Result<String, String> {
    let mut seen_types = std::collections::HashSet::new();
    for input in spec.inputs.iter() {
        require_unambiguous_type(&input.type_, recovery, &mut seen_types)?;
    }
    for output in spec.outputs.iter() {
        require_unambiguous_type(output, recovery, &mut seen_types)?;
    }
    let name = spec.name.to_utf8_string().map_err(|e| e.to_string())?;
    syn::parse_str::<syn::Ident>(&name)
        .map_err(|_| "Function name is not a valid Rust identifier")?;
    let export = recovery
        .model
        .exports
        .iter()
        .find(|e| e.name == name)
        .ok_or("Interface function has no export")?;
    let signature = recovery
        .model
        .types
        .get(
            *recovery
                .model
                .functions
                .get(export.index as usize)
                .ok_or("Missing exported function signature")? as usize,
        )
        .ok_or("Missing exported function type")?;
    if signature.params().len() != spec.inputs.len()
        || signature
            .params()
            .iter()
            .any(|ty| *ty != wasmparser::ValType::I64)
        || signature.results() != [wasmparser::ValType::I64]
    {
        return Err("Typed interface disagrees with the executable ABI".into());
    }
    let mut state = initial.clone();
    state.names.insert("env".into(), 1);
    let mut args = Vec::new();
    let mut params = Vec::new();
    for input in spec.inputs.iter() {
        let name = input.name.to_utf8_string().map_err(|e| e.to_string())?;
        syn::parse_str::<syn::Ident>(&name)
            .map_err(|_| "Parameter name is not a valid Rust identifier")?;
        state.names.insert(name.clone(), 1);
        args.push(Value::Sdk {
            code: name.clone(),
            ty: input.type_.clone(),
        });
        params.push(format!(
            "{name}:{}",
            soroban_spec_rust::types::generate_type_ident(&input.type_)
        ));
    }
    let mut ty = spec.outputs.to_option().unwrap_or(Ty::Void);
    if let Ty::Result(result) = &mut ty {
        if *result.error_type == Ty::Error {
            let errors = recovery
                .entries
                .iter()
                .filter_map(|e| {
                    if let ScSpecEntry::UdtErrorEnumV0(e) = e {
                        Some(e)
                    } else {
                        None
                    }
                })
                .collect::<Vec<_>>();
            if errors.len() == 1 {
                result.error_type = Box::new(Ty::Udt(stellar_xdr::curr::ScSpecTypeUdt {
                    name: errors[0].name.clone(),
                }));
            }
        }
    }
    let mut paths = 0;
    let body = explore(
        recovery,
        export.index,
        &args,
        &state,
        &ty,
        Vec::new(),
        0,
        &mut paths,
    )
    .map_err(|e| format!("{name}: {e}"))?;
    validate_argument_guards(recovery, export.index, &args, &state, spec)?;
    let ret = if ty == Ty::Void {
        "".into()
    } else {
        format!("->{}", soroban_spec_rust::types::generate_type_ident(&ty))
    };
    Ok(format!(
        "pub fn {name}(env:Env,{}){ret}{{\n{body}\n}}\n",
        params.join(",")
    ))
}

// Metadata guides naming/types but is not proof of executable validation. A
// typed SDK wrapper would reject other value tags before running the method.
// Require the input WASM to do the same, with no preceding observable effects.
// Complex conversion domains need further analysis and remain unsupported.
fn validate_argument_guards(
    recovery: &Recovery,
    index: u32,
    args: &[Value],
    initial: &State,
    spec: &ScSpecFunctionV0,
) -> Result<(), String> {
    for (i, input) in spec.inputs.iter().enumerate() {
        let allowed: &[u8] = match &input.type_ {
            Ty::Val => continue,
            Ty::U32 => &[4],
            Ty::I32 => &[5],
            Ty::U128 => &[10, 68],
            Ty::I128 => &[11, 69],
            Ty::String => &[73],
            Ty::Address => &[77],
            Ty::Bytes => &[72],
            Ty::Vec(_) => &[75],
            Ty::Map(_) => &[76],
            Ty::Bool => &[0, 1],
            Ty::Void => &[2],
            _ => {
                return Err(
                    "Argument conversion domain is not yet validated for SDK recovery".into(),
                )
            }
        };
        for tag in 0u16..=255 {
            if allowed.contains(&(tag as u8)) {
                continue;
            }
            let mut args = args.to_vec();
            args[i] = if tag <= 2 {
                Value::Const(tag as u64, Kind::I64)
            } else {
                Value::TaggedUnknown(tag as u8)
            };
            let mut state = initial.clone();
            if !matches!(
                recovery.call(&format!("func{index}"), args, &mut state),
                Ok(Flow::Trap)
            ) || !state.effects.is_empty()
            {
                return Err(
                    "Executable argument validation is not proven equivalent to the SDK boundary"
                        .into(),
                );
            }
        }
    }
    Ok(())
}

fn explore(
    recovery: &Recovery,
    index: u32,
    args: &[Value],
    initial: &State,
    ty: &Ty,
    decisions: Vec<bool>,
    skip: usize,
    paths: &mut usize,
) -> Result<String, String> {
    *paths += 1;
    if *paths > 127 || decisions.len() > 24 {
        return Err("SDK branch analysis limit reached".into());
    }
    let mut state = initial.clone();
    state.decisions = decisions.clone();
    let result = recovery.call(&format!("func{index}"), args.to_vec(), &mut state);
    let prefix = state
        .effects
        .get(skip..)
        .ok_or("Inconsistent symbolic path")?
        .join("\n");
    if let Some(condition) = state.pending {
        let mut yes = decisions.clone();
        yes.push(true);
        let mut no = decisions;
        no.push(false);
        let left = explore(
            recovery,
            index,
            args,
            initial,
            ty,
            yes,
            state.effects.len(),
            paths,
        )?;
        let right = explore(
            recovery,
            index,
            args,
            initial,
            ty,
            no,
            state.effects.len(),
            paths,
        )?;
        return Ok(format!(
            "{prefix}\nif {condition} {{ {left} }} else {{ {right} }}"
        ));
    }
    let ending = match result? {
        Flow::Value(value) | Flow::Return(value) => recovery.return_value(&value, ty, &state)?,
        Flow::Trap => "panic!()".into(),
        Flow::Panic(code) => code,
        _ => return Err("Unresolved function control flow".into()),
    };
    Ok(format!("{prefix}\n{ending}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wide_conversion_proofs_are_scoped_to_the_numeric_type() {
        let mut state = empty_state();
        for (position, ty) in [(0, Ty::I128), (64, Ty::U128)] {
            let origin = WideOrigin {
                code: "stored".into(),
                ty: ty.clone(),
                raw: true,
            };
            state
                .pending_wide
                .insert(format!("stored:{ty:?}"), vec![(position, origin)]);
        }
        state.decisions = vec![false];
        state
            .choose(Value::Test {
                code: "invalid".into(),
                refinement: Some(Refinement::WideDecoded("stored".into(), Ty::I128, false)),
            })
            .unwrap();
        assert_eq!(
            state.pending_wide.len(),
            1,
            "Only the checked numeric type may resolve its fields"
        );
        assert!(state.pending_wide.contains_key("stored:U128"));
    }
    #[test]
    fn generated_wasm32_usize_locals_keep_pointer_width() {
        let value = coerce(Value::Const(u64::MAX, Kind::U64), &syn::parse_quote!(usize))
            .expect("Interpret the generated wasm32 dispatcher width");
        assert!(matches!(value, Value::Const(0xffff_ffff, Kind::U32)));
    }
    #[test]
    fn parallel_dispatcher_assignments_read_all_rhs_values_before_writing() {
        let bytes = wat::parse_str(r#"(module (func (export "noop")))"#).unwrap();
        let model = crate::inspect(&bytes, &mut |_, _, _| {}).unwrap();
        let ambiguous = Default::default();
        let recovery = Recovery {
            model: &model,
            entries: &[],
            ambiguous_types: &ambiguous,
            error_names: Default::default(),
            functions: HashMap::new(),
            free: HashMap::new(),
            wide_proofs: Default::default(),
        };
        let mut state = empty_state();
        state
            .locals
            .insert("left".into(), Value::Const(1, Kind::I32));
        state
            .locals
            .insert("right".into(), Value::Const(2, Kind::I32));
        recovery
            .eval(
                &syn::parse_quote!((left, right) = (right, left)),
                &mut state,
            )
            .expect("Preserve parallel assignments in compiler dispatchers");
        assert!(matches!(
            state.locals.get("left"),
            Some(Value::Const(2, Kind::I32))
        ));
        assert!(matches!(
            state.locals.get("right"),
            Some(Value::Const(1, Kind::I32))
        ));
    }
    fn empty_state() -> State {
        State {
            locals: HashMap::new(),
            globals: HashMap::new(),
            bytes: BTreeMap::new(),
            memory_len: 65536,
            cells: BTreeMap::new(),
            effects: Vec::new(),
            names: HashMap::new(),
            steps: 0,
            depth: 0,
            decisions: Vec::new(),
            decision_cursor: 0,
            pending: None,
            validated_types: Default::default(),
            decoded_u32: HashMap::new(),
            keys: HashMap::new(),
            present_keys: Default::default(),
            proof_mode: false,
            wide_domain: None,
            decoded_wide: HashMap::new(),
            pending_wide: HashMap::new(),
            known_conditions: HashMap::new(),
        }
    }
    #[test]
    fn a_partial_overwrite_does_not_resurrect_unknown_bytes_as_zero() {
        let mut state = empty_state();
        state
            .write(
                0,
                8,
                Value::Sdk {
                    code: "input".into(),
                    ty: Ty::Address,
                },
            )
            .unwrap();
        state.write(0, 4, Value::Const(7, Kind::I32)).unwrap();
        assert!(state.read(4, 4).is_err());
    }
    #[test]
    fn wasm_memory_reads_trap_outside_the_declared_memory() {
        assert!(empty_state().read(4 * 1024 * 1024, 1).is_err());
    }
    #[test]
    fn declared_i32_locals_wrap_at_32_bits() {
        let mut state = empty_state();
        let statement: Stmt = syn::parse_quote!(let local: i32 = 0;);
        let Stmt::Local(local) = statement else {
            unreachable!()
        };
        let pattern = local.pat;
        Recovery::bind_pattern(&pattern, Value::Const(0xffff_ffff, Kind::I64), &mut state).unwrap();
        assert!(matches!(
            state.locals.get("local"),
            Some(Value::Const(0xffff_ffff, Kind::I32))
        ));
    }

    #[test]
    fn casting_a_u32_wire_value_to_i32_keeps_the_tag_not_the_payload() {
        let value = coerce(
            Value::Sdk {
                code: "input".into(),
                ty: Ty::U32,
            },
            &syn::parse_quote!(i32),
        )
        .unwrap();
        assert!(matches!(value, Value::Const(4, Kind::I32)));
    }

    #[test]
    fn symbols_can_be_small_or_object_values() {
        assert_eq!(
            Value::Sdk {
                code: "symbol".into(),
                ty: Ty::Symbol
            }
            .tag(),
            None
        );
    }
}
