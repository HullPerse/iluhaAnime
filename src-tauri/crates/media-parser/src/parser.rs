use std::cell::RefCell;
use std::sync::Arc;

use crate::resolve::MediaParser;
use crate::types::MediaFileParse;

thread_local! {
    static DEFAULT_PARSER: RefCell<MediaParser> = RefCell::new(MediaParser::new());
}

pub fn parse_media_file(dir: Option<&str>, file: &str) -> MediaFileParse {
    DEFAULT_PARSER.with(|cell| cell.borrow_mut().parse_file(dir, file))
}

pub fn parse_media_path(full_path: &str) -> MediaFileParse {
    DEFAULT_PARSER.with(|cell| cell.borrow_mut().parse_path(full_path))
}

pub fn parse_media_file_shared(dir: Option<&str>, file: &str) -> Arc<MediaFileParse> {
    DEFAULT_PARSER.with(|cell| cell.borrow_mut().parse_file_shared(dir, file))
}

pub fn parse_media_path_shared(full_path: &str) -> Arc<MediaFileParse> {
    DEFAULT_PARSER.with(|cell| cell.borrow_mut().parse_path_shared(full_path))
}

pub fn clear_media_parse_cache() {
    DEFAULT_PARSER.with(|cell| cell.borrow_mut().clear_parse_cache());
}
