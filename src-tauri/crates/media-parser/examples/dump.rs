use std::env;
use std::fs;
use std::path::Path;

use media_parser::MediaParser;
use serde_json::{json, Value};

fn main() {
    let args: Vec<String> = env::args().collect();
    let fixtures_path = args.get(1).cloned().unwrap_or_else(|| {
        concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../../src/tests/lib/media/fixtures.json"
        )
        .to_string()
    });
    let output_path = args
        .get(2)
        .cloned()
        .unwrap_or_else(|| "comparison/rust-results.json".to_string());
    let mode = args.get(3).map(String::as_str).unwrap_or("sequential");

    let text = fs::read_to_string(&fixtures_path).expect("read fixtures");
    let fixtures: Vec<Value> = serde_json::from_str(&text).expect("parse fixtures");
    let mut parser = MediaParser::new();
    let mut output = Vec::with_capacity(fixtures.len());
    for row in &fixtures {
        if mode == "fresh" {
            parser.clear_all_caches();
        }
        let id = row.get("id").and_then(Value::as_str).unwrap_or("");
        let dir = row.get("dir").and_then(Value::as_str).unwrap_or("");
        let file = row.get("file").and_then(Value::as_str).unwrap_or("");
        let dir = if dir.is_empty() { None } else { Some(dir) };
        let parsed = parser.parse_file_shared(dir, file);
        let value = serde_json::to_value(parsed.as_ref()).expect("serialize result");
        output.push(json!({"id": id, "result": value}));
    }
    if let Some(parent) = Path::new(&output_path).parent() {
        fs::create_dir_all(parent).ok();
    }
    fs::write(
        &output_path,
        serde_json::to_string_pretty(&output).expect("format results") + "\n",
    )
    .expect("write results");
    println!(
        "wrote {} results ({}) to {}",
        output.len(),
        mode,
        output_path
    );
}
