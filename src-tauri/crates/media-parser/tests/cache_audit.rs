use std::sync::{Arc, Barrier, Mutex};
use std::thread;

use media_parser::lru::PairLru;
use media_parser::{CacheStats, DirContext, MediaFileParse, MediaParser, MediaSidecar};

fn assert_send_sync<T: Send + Sync>() {}

#[test]
fn public_types_are_send_and_sync() {
    assert_send_sync::<MediaParser>();
    assert_send_sync::<MediaFileParse>();
    assert_send_sync::<DirContext>();
    assert_send_sync::<MediaSidecar>();
    assert_send_sync::<CacheStats>();
    assert_send_sync::<Arc<MediaFileParse>>();
    assert_send_sync::<PairLru<Arc<MediaFileParse>>>();
}

#[test]
fn directory_context_is_order_and_mode_independent() {
    let dir = r"D:\Fixture Library\Anime\Leading Cache Bug";
    let files = [
        "1. Русский эпизод.mkv",
        "Plain ASCII Show S01E02.mkv",
        "Plain ASCII Show S01E02.ass",
    ];
    let expected: Vec<MediaFileParse> = files
        .iter()
        .map(|file| MediaParser::new().parse_file(Some(dir), file))
        .collect();

    assert_eq!(expected[0].title, "Leading Cache Bug");
    assert_eq!(expected[0].lang, vec!["rus".to_string()]);
    assert_eq!(expected[1].title, "Plain ASCII Show");
    assert!(expected[1].lang.is_empty());
    assert_eq!(expected[2].title, "Plain ASCII Show");
    assert!(expected[2].lang.is_empty());
    let sidecar = expected[2].sidecar.as_ref().expect("sidecar result");
    assert!(sidecar.lang.is_empty());

    let orders = [
        [0usize, 1, 2],
        [2, 1, 0],
        [1, 2, 0],
        [1, 0, 2],
        [2, 0, 1],
        [0, 2, 1],
    ];
    for order in orders {
        let mut parser = MediaParser::new();
        let mut warm: [Option<Arc<MediaFileParse>>; 3] = Default::default();
        for &index in &order {
            let parsed = parser.parse_file_shared(Some(dir), files[index]);
            assert_eq!(
                parsed.as_ref(),
                &expected[index],
                "order {order:?} index {index}"
            );
            warm[index] = Some(parsed);
        }
        for &index in &order {
            let hit = parser.parse_file_shared(Some(dir), files[index]);
            assert_eq!(hit.as_ref(), &expected[index]);
            assert!(Arc::ptr_eq(
                warm[index].as_ref().expect("warm result"),
                &hit
            ));
        }
    }
}

#[test]
fn newline_in_names_does_not_collide_parse_cache_keys() {
    let mut file_parser = MediaParser::new();
    let first = file_parser.parse_file_shared(Some("D:\\Anime\\A\nB"), "C.mkv");
    let second = file_parser.parse_file_shared(Some("D:\\Anime\\A"), "B\nC.mkv");
    assert_eq!(first.title, "A\nB");
    assert_eq!(second.title, "B\nC");
    assert_ne!(first.title, second.title);
    let first_hit = file_parser.parse_file_shared(Some("D:\\Anime\\A\nB"), "C.mkv");
    let second_hit = file_parser.parse_file_shared(Some("D:\\Anime\\A"), "B\nC.mkv");
    assert!(Arc::ptr_eq(&first, &first_hit));
    assert!(Arc::ptr_eq(&second, &second_hit));

    let mut path_parser = MediaParser::new();
    let path_first = path_parser.parse_path_shared("D:/Anime/A\nB/C.mkv");
    let path_second = path_parser.parse_path_shared("D:/Anime/A/B\nC.mkv");
    assert_eq!(path_first.title, "A\nB");
    assert_eq!(path_second.title, "B\nC");
    let path_first_hit = path_parser.parse_path_shared("D:/Anime/A\nB/C.mkv");
    let path_second_hit = path_parser.parse_path_shared("D:/Anime/A/B\nC.mkv");
    assert!(Arc::ptr_eq(&path_first, &path_first_hit));
    assert!(Arc::ptr_eq(&path_second, &path_second_hit));

    let fresh_first = MediaParser::new().parse_path("D:/Anime/A\nB/C.mkv");
    let fresh_second = MediaParser::new().parse_path("D:/Anime/A/B\nC.mkv");
    assert_eq!(path_first.as_ref(), &fresh_first);
    assert_eq!(path_second.as_ref(), &fresh_second);
}

