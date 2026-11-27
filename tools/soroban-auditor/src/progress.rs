#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn report_progress(stage: u32, completed: u32, total: u32);
}

pub fn report(stage: u32, completed: u32, total: u32) {
    #[cfg(target_arch = "wasm32")]
    unsafe { report_progress(stage, completed, total) }
    #[cfg(not(target_arch = "wasm32"))]
    let _ = (stage, completed, total);
}
