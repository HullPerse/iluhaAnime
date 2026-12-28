export interface SpellWordsEntry {
  fingerprint: string;
  words: string[];
}

export interface SpellWordsEnvelope {
  f: 1;
  entries: SpellWordsEntry[];
}