#[test]
fn small_capacity_eviction_clear_and_stats_semantics() {
    let paths = [
        r"D:\Anime\ShowOne\ShowOne S01E01.mkv",
        r"D:\Anime\ShowOne\ShowOne S01E02.mkv",
        r"D:\Anime\ShowTwo\ShowTwo S01E01.mkv",
        r"D:\Anime\ShowThree\ShowThree S01E01.mkv",
    ];
    let expected: Vec<MediaFileParse> = paths
        .iter()
        .map(|path| MediaParser::new().parse_path(path))
        .collect();

    let mut parser = MediaParser::with_capacities(2, 2, 2, 2);
    let initial: Vec<Arc<MediaFileParse>> = paths
        .iter()
        .map(|path| parser.parse_path_shared(path))
        .collect();
    for (index, parsed) in initial.iter().enumerate() {
        assert_eq!(parsed.as_ref(), &expected[index]);
    }

    let stats = parser.stats();
    assert_eq!(stats.parse_entries, 2);
    assert_eq!(stats.parse_misses, 4);
    assert_eq!(stats.parse_evictions, 2);
    assert_eq!(stats.parse_hits, 0);
    assert!(stats.resolve_entries <= 2);
    assert!(stats.resolve_evictions >= 1);
    assert_eq!(stats.dir_entries, 2);
    assert_eq!(stats.dir_evictions, 1);
    assert!(stats.classify_entries <= 2);
    assert!(stats.classify_entries > 0);

    let last_hit = parser.parse_path_shared(paths[3]);
    assert!(Arc::ptr_eq(&initial[3], &last_hit));
    assert_eq!(parser.stats().parse_hits, 1);
    assert_eq!(parser.stats().parse_evictions, stats.parse_evictions);

    let before = parser.stats();
    parser.clear_parse_cache();
    let after = parser.stats();
    assert_eq!(after.parse_entries, 0);
    assert_eq!(after.resolve_entries, 0);
    assert_eq!(after.dir_entries, before.dir_entries);
    assert_eq!(after.classify_entries, before.classify_entries);

    let reloaded = parser.parse_path_shared(paths[3]);
    assert_eq!(reloaded.as_ref(), &expected[3]);
    assert!(!Arc::ptr_eq(&initial[3], &reloaded));
    assert_eq!(parser.stats().parse_entries, 1);
    assert_eq!(parser.stats().parse_misses, before.parse_misses + 1);

    let before = parser.stats();
    parser.clear_video_caches();
    let after = parser.stats();
    assert_eq!(after.classify_entries, 0);
    assert_eq!(after.parse_entries, before.parse_entries);
    assert_eq!(after.resolve_entries, before.resolve_entries);
    assert_eq!(after.dir_entries, before.dir_entries);

    let before = parser.stats();
    parser.reset_stats();
    let after = parser.stats();
    assert_eq!(after.parse_entries, before.parse_entries);
    assert_eq!(after.resolve_entries, before.resolve_entries);
    assert_eq!(after.dir_entries, before.dir_entries);
    assert_eq!(after.parse_hits, 0);
    assert_eq!(after.parse_misses, 0);
    assert_eq!(after.parse_evictions, 0);
    assert_eq!(after.resolve_hits, 0);
    assert_eq!(after.resolve_misses, 0);
    assert_eq!(after.resolve_evictions, 0);
    assert_eq!(after.dir_hits, 0);
    assert_eq!(after.dir_misses, 0);
    assert_eq!(after.dir_evictions, 0);
    assert_eq!(after.classify_hits, 0);
    assert_eq!(after.classify_misses, 0);
    assert_eq!(after.classify_evictions, 0);

    parser.clear_all_caches();
    let cleared = parser.stats();
    assert_eq!(cleared.parse_entries, 0);
    assert_eq!(cleared.resolve_entries, 0);
    assert_eq!(cleared.dir_entries, 0);
    assert_eq!(cleared.classify_entries, 0);
    assert_eq!(parser.parse_path(paths[0]), expected[0]);
}

