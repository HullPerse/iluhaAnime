use std::collections::HashMap;

use crate::text::{hash_str_pair, hash_str_pair_normalized_slash, normalized_slash_eq};

struct PairNode<V> {
    first: Box<str>,
    second: Box<str>,
    hash: u64,
    value: V,
    prev: Option<usize>,
    next: Option<usize>,
}

pub struct PairLru<V> {
    buckets: HashMap<u64, Vec<usize>>,
    nodes: Vec<Option<PairNode<V>>>,
    free: Vec<usize>,
    head: Option<usize>,
    tail: Option<usize>,
    capacity: usize,
    len: usize,
    hits: u64,
    misses: u64,
    evictions: u64,
}

impl<V> PairLru<V> {
    pub fn new(capacity: usize) -> Self {
        let capacity = capacity.max(1);
        Self {
            buckets: HashMap::new(),
            nodes: Vec::new(),
            free: Vec::new(),
            head: None,
            tail: None,
            capacity,
            len: 0,
            hits: 0,
            misses: 0,
            evictions: 0,
        }
    }

    pub fn capacity(&self) -> usize {
        self.capacity
    }

    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub fn hits(&self) -> u64 {
        self.hits
    }

    pub fn misses(&self) -> u64 {
        self.misses
    }

    pub fn evictions(&self) -> u64 {
        self.evictions
    }

    pub fn clear(&mut self) {
        self.buckets.clear();
        self.nodes.clear();
        self.free.clear();
        self.head = None;
        self.tail = None;
        self.len = 0;
    }

    pub fn reset_stats(&mut self) {
        self.hits = 0;
        self.misses = 0;
        self.evictions = 0;
    }

    fn detach(&mut self, index: usize) {
        let (prev, next) = match self.nodes.get(index).and_then(Option::as_ref) {
            Some(node) => (node.prev, node.next),
            None => return,
        };
        if let Some(prev) = prev {
            if let Some(node) = self.nodes[prev].as_mut() {
                node.next = next;
            }
        } else {
            self.head = next;
        }
        if let Some(next) = next {
            if let Some(node) = self.nodes[next].as_mut() {
                node.prev = prev;
            }
        } else {
            self.tail = prev;
        }
        if let Some(node) = self.nodes[index].as_mut() {
            node.prev = None;
            node.next = None;
        }
    }

    fn append(&mut self, index: usize) {
        let tail = self.tail;
        if let Some(node) = self.nodes[index].as_mut() {
            node.prev = tail;
            node.next = None;
        }
        if let Some(tail) = tail {
            if let Some(node) = self.nodes[tail].as_mut() {
                node.next = Some(index);
            }
        } else {
            self.head = Some(index);
        }
        self.tail = Some(index);
    }

    fn touch(&mut self, index: usize) {
        self.detach(index);
        self.append(index);
    }

    fn find_existing(&self, hash: u64, first: &str, second: &str) -> Option<usize> {
        self.buckets.get(&hash).and_then(|bucket| {
            bucket.iter().copied().find(|&index| {
                self.nodes
                    .get(index)
                    .and_then(Option::as_ref)
                    .is_some_and(|node| {
                        node.hash == hash && &*node.first == first && &*node.second == second
                    })
            })
        })
    }

    pub fn get_cloned(&mut self, first: &str, second: &str) -> Option<V>
    where
        V: Clone,
    {
        let hash = hash_str_pair(first, second);
        match self.find_existing(hash, first, second) {
            Some(index) => {
                self.touch(index);
                self.hits += 1;
                self.nodes
                    .get(index)
                    .and_then(Option::as_ref)
                    .map(|node| node.value.clone())
            }
            None => {
                self.misses += 1;
                None
            }
        }
    }

    pub fn get_key_cloned(&mut self, key: &str) -> Option<V>
    where
        V: Clone,
    {
        self.get_cloned(key, "")
    }

    pub fn get_cloned_normalized_slash(&mut self, first_raw: &str, second: &str) -> Option<V>
    where
        V: Clone,
    {
        let hash = hash_str_pair_normalized_slash(first_raw, second);
        let found = self.buckets.get(&hash).and_then(|bucket| {
            bucket.iter().copied().find(|&index| {
                self.nodes
                    .get(index)
                    .and_then(Option::as_ref)
                    .is_some_and(|node| {
                        node.hash == hash
                            && normalized_slash_eq(&node.first, first_raw)
                            && &*node.second == second
                    })
            })
        });
        match found {
            Some(index) => {
                self.touch(index);
                self.hits += 1;
                self.nodes
                    .get(index)
                    .and_then(Option::as_ref)
                    .map(|node| node.value.clone())
            }
            None => {
                self.misses += 1;
                None
            }
        }
    }

