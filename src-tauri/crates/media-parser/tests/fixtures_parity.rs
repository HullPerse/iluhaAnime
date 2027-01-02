#![cfg(feature = "serde")]

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use media_parser::MediaParser;
use serde_json::Value;

fn crate_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn load_json(path: &PathBuf) -> Value {
    let text =
        fs::read_to_string(path).unwrap_or_else(|error| panic!("read {}: {error}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|error| panic!("parse {}: {error}", path.display()))
}

#[test]
fn fixture_results_are_independent_of_cache_state() {
    let fixtures = load_json(&crate_dir().join("../../../src/tests/lib/media/fixtures.json"));
    let rows = fixtures.as_array().expect("fixtures array");
    assert_eq!(rows.len(), 131, "fixture count");

    let inputs: Vec<_> = rows
        .iter()
        .map(|row| {
            let id = row["id"].as_str().expect("fixture id");
            let dir = row["dir"].as_str().expect("fixture dir");
            let file = row["file"].as_str().expect("fixture file");
            (id, (!dir.is_empty()).then_some(dir), file)
        })
        .collect();
    let mut warm = MediaParser::new();
    let sequential: Vec<_> = inputs
        .iter()
        .map(|&(_, dir, file)| warm.parse_file_shared(dir, file))
        .collect();

    for ((id, dir, file), parsed) in inputs.into_iter().zip(sequential) {
        let cache_hit = warm.parse_file_shared(dir, file);
        assert!(Arc::ptr_eq(&parsed, &cache_hit), "{id}: repeated input");
        let fresh = MediaParser::new().parse_file_shared(dir, file);
        assert_eq!(cache_hit.as_ref(), fresh.as_ref(), "{id}: fresh parser");
    }
}

#[test]
fn all_fixture_results_match_expected_contract() {
    let fixtures = load_json(&crate_dir().join("../../../src/tests/lib/media/fixtures.json"));
    let expected = load_json(&crate_dir().join("../../../src/tests/lib/media/expected.json"));
    let fixture_rows = fixtures.as_array().expect("fixtures array");
    let expected_rows = expected.as_array().expect("expected array");
    let mut parser = MediaParser::new();
    let mut checked = 0usize;
    for fixture in fixture_rows {
        let id = fixture["id"].as_str().expect("fixture id");
        let Some(contract) = expected_rows
            .iter()
            .find(|row| row["id"].as_str() == Some(id))
        else {
            continue;
        };
        let dir = fixture["dir"].as_str().expect("dir");
        let file = fixture["file"].as_str().expect("file");
        let parsed = parser.parse_file(if dir.is_empty() { None } else { Some(dir) }, file);
        let value = serde_json::to_value(&parsed).expect("serialize");
        assert_eq!(
            contract["t"].as_str(),
            value["title"].as_str(),
            "{id} title"
        );
        if let Some(search_title) = contract.get("st").and_then(Value::as_str) {
            assert_eq!(
                Some(search_title),
                value["searchTitle"].as_str(),
                "{id} searchTitle"
            );
        }
        if let Some(season) = contract.get("s").and_then(Value::as_u64) {
            assert_eq!(Some(season), value["season"].as_u64(), "{id} season");
        }
        if let Some(episode) = contract.get("e").and_then(Value::as_u64) {
            assert_eq!(
                Some(episode),
                value["episode"]["number"].as_u64(),
                "{id} episode"
            );
        }
        if let Some(episode_alt) = contract.get("ea").and_then(Value::as_u64) {
            assert_eq!(
                Some(episode_alt),
                value["episode"]["numberAlt"].as_u64(),
                "{id} episode alt"
            );
        }
        if let Some(episode_title) = contract.get("et").and_then(Value::as_str) {
            assert_eq!(
                Some(episode_title),
                value["episode"]["title"].as_str(),
                "{id} episode title"
            );
        }
        if let Some(year) = contract.get("y").and_then(Value::as_u64) {
            assert_eq!(Some(year), value["year"].as_u64(), "{id} year");
        }
        if let Some(kind) = contract.get("k").and_then(Value::as_str) {
            assert_eq!(Some(kind), value["kind"].as_str(), "{id} kind");
        }
        if let Some(codec) = contract.get("codec").and_then(Value::as_str) {
            assert_eq!(Some(codec), value["codec"].as_str(), "{id} codec");
        }
        if let Some(source) = contract.get("src").and_then(Value::as_str) {
            assert_eq!(Some(source), value["source"].as_str(), "{id} source");
        }
        if let Some(resolution) = contract.get("res").and_then(Value::as_str) {
            assert_eq!(
                Some(resolution),
                value["resolution"].as_str(),
                "{id} resolution"
            );
        }
        if let Some(service) = contract.get("service").and_then(Value::as_str) {
            assert_eq!(Some(service), value["service"].as_str(), "{id} service");
        }
        if let Some(audio) = contract.get("audio").and_then(Value::as_str) {
            assert_eq!(Some(audio), value["audio"].as_str(), "{id} audio");
        }
        if let Some(depth) = contract.get("depth").and_then(Value::as_str) {
            assert_eq!(Some(depth), value["depth"].as_str(), "{id} depth");
        }
        if let Some(arc) = contract.get("arc").and_then(Value::as_str) {
            assert_eq!(Some(arc), value["arc"].as_str(), "{id} arc");
        }
        if let Some(variant) = contract.get("variant").and_then(Value::as_str) {
            assert_eq!(Some(variant), value["variant"].as_str(), "{id} variant");
        }
        if let Some(special) = contract.get("special").and_then(Value::as_str) {
            assert_eq!(Some(special), value["special"].as_str(), "{id} special");
        }
        if let Some(sequel) = contract.get("sequel").and_then(Value::as_u64) {
            assert_eq!(Some(sequel), value["sequel"].as_u64(), "{id} sequel");
        }
        if let Some(part) = contract.get("p").and_then(Value::as_u64) {
            assert_eq!(Some(part), value["part"].as_u64(), "{id} part");
        }
        if let Some(total) = contract.get("eOf").and_then(Value::as_u64) {
            assert_eq!(
                Some(total),
                value["episode"]["ofTotal"].as_u64(),
                "{id} ofTotal"
            );
        }
        if let Some(crc) = contract.get("crc").and_then(Value::as_str) {
            assert_eq!(Some(crc), value["crc"].as_str(), "{id} crc");
        }
        if let Some(sub_variant) = contract.get("subVariant").and_then(Value::as_str) {
            assert_eq!(
                Some(sub_variant),
                value["subVariant"].as_str(),
                "{id} subVariant"
            );
        }
        if let Some(type_) = contract.get("type").and_then(Value::as_str) {
            assert_eq!(Some(type_), value["type"].as_str(), "{id} type");
        }
        if let Some(langs) = contract.get("lang").and_then(Value::as_array) {
            assert_eq!(
                langs,
                value["lang"].as_array().expect("lang array"),
                "{id} lang"
            );
        }
        if let Some(groups) = contract.get("g").and_then(Value::as_array) {
            assert_eq!(
                groups,
                value["groups"].as_array().expect("groups array"),
                "{id} groups"
            );
        }
        if let Some(subs) = contract.get("subs").and_then(Value::as_array) {
            assert_eq!(
                subs,
                value["subs"].as_array().expect("subs array"),
                "{id} subs"
            );
        }
        if let Some(audio_lang) = contract.get("audioLang").and_then(Value::as_array) {
            assert_eq!(
                audio_lang,
                value["audioLang"].as_array().expect("audioLang array"),
                "{id} audioLang"
            );
        }
        if let Some(tags) = contract.get("tag").and_then(Value::as_array) {
            assert_eq!(
                tags,
                value["tags"].as_array().expect("tags array"),
                "{id} tags"
            );
        }
        if let Some(sidecar) = contract.get("sidecar").and_then(Value::as_object) {
            let actual_sidecar = value["sidecar"]
                .as_object()
                .unwrap_or_else(|| panic!("{id} sidecar object"));
            for (key, expected_value) in sidecar {
                assert_eq!(
                    Some(expected_value),
                    actual_sidecar.get(key),
                    "{id} sidecar.{key}"
                );
            }
        }
        checked += 1;
    }
    assert_eq!(checked, 131);
}
