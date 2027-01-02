use media_parser::MediaParser;

#[test]
fn prototype_like_tokens_preserve_titles_and_language_types() {
    let mut parser = MediaParser::new();
    for (file, title) in [
        ("constructor.mkv", "constructor"),
        ("Show S01E01 [constructor].mkv", "Show"),
        ("Show S01E01 [__proto__].mkv", "Show"),
        ("con_structor.mkv", "con structor"),
        ("Show.S01E01.constructor.mkv", "Show"),
        ("Show 1xconstructor.mkv", "Show"),
    ] {
        let parsed = parser.parse_file(None, file);
        assert_eq!(parsed.title, title, "{file}");
        assert!(parsed.lang.is_empty(), "{file}");
    }

    let subtitle = parser.parse_file(None, "Show.S01E01.constructor.ass");
    assert_eq!(subtitle.title, "Show");
    assert!(subtitle.lang.is_empty());
    assert!(subtitle.sidecar.expect("subtitle sidecar").lang.is_empty());
}

#[test]
fn out_of_range_numbers_saturate_without_wrapping() {
    let mut parser = MediaParser::new();
    for (number, expected) in [
        ("4294967294", u32::MAX - 1),
        ("4294967295", u32::MAX),
        ("4294967296", u32::MAX),
        ("9999999999999999999999999999999999999", u32::MAX),
    ] {
        let special = parser.parse_file(None, &format!("Show OVA{number}.mkv"));
        assert_eq!(special.episode.number, Some(expected));
        let release = parser.parse_file(None, &format!("Show - 02v{number}.mkv"));
        assert_eq!(release.episode.number, Some(2));
        assert_eq!(release.episode.version, Some(expected));
    }
}
