use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=assets/icon.ico");
    println!("cargo:rerun-if-changed=assets/kairo.rc");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR missing"));
        let res_obj = out_dir.join("kairo_res.o");
        let status = Command::new("windres")
            .args([
                "-I",
                "assets",
                "-i",
                "assets/kairo.rc",
                "-o",
                res_obj.to_str().unwrap(),
                "-O",
                "coff",
            ])
            .status();
        if let Ok(st) = status {
            if st.success() {
                println!("cargo:rustc-link-arg={}", res_obj.display());
            }
        }
    }
}
