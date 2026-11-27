//! Small owned-buffer ABI. Only our worker calls these exports. Input contracts
//! are parsed as data; no contract module is instantiated or executed.
use std::slice;

#[no_mangle]
pub extern "C" fn decompile_alloc(len: u32) -> *mut u8 {
    if len == 0 || len > 3 * 1024 * 1024 { return std::ptr::null_mut(); }
    Box::into_raw(vec![0u8; len as usize].into_boxed_slice()) as *mut u8
}

#[no_mangle]
pub unsafe extern "C" fn decompile_run(ptr: *mut u8, len: u32) -> u64 {
    let input = Box::from_raw(slice::from_raw_parts_mut(ptr, len as usize));
    let result = match stellar_wasm_lifter::lift_views_with_progress(&input,crate::progress::report) {
        Ok(views) => {
            let sdk=match views.sdk{Ok(report)=>report.json(),Err(error)=>serde_json::json!({"code":null,"complete":false,"functions":[],"error":error})};
            serde_json::json!({"ok": true,"code":views.code,"sdk":sdk})
        },
        Err(error) => serde_json::json!({"ok": false, "error": error}),
    };
    let output = result.to_string().into_bytes().into_boxed_slice();
    let size = output.len() as u64;
    let address = Box::into_raw(output) as *mut u8 as u64;
    (size << 32) | address
}

#[no_mangle]
pub unsafe extern "C" fn decompile_free(ptr: *mut u8, len: u32) {
    drop(Box::from_raw(slice::from_raw_parts_mut(ptr, len as usize)));
}
