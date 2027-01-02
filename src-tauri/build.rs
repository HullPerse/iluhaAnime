use std::path::{Path, PathBuf};
use std::{env, fs};

fn copy_directory(source: &Path, destination: &Path) {
    fs::create_dir_all(destination).unwrap_or_else(|error| {
        panic!(
            "create staged lib directory {}: {error}",
            destination.display()
        )
    });
    let entries = fs::read_dir(source)
        .unwrap_or_else(|error| panic!("read bundled lib directory {}: {error}", source.display()));
    for entry in entries {
        let entry = entry.unwrap_or_else(|error| {
            panic!(
                "read entry in bundled lib directory {}: {error}",
                source.display()
            )
        });
        let source_path = entry.path();
        let destination_path = destination.join(entry.file_name());
        let file_type = entry
            .file_type()
            .unwrap_or_else(|error| panic!("read type of {}: {error}", source_path.display()));
        if file_type.is_dir() {
            copy_directory(&source_path, &destination_path);
        } else if file_type.is_file() {
            fs::copy(&source_path, &destination_path).unwrap_or_else(|error| {
                panic!(
                    "copy {} to {}: {error}",
                    source_path.display(),
                    destination_path.display()
                )
            });
        }
    }
}

fn main() {
    tauri_build::build();

    // Test harnesses do not inherit the Tauri app manifest. Loading comctl32
    // lazily lets them start without the Common-Controls v6 manifest; the
    // packaged app still has the Tauri manifest, and a dialog only resolves
    // comctl32 when it is actually opened.
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        println!("cargo:rustc-link-arg=/DELAYLOAD:comctl32.dll");
        println!("cargo:rustc-link-arg=delayimp.lib");
    }

    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let source_dir = manifest_dir.join("lib/native-player");
    let target_dir =
        env::var_os("CARGO_TARGET_DIR").map_or_else(|| manifest_dir.join("target"), PathBuf::from);
    let profile = env::var("PROFILE").unwrap_or_else(|_| "release".to_owned());

    if source_dir.exists() {
        copy_directory(
            &source_dir,
            &target_dir.join(profile).join("lib/native-player"),
        );
    }

    println!("cargo:rerun-if-changed=lib/native-player");
}