    fn insert_new(&mut self, hash: u64, first: Box<str>, second: Box<str>, value: V) {
        if self.len >= self.capacity {
            if let Some(oldest) = self.head {
                self.remove_index(oldest);
                self.evictions += 1;
            }
        }
        let index = if let Some(free_index) = self.free.pop() {
            if free_index < self.nodes.len() {
                let _ = self.nodes[free_index].take();
                free_index
            } else {
                self.nodes.push(None);
                self.nodes.len() - 1
            }
        } else {
            self.nodes.push(None);
            self.nodes.len() - 1
        };
        self.nodes[index] = Some(PairNode {
            first,
            second,
            hash,
            value,
            prev: None,
            next: None,
        });
        self.buckets.entry(hash).or_default().push(index);
        self.append(index);
        self.len += 1;
    }

    pub fn set(&mut self, first: &str, second: &str, value: V) {
        let hash = hash_str_pair(first, second);
        if let Some(index) = self.find_existing(hash, first, second) {
            if let Some(node) = self.nodes[index].as_mut() {
                node.value = value;
            }
            self.touch(index);
            return;
        }
        self.insert_new(hash, first.into(), second.into(), value);
    }

    pub fn set_owned(&mut self, first: Box<str>, second: Box<str>, value: V) {
        let hash = hash_str_pair(&first, &second);
        if let Some(index) = self.find_existing(hash, &first, &second) {
            if let Some(node) = self.nodes[index].as_mut() {
                node.value = value;
            }
            self.touch(index);
            return;
        }
        self.insert_new(hash, first, second, value);
    }

    pub fn set_key(&mut self, key: &str, value: V) {
        self.set(key, "", value);
    }

