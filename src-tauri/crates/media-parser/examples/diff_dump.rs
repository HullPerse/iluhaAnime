use std::env;
use std::fs;
use std::sync::Arc;

use media_parser::{MediaFileParse, MediaParser};
use serde_json::{json, Value};

fn parse_case(parser: &mut MediaParser, row: &Value) -> Arc<MediaFileParse> {
    let is_path = row.get("mode").and_then(Value::as_str) == Some("path")
        || (row.get("path").is_some() && row.get("file").is_none());
    if is_path {
        let full_path = row.get("path").and_then(Value::as_str).unwrap_or("");
        parser.parse_path_shared(full_path)
    } else {
        let dir = row
            .get("dir")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty());
        let file = row.get("file").and_then(Value::as_str).unwrap_or("");
        parser.parse_file_shared(dir, file)
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let corpus_path = args.get(1).expect("corpus path");
    let output_path = args.get(2).expect("output path");
    let run_mode = args.get(3).map(String::as_str).unwrap_or("sequential");

    let text = fs::read_to_string(corpus_path).expect("read corpus");
    let parsed_corpus: Value = serde_json::from_str(&text).expect("parse corpus");
    let cases: Vec<Value> = match parsed_corpus {
        Value::Array(rows) => rows,
        Value::Object(mut object) => object
            .remove("cases")
            .and_then(|value| match value {
                Value::Array(rows) => Some(rows),
                _ => None,
            })
            .expect("corpus.cases"),
        _ => panic!("corpus must be an array or object with cases"),
    };
    let mut parser = MediaParser::new();
    let mut output = Vec::with_capacity(cases.len());

    match run_mode {
        "fresh" => {
            for row in &cases {
                parser.clear_all_caches();
                let id = row.get("id").and_then(Value::as_str).unwrap_or("");
                let parsed = parse_case(&mut parser, row);
                let value = serde_json::to_value(parsed.as_ref()).expect("serialize result");
                output.push(json!({ "id": id, "result": value }));
            }
        }
        "cache-hit" => {
            let warm: Vec<Arc<MediaFileParse>> = cases
                .iter()
                .map(|row| parse_case(&mut parser, row))
                .collect();
            for (index, row) in cases.iter().enumerate() {
                let id = row.get("id").and_then(Value::as_str).unwrap_or("");
                let hit = parse_case(&mut parser, row);
                assert!(
                    Arc::ptr_eq(&warm[index], &hit),
                    "cache-hit identity mismatch at {id}"
                );
                let value = serde_json::to_value(hit.as_ref()).expect("serialize result");
                output.push(json!({ "id": id, "result": value }));
            }
        }
        "sequential" => {
            for row in &cases {
                let id = row.get("id").and_then(Value::as_str).unwrap_or("");
                let parsed = parse_case(&mut parser, row);
                let value = serde_json::to_value(parsed.as_ref()).expect("serialize result");
                output.push(json!({ "id": id, "result": value }));
            }
        }
        other => panic!("unknown mode: {other}"),
    }

    fs::write(
        output_path,
        serde_json::to_string(&output).expect("serialize output") + "\n",
    )
    .expect("write output");
    println!(
        "rust {run_mode}: wrote {} results to {output_path}",
        output.len()
    );
}
