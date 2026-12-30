fn main() {
    cc::Build::new()
        .file("native/neoscrypt.c")
        .include("native")
        .warnings(false)
        .compile("neoscrypt");

    println!("cargo:rerun-if-changed=native/neoscrypt.c");
    println!("cargo:rerun-if-changed=native/neoscrypt.h");
}
