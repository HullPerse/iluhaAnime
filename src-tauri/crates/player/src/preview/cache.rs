use super::frame::PreviewFrame;
use super::media::FrameKey;
use std::collections::HashMap;
use std::sync::Arc;

#[derive(Default, Debug, Clone, Copy)]
pub struct CacheStats {
    pub entries: usize,
    pub bytes: usize,
    pub evictions: u64,
}

struct Entry {
    frame: Arc<PreviewFrame>,
    bytes: usize,
    last_used: u64,
}

pub struct FrameCache {
    entries: HashMap<FrameKey, Entry>,
    max_entries: usize,
    max_bytes: usize,
    used_bytes: usize,
    clock: u64,
    evictions: u64,
}

impl FrameCache {
    pub fn new(max_entries: usize, max_bytes: usize) -> Self {
        Self {
            entries: HashMap::new(),
            max_entries,
            max_bytes,
            used_bytes: 0,
            clock: 0,
            evictions: 0,
        }
    }

    pub fn get(&mut self, key: &FrameKey) -> Option<Arc<PreviewFrame>> {
        self.clock = self.clock.wrapping_add(1);
        let entry = self.entries.get_mut(key)?;
        entry.last_used = self.clock;
        Some(Arc::clone(&entry.frame))
    }

    pub fn contains(&self, key: &FrameKey) -> bool {
        self.entries.contains_key(key)
    }

    pub fn put(&mut self, key: FrameKey, frame: Arc<PreviewFrame>) {
        let bytes = frame.byte_size();
        if self.max_entries == 0 || self.max_bytes == 0 || bytes == 0 || bytes > self.max_bytes {
            return;
        }
        if let Some(old) = self.entries.remove(&key) {
            self.used_bytes = self.used_bytes.saturating_sub(old.bytes);
        }
        self.clock = self.clock.wrapping_add(1);
        self.entries.insert(
            key,
            Entry {
                frame,
                bytes,
                last_used: self.clock,
            },
        );
        self.used_bytes = self.used_bytes.saturating_add(bytes);
        self.evict();
    }

    fn evict(&mut self) {
        while self.entries.len() > self.max_entries || self.used_bytes > self.max_bytes {
            let Some(oldest) = self
                .entries
                .iter()
                .min_by_key(|(_, entry)| entry.last_used)
                .map(|(key, _)| key.clone())
            else {
                break;
            };
            if let Some(removed) = self.entries.remove(&oldest) {
                self.used_bytes = self.used_bytes.saturating_sub(removed.bytes);
                self.evictions += 1;
            }
        }
    }

    pub fn clear(&mut self) {
        self.entries.clear();
        self.used_bytes = 0;
    }

    pub fn stats(&self) -> CacheStats {
        CacheStats {
            entries: self.entries.len(),
            bytes: self.used_bytes,
            evictions: self.evictions,
        }
    }
}