#[test]
fn many_unique_paths_stay_bounded_and_evict() {
    let parse_capacity = 32usize;
    let resolve_capacity = 16usize;
    let dir_capacity = 8usize;
    let classify_capacity = 16usize;
    let paths: Vec<String> = (0..12usize)
        .flat_map(|dir| {
            (0..100usize).map(move |episode| {
                format!(
                    r"D:\Anime\Bound\Show {dir}\Show {dir} S01E{:03} [1080p].mkv",
                    episode + 1
                )
            })
        })
        .collect();
    assert_eq!(paths.len(), 1200);

    let mut parser = MediaParser::with_capacities(
        parse_capacity,
        resolve_capacity,
        dir_capacity,
        classify_capacity,
    );
    for path in &paths {
        let parsed = parser.parse_path_shared(path);
        assert!(!parsed.title.is_empty());
    }
    let stats = parser.stats();
    assert_eq!(stats.parse_entries, parse_capacity);
    assert_eq!(stats.parse_misses, paths.len() as u64);
    assert_eq!(stats.parse_evictions, (paths.len() - parse_capacity) as u64);
    assert_eq!(stats.resolve_entries, resolve_capacity);
    assert!(stats.resolve_evictions > 0);
    assert_eq!(stats.dir_entries, dir_capacity);
    assert_eq!(stats.dir_evictions, (12 - dir_capacity) as u64);
    assert!(stats.classify_entries <= classify_capacity);
    assert_eq!(stats.parse_hits, 0);

    let expected_first = MediaParser::new().parse_path(&paths[0]);
    let after_evict = parser.parse_path_shared(&paths[0]);
    assert_eq!(after_evict.as_ref(), &expected_first);

    parser.clear_all_caches();
    parser.reset_stats();
    assert_eq!(parser.stats().parse_entries, 0);
    assert_eq!(parser.stats().resolve_entries, 0);
    assert_eq!(parser.stats().dir_entries, 0);
    assert_eq!(parser.stats().classify_entries, 0);
    for path in &paths {
        let parsed = parser.parse_path_shared(path);
        assert!(!parsed.title.is_empty());
    }
    let stats = parser.stats();
    assert!(stats.parse_entries <= parse_capacity);
    assert!(stats.resolve_entries <= resolve_capacity);
    assert!(stats.dir_entries <= dir_capacity);
    assert!(stats.classify_entries <= classify_capacity);
    assert!(stats.parse_evictions > 0);
    assert!(stats.resolve_evictions > 0);
    assert!(stats.dir_evictions > 0);
}

#[test]
fn concurrent_shared_and_thread_local_access_is_consistent() {
    let paths: Vec<String> = (0..120usize)
        .map(|index| {
            let dir = index % 6;
            format!(
                r"D:\Anime\Concurrent\Show {dir}\Show {dir} S01E{:03}.mkv",
                (index % 20) + 1
            )
        })
        .collect();
    let expected: Vec<MediaFileParse> = paths
        .iter()
        .map(|path| MediaParser::new().parse_path(path))
        .collect();

    let shared = Arc::new(Mutex::new(MediaParser::new()));
    let barrier = Arc::new(Barrier::new(4));
    let mut handles = Vec::new();
    for _ in 0..4 {
        let paths = paths.clone();
        let expected = expected.clone();
        let shared = Arc::clone(&shared);
        let barrier = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            barrier.wait();
            for _ in 0..4 {
                for (index, path) in paths.iter().enumerate() {
                    let parsed = {
                        let mut guard = shared.lock().expect("shared parser lock");
                        guard.parse_path(path)
                    };
                    assert_eq!(parsed, expected[index]);
                }
            }
        }));
    }
    for handle in handles {
        handle.join().expect("shared parser thread");
    }

    let expected = Arc::new(expected);
    let mut handles = Vec::new();
    for _ in 0..4 {
        let paths = paths.clone();
        let expected = Arc::clone(&expected);
        handles.push(thread::spawn(move || {
            let mut parser = MediaParser::new();
            for _ in 0..3 {
                for (index, path) in paths.iter().enumerate() {
                    assert_eq!(parser.parse_path(path), expected[index]);
                }
            }
        }));
    }
    for handle in handles {
        handle.join().expect("per-thread parser");
    }

    let mut handles = Vec::new();
    for _ in 0..4 {
        let paths = paths.clone();
        let expected = Arc::clone(&expected);
        handles.push(thread::spawn(move || {
            for _ in 0..2 {
                for (index, path) in paths.iter().enumerate() {
                    let parsed = media_parser::parse_media_path(path);
                    assert_eq!(parsed, expected[index]);
                }
            }
        }));
    }
    for handle in handles {
        handle.join().expect("thread-local parser");
    }
}
