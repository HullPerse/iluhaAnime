use std::{env, fs, path::PathBuf};

fn main() {
    let tokens = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap())
        .join("../../../src/styles/tokens.css");
    println!("cargo:rerun-if-changed={}", tokens.display());
    let css = fs::read_to_string(tokens).expect("read the frontend's player theme tokens");
    let token = |variable: &str| {
        css.lines().find_map(|line| {
            let (property, value) = line.trim().split_once(':')?;
            (property == variable).then_some(value.trim().trim_end_matches(';'))
        })
    };
    let mut defaults = String::new();
    for (name, variable) in [
        ("SURFACE", "--color-primary"),
        ("NAVY", "--color-secondary"),
        ("HIGHLIGHT", "--color-highlight"),
        ("SHADOW", "--color-muted"),
        ("WHITE", "--color-field"),
        ("BLACK", "--color-text"),
        ("RAISED", "--color-surface"),
        ("BEVEL_LIGHT", "--color-win-highlight"),
        ("BEVEL_DARK", "--color-win-shadow"),
    ] {
        let value = token(variable)
            .and_then(|value| value.strip_prefix('#'))
            .and_then(|hex| (hex.len() == 6).then_some(hex))
            .and_then(|hex| u32::from_str_radix(hex, 16).ok())
            .unwrap_or_else(|| {
                panic!("The default frontend token {variable} must be a six-digit color")
            });
        defaults.push_str(&format!("pub(crate) const {name}: u32 = 0x{value:06x};\n"));
    }
    let font_size = token("--ui-font-size")
        .and_then(|value| value.strip_suffix("px"))
        .and_then(|value| value.parse::<u32>().ok())
        .expect("read the default frontend font size");
    defaults.push_str(&format!(
        "pub(crate) const FONT_SIZE: f32 = {font_size}.0;\n"
    ));
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("player_theme.rs");
    fs::write(out, defaults).expect("write shared player colors");
}