    fn remove_index(&mut self, index: usize) {
        self.detach(index);
        let node = self.nodes.get_mut(index).and_then(Option::take);
        if let Some(node) = node {
            let hash = node.hash;
            if let Some(bucket) = self.buckets.get_mut(&hash) {
                if let Some(position) = bucket.iter().position(|&item| item == index) {
                    bucket.swap_remove(position);
                }
                if bucket.is_empty() {
                    self.buckets.remove(&hash);
                }
            }
            self.free.push(index);
            self.len -= 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::PairLru;

    #[test]
    fn evicts_least_recently_used_and_tracks_stats() {
        let mut cache: PairLru<u32> = PairLru::new(2);
        assert_eq!(cache.capacity(), 2);
        cache.set("dir", "a", 1);
        cache.set("dir", "b", 2);
        assert_eq!(cache.get_cloned("dir", "a"), Some(1));
        cache.set("dir", "c", 3);
        assert_eq!(cache.get_cloned("dir", "b"), None);
        assert_eq!(cache.get_cloned("dir", "a"), Some(1));
        assert_eq!(cache.get_cloned("dir", "c"), Some(3));
        assert_eq!(cache.len(), 2);
        assert_eq!(cache.hits(), 3);
        assert_eq!(cache.misses(), 1);
        assert_eq!(cache.evictions(), 1);

        cache.set("dir", "a", 10);
        assert_eq!(cache.len(), 2);
        assert_eq!(cache.evictions(), 1);
        assert_eq!(cache.get_cloned("dir", "a"), Some(10));
    }

    #[test]
    fn set_owned_updates_existing_without_growing() {
        let mut cache: PairLru<u32> = PairLru::new(4);
        cache.set_owned("D:/Dir".into(), "File.mkv".into(), 7);
        assert_eq!(cache.get_cloned("D:/Dir", "File.mkv"), Some(7));
        cache.set_owned("D:/Dir".into(), "File.mkv".into(), 8);
        assert_eq!(cache.len(), 1);
        assert_eq!(cache.evictions(), 0);
        assert_eq!(cache.get_cloned("D:/Dir", "File.mkv"), Some(8));
    }

    #[test]
    fn clear_resets_entries_but_keeps_capacity_and_stats() {
        let mut cache: PairLru<u32> = PairLru::new(3);
        cache.set_key("a", 1);
        cache.set_key("b", 2);
        assert_eq!(cache.get_key_cloned("a"), Some(1));
        assert_eq!(cache.get_key_cloned("missing"), None);
        cache.clear();
        assert!(cache.is_empty());
        assert_eq!(cache.len(), 0);
        assert_eq!(cache.capacity(), 3);
        assert_eq!(cache.hits(), 1);
        assert_eq!(cache.misses(), 1);
        assert!(cache.buckets.is_empty());
        assert!(cache.nodes.is_empty());
        assert!(cache.free.is_empty());
        assert!(cache.head.is_none());
        assert!(cache.tail.is_none());
        cache.set_key("c", 3);
        assert_eq!(cache.get_key_cloned("c"), Some(3));
        cache.reset_stats();
        assert_eq!(cache.hits(), 0);
        assert_eq!(cache.misses(), 0);
        assert_eq!(cache.evictions(), 0);
        assert_eq!(cache.len(), 1);
    }

    #[test]
    fn bounds_nodes_and_buckets_under_many_unique_keys() {
        let capacity = 128usize;
        let mut cache: PairLru<usize> = PairLru::new(capacity);
        for index in 0..10_000usize {
            cache.set("dir", &format!("file-{index}"), index);
        }
        assert_eq!(cache.len(), capacity);
        assert_eq!(cache.evictions(), 10_000 - capacity as u64);
        assert!(cache.nodes.len() <= capacity);
        assert!(cache.free.len() <= capacity);
        assert!(cache.buckets.len() <= capacity);
        assert_eq!(cache.get_cloned("dir", "file-0"), None);
        assert_eq!(cache.get_cloned("dir", "file-9999"), Some(9999));

        let nodes_capacity = cache.nodes.capacity();
        for _ in 0..5 {
            cache.clear();
            for index in 0..capacity {
                cache.set("dir", &format!("cycle-{index}"), index);
            }
            assert!(cache.nodes.len() <= capacity);
            assert!(cache.nodes.capacity() <= nodes_capacity);
            assert!(cache.buckets.len() <= capacity);
        }
    }

    #[test]
    fn hash_collision_bucket_checks_exact_keys_and_removes_right_entry() {
        let hash = 0xDEAD_BEEF_u64;
        let mut cache: PairLru<u32> = PairLru::new(2);
        cache.insert_new(hash, "alpha".into(), "one".into(), 1);
        cache.insert_new(hash, "beta".into(), "two".into(), 2);
        assert_eq!(cache.find_existing(hash, "alpha", "one"), Some(0));
        assert_eq!(cache.find_existing(hash, "beta", "two"), Some(1));
        assert_eq!(cache.find_existing(hash, "alpha", "two"), None);
        assert_eq!(cache.find_existing(hash, "beta", "one"), None);
        assert_eq!(cache.buckets.get(&hash).map(Vec::len), Some(2));

        cache.insert_new(hash, "gamma".into(), "three".into(), 3);
        assert_eq!(cache.evictions(), 1);
        assert_eq!(cache.find_existing(hash, "alpha", "one"), None);
        assert!(cache.find_existing(hash, "beta", "two").is_some());
        assert!(cache.find_existing(hash, "gamma", "three").is_some());
        let bucket = cache.buckets.get(&hash).expect("collision bucket");
        assert_eq!(bucket.len(), 2);
        let mut seen = HashSet::new();
        for index in bucket {
            assert!(*index < cache.nodes.len());
            assert!(cache.nodes[*index].is_some());
            assert!(seen.insert(*index));
        }
    }

    #[test]
    fn normalized_slash_lookup_requires_canonical_first_key() {
        let mut cache: PairLru<u32> = PairLru::new(4);
        cache.set("D:/Anime/Show", "E01.mkv", 42);
        assert_eq!(
            cache.get_cloned_normalized_slash(r"D:\Anime\Show", "E01.mkv"),
            Some(42)
        );
        assert_eq!(
            cache.get_cloned_normalized_slash("d:/Anime/Show", "E01.mkv"),
            None
        );
        assert_eq!(
            cache.get_cloned_normalized_slash(r"D:\Anime\Show", "E02.mkv"),
            None
        );
        assert_eq!(
            cache.get_cloned_normalized_slash("D:/Anime//Show", "E01.mkv"),
            None
        );
        cache.set(r"D:\Anime\Other", "E02.mkv", 43);
        assert_eq!(
            cache.get_cloned_normalized_slash("D:/Anime/Other", "E02.mkv"),
            None
        );
    }
}
