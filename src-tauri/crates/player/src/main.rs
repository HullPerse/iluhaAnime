#[cfg(windows)]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use std::{env, path::PathBuf};
    let mut args = env::args_os().skip(1);
    let dll =
        PathBuf::from(args.next().ok_or(
            "Usage: iluha-native-player <libmpv DLL> <local video> [--mute] [--trace-state] [--context-menu]",
        )?);
    let file = PathBuf::from(args.next().ok_or("A local video path is required")?);
    let mut muted = false;
    let mut trace_state = false;
    let mut context_menu = false;
    for argument in args {
        match argument.to_str() {
            Some("--mute") => muted = true,
            Some("--trace-state") => trace_state = true,
            Some("--context-menu") => context_menu = true,
            _ => return Err("Unknown option".into()),
        }
    }
    let started = std::time::Instant::now();
    iluha_native_player::play_local_with_options(
        &dll,
        &file,
        iluha_native_player::LocalPlayback {
            settings: iluha_native_player::PlaybackSettings {
                muted,
                ..Default::default()
            },
            resume: None,
            sidecars: None,
            release: None,
            context_menu,
        },
        |state| {
            if trace_state {
                println!(
                    "state ms={:.3} {state:?}",
                    started.elapsed().as_secs_f64() * 1000.0
                );
            }
        },
    )
}

#[cfg(not(windows))]
fn main() {
    eprintln!("The native player requires Windows");
    std::process::exit(1);
}
