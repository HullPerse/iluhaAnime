use std::collections::{BTreeMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::anilist::client::graphql_request;
use crate::app_db::cards::{get_pack, insert_pack, CardPackRow, LOCAL_USER_ID};
use crate::app_db::db::{
    lock_app_data_write_timeout, now_seconds, open_database, APP_DATA_WRITE_TIMEOUT,
};
use crate::cards::{config::CARD_PACK_SIZE, types::CardPackContentsState};

use super::{
    pool, seed,
    types::{DailyHistoryItem, DailyHistoryMode},
};

pub(super) const CARD_COUNT: usize = 5;
const MODE: &str = DailyHistoryMode::Chronology.as_str();
type Slots = [Option<i64>; CARD_COUNT];

#[derive(Clone, Debug, Deserialize, Serialize)]
struct Card {
    id: i64,
    title: String,
    year: i32,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ResultView {
    correct: usize,
    correct_order: [i64; CARD_COUNT],
    reward_pack_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChronologyView {
    cards: [CardView; CARD_COUNT],
    slots: Slots,
    result: Option<ResultView>,
}

#[derive(Serialize)]
struct CardView {
    id: i64,
    title: String,
    year: Option<i32>,
}

const fn shuffle_key(mut value: u64) -> u64 {
    value = (value ^ (value >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    value = (value ^ (value >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    value ^ (value >> 31)
}

fn roster(day: &str) -> Result<[Card; CARD_COUNT], String> {
    let (version, entries) = pool::chronology_candidates()?;
    let seed = seed::day_seed_for(day, MODE, version);
    let mut candidates: Vec<_> = entries
        .iter()
        .filter_map(|entry| entry.year.map(|year| (entry, year)))
        .collect();
    candidates
        .sort_unstable_by_key(|(entry, _)| shuffle_key(seed ^ entry.media_id.cast_unsigned()));
    let mut years = HashSet::with_capacity(CARD_COUNT);
    let mut cards: [Card; CARD_COUNT] = candidates
        .into_iter()
        .filter(|&(_, year)| years.insert(year))
        .take(CARD_COUNT)
        .map(|(entry, year)| Card {
            id: entry.media_id,
            title: entry.title.clone(),
            year,
        })
        .collect::<Vec<_>>()
        .try_into()
        .map_err(|_| "chronology pool needs five distinct release years")?;
    if cards.is_sorted_by_key(|card| card.year) {
        cards.swap(0, 1);
    }
    Ok(cards)
}

pub(super) fn ensure_table(db: &Connection) -> Result<(), String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS daily_chronology (
            day TEXT PRIMARY KEY,
            roster TEXT NOT NULL,
            slots TEXT NOT NULL,
            result TEXT,
            correct INTEGER,
            played_at INTEGER
        )",
    )
    .map_err(|error| error.to_string())
}

#[allow(clippy::too_many_lines)]
fn play(
    db: &Connection,
    day: &str,
    submitted: Option<Slots>,
    submit: bool,
) -> Result<ChronologyView, String> {
    seed::validate_day(day)?;
    ensure_table(db)?;
    let tx = db.unchecked_transaction().map_err(|e| e.to_string())?;
    let stored = tx
        .query_row(
            "SELECT roster, slots, result FROM daily_chronology WHERE day = ?1",
            [day],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let (cards, mut slots, mut result): ([Card; CARD_COUNT], Slots, Option<ResultView>) =
        if let Some((cards, slots, result)) = stored {
            (
                decode(&cards)?,
                decode(&slots)?,
                result.as_deref().map(decode).transpose()?,
            )
        } else {
            let cards = roster(day)?;
            let slots = [None; CARD_COUNT];
            tx.execute(
                "INSERT INTO daily_chronology (day, roster, slots) VALUES (?1, ?2, ?3)",
                params![day, encode(&cards)?, encode(&slots)?],
            )
            .map_err(|e| e.to_string())?;
            (cards, slots, None)
        };
    if result.is_none() {
        if let Some(submitted) = submitted {
            let mut ids = HashSet::with_capacity(CARD_COUNT);
            if !submitted
                .iter()
                .flatten()
                .all(|id| ids.insert(*id) && cards.iter().any(|card| card.id == *id))
            {
                return Err("invalid chronology cards".into());
            }
            slots = submitted;
        }
        if submit {
            if slots.iter().any(Option::is_none) {
                return Err("chronology timeline is incomplete".into());
            }
            let mut order = cards.each_ref();
            order.sort_unstable_by_key(|card| card.year);
            let correct_order = order.map(|card| card.id);
            let correct = slots
                .iter()
                .zip(correct_order)
                .filter(|(slot, id)| **slot == Some(*id))
                .count();
            let played_at = now_seconds();
            let reward_pack_id = if correct == CARD_COUNT {
                let id = format!("daily-{day}-{MODE}");
                if get_pack(&tx, LOCAL_USER_ID, &id)?.is_none() {
                    insert_pack(
                        &tx,
                        LOCAL_USER_ID,
                        &CardPackRow {
                            id: id.clone(),
                            source: "daily".into(),
                            pack_kind: "default".into(),
                            media_id: None,
                            media_kind: None,
                            seed: seed::day_seed_for(day, MODE, 1) as i64,
                            size: CARD_PACK_SIZE as i64,
                            created_at: played_at,
                            opened_at: None,
                            contents_state: CardPackContentsState::Pending,
                            claimed_at: None,
                            chosen_slot: None,
                        },
                    )?;
                }
                Some(id)
            } else {
                None
            };
            let finished = ResultView {
                correct,
                correct_order,
                reward_pack_id,
            };
            tx.execute(
                "UPDATE daily_chronology
                 SET slots = ?2, result = ?3, correct = ?4, played_at = ?5 WHERE day = ?1",
                params![
                    day,
                    encode(&slots)?,
                    encode(&finished)?,
                    correct as u32,
                    played_at
                ],
            )
            .map_err(|e| e.to_string())?;
            result = Some(finished);
        } else if submitted.is_some() {
            tx.execute(
                "UPDATE daily_chronology SET slots = ?2 WHERE day = ?1",
                params![day, encode(&slots)?],
            )
            .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;

    Ok(ChronologyView {
        cards: cards.map(|card| CardView {
            id: card.id,
            title: card.title,
            year: result.as_ref().map(|_| card.year),
        }),
        slots,
        result,
    })
}

fn encode(value: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(value).map_err(|error| error.to_string())
}

fn decode<T: serde::de::DeserializeOwned>(value: &str) -> Result<T, String> {
    serde_json::from_str(value).map_err(|error| error.to_string())
}

pub(super) fn history(
    db: &Connection,
    limit: u32,
    exclude_day: Option<&str>,
) -> Result<Vec<DailyHistoryItem>, String> {
    ensure_table(db)?;
    let mut statement = db
        .prepare(
            "SELECT day, correct, played_at FROM daily_chronology
             WHERE played_at IS NOT NULL AND (?1 IS NULL OR day != ?1)
             ORDER BY day DESC LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map(params![exclude_day, limit], |row| {
            let correct: u32 = row.get(1)?;
            Ok(DailyHistoryItem {
                day: row.get(0)?,
                mode: DailyHistoryMode::Chronology,
                won: correct == CARD_COUNT as u32,
                attempts: correct,
                max_attempts: CARD_COUNT as u32,
                media_id: None,
                title: String::new(),
                played_at: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn daily_chronology_play(
    app: AppHandle,
    day: String,
    slots: Option<Slots>,
    submit: bool,
) -> Result<ChronologyView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _write = lock_app_data_write_timeout(APP_DATA_WRITE_TIMEOUT)?;
        let db = open_database(&app)?;
        play(&db, &day, slots, submit)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn daily_chronology_covers(
    ids: Vec<i64>,
    proxy_url: Option<String>,
) -> Result<BTreeMap<i64, String>, String> {
    if ids.is_empty()
        || ids.len() > CARD_COUNT
        || ids.iter().any(|id| !(1..=i64::from(i32::MAX)).contains(id))
    {
        return Err("invalid chronology cover ids".into());
    }
    let response = graphql_request(
        serde_json::json!({
            "query": "query ($ids: [Int]) {
                Page(perPage: 5) { media(id_in: $ids, type: ANIME, isAdult: false) {
                    id coverImage { large }
                } }
            }",
            "variables": { "ids": ids },
        }),
        None,
        proxy_url.as_deref(),
    )
    .await?;
    let media = response["data"]["Page"]["media"]
        .as_array()
        .ok_or("chronology covers are unavailable")?;
    Ok(media
        .iter()
        .filter_map(|entry| {
            let id = entry["id"].as_i64().filter(|id| ids.contains(id))?;
            let cover = entry["coverImage"]["large"].as_str()?;
            let url = reqwest::Url::parse(cover).ok()?;
            (url.scheme() == "https"
                && url.host_str() == Some("s4.anilist.co")
                && url.port().is_none()
                && url.username().is_empty()
                && url.password().is_none())
            .then(|| (id, url.into()))
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{app_db::schema::initialize_schema, daily::store};

    const DAY: &str = "2026-12-11";

    #[test]
    fn daily_roster_is_scrambled_with_distinct_years_and_rotates() {
        let first = roster(DAY).unwrap();
        let again = roster(DAY).unwrap();
        let next = roster("2026-12-12").unwrap();
        assert_eq!(
            first.each_ref().map(|card| card.id),
            again.map(|card| card.id)
        );
        assert_ne!(
            first.each_ref().map(|card| card.id),
            next.map(|card| card.id)
        );
        for day in 1..=31 {
            let cards = roster(&format!("2026-12-{day:02}")).unwrap();
            assert_eq!(
                cards
                    .iter()
                    .map(|card| card.year)
                    .collect::<HashSet<_>>()
                    .len(),
                CARD_COUNT
            );
            assert!(!cards.is_sorted_by_key(|card| card.year));
        }
    }

    #[test]
    fn drafts_stay_private_and_a_win_persists_with_exactly_one_pack() {
        let db = Connection::open_in_memory().unwrap();
        initialize_schema(&db).unwrap();
        let ids = roster(DAY).unwrap().map(|card| card.id);
        assert!(play(&db, DAY, Some([Some(ids[0]); CARD_COUNT]), false).is_err());
        assert!(play(&db, DAY, Some([None; CARD_COUNT]), true).is_err());
        assert!(play(&db, DAY, Some([Some(-1), None, None, None, None]), false).is_err());

        let draft = [Some(ids[0]), None, None, None, None];
        play(&db, DAY, Some(draft), false).unwrap();
        let reopened = play(&db, DAY, None, false).unwrap();
        assert_eq!(reopened.slots, draft);
        assert!(reopened.cards.iter().all(|card| card.year.is_none()));
        assert!(reopened.result.is_none());
        assert!(store::history(&db, 20, None).unwrap().is_empty());
        assert_eq!(store::streak(&db, DAY), 0);

        let mut cards = roster(DAY).unwrap();
        cards.sort_by_key(|card| card.year);
        let solution = cards.map(|card| card.id);
        let win = play(&db, DAY, Some(solution.map(Some)), true).unwrap();
        assert!(win.cards.iter().all(|card| card.year.is_some()));
        let result = win.result.unwrap();
        assert_eq!(result.correct_order, solution);
        assert_eq!(result.correct, CARD_COUNT);
        let pack = result.reward_pack_id.unwrap();
        assert_eq!(
            get_pack(&db, LOCAL_USER_ID, &pack).unwrap().unwrap().size,
            CARD_PACK_SIZE as i64
        );
        let repeat = play(&db, DAY, Some(ids.map(Some)), true).unwrap();
        assert_eq!(repeat.slots, solution.map(Some));
        assert_eq!(
            repeat.result.unwrap().reward_pack_id.as_deref(),
            Some(pack.as_str())
        );
        let history = store::history(&db, 20, None).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].mode, DailyHistoryMode::Chronology);
        assert!(history[0].won);
        assert!(
            store::history(&db, 20, Some((DAY, DailyHistoryMode::Chronology)))
                .unwrap()
                .is_empty()
        );
        assert_eq!(store::streak(&db, DAY), 1);

        store::reset(&db).unwrap();
        assert!(get_pack(&db, LOCAL_USER_ID, &pack).unwrap().is_none());
        assert_eq!(
            play(&db, DAY, None, false).unwrap().slots,
            [None; CARD_COUNT]
        );
    }

    #[test]
    fn incorrect_order_is_final_and_earns_no_pack() {
        let db = Connection::open_in_memory().unwrap();
        initialize_schema(&db).unwrap();
        let mut cards = roster(DAY).unwrap();
        cards.sort_by_key(|card| card.year);
        let solution = cards.map(|card| card.id);
        let mut slots = solution.map(Some);
        slots.swap(1, 2);

        let result = play(&db, DAY, Some(slots), true).unwrap().result.unwrap();
        assert_eq!(result.correct_order, solution);
        assert_eq!(result.correct, 3);
        assert!(result.reward_pack_id.is_none());
        let repeat = play(&db, DAY, Some(solution.map(Some)), true).unwrap();
        assert_eq!(repeat.slots, slots);
        assert_eq!(repeat.result.unwrap().correct, 3);
        assert_eq!(store::streak(&db, DAY), 1);
    }
}
