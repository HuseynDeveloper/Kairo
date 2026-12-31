use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=../desktop/assets/icon.ico");
    println!("cargo:rerun-if-changed=../desktop/assets/kairo.rc");
    println!("cargo:rerun-if-changed=../release/Kairo-Windows-x64.zip");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR missing"));
        let res_obj = out_dir.join("kairo_setup_res.o");
        let status = Command::new("windres")
            .args([
                "-I",
                "../desktop/assets",
                "-i",
                "../desktop/assets/kairo.rc",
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
