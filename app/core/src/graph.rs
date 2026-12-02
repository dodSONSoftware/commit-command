//! Graph geometry is derived only from actual commit parents, with bounded page continuity.
use crate::{domain::ObjectId, history, inspection::ReadOptions, Error, ErrorKind, Result};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "application-services", derive(schemars::JsonSchema))]
#[serde(deny_unknown_fields)]
pub struct Cursor {
    pub history: history::Cursor,
    pub lanes: Vec<ObjectId>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "application-services", derive(schemars::JsonSchema))]
pub struct Row {
    pub commit: history::Commit,
    pub lane: usize,
    pub tip: bool,
    pub before: Vec<ObjectId>,
    pub after: Vec<ObjectId>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "application-services", derive(schemars::JsonSchema))]
pub struct Page {
    pub rows: Vec<Row>,
    pub references: Vec<crate::inspection::Reference>,
    pub next: Option<Cursor>,
    pub shallow_boundaries: Vec<ObjectId>,
    pub generation: String,
}
fn layout(
    commits: Vec<history::Commit>,
    lanes: &mut Vec<ObjectId>,
    shallow: &[ObjectId],
) -> Result<Vec<Row>> {
    commits
        .into_iter()
        .map(|commit| {
            let tip = !lanes.contains(&commit.oid);
            let lane = lanes
                .iter()
                .position(|id| id == &commit.oid)
                .unwrap_or_else(|| {
                    lanes.push(commit.oid.clone());
                    lanes.len() - 1
                });
            if lanes.len() > 256 {
                return Err(Error::with_kind(
                    ErrorKind::OutputLimit,
                    "Graph exceeds 256 active lanes",
                ));
            }
            let before = lanes.clone();
            lanes.remove(lane);
            let mut insertion = lane;
            for parent in commit
                .parents
                .iter()
                .filter(|_| !shallow.contains(&commit.oid))
            {
                if !lanes.contains(parent) {
                    lanes.insert(insertion, parent.clone());
                    insertion += 1;
                    if lanes.len() > 256 {
                        return Err(Error::with_kind(
                            ErrorKind::OutputLimit,
                            "Graph exceeds 256 active lanes",
                        ));
                    }
                }
            }
            Ok(Row {
                commit,
                lane,
                tip,
                before,
                after: lanes.clone(),
            })
        })
        .collect()
}
pub fn page(
    repo: &Path,
    scope: history::HistoryScope,
    limit: usize,
    cursor: Option<&Cursor>,
    options: &ReadOptions,
) -> Result<Page> {
    let mut lanes = cursor.map(|c| c.lanes.clone()).unwrap_or_default();
    if lanes.len() > 256 {
        return Err(Error::with_kind(
            ErrorKind::InvalidRequest,
            "Graph lane limit exceeded",
        ));
    }
    for id in &lanes {
        id.validate()?;
    }
    if lanes
        .iter()
        .enumerate()
        .any(|(i, id)| lanes[..i].contains(id))
    {
        return Err(Error::with_kind(
            ErrorKind::InvalidRequest,
            "Duplicate graph lane",
        ));
    }
    let history =
        history::page_with_options(repo, scope, limit, cursor.map(|c| &c.history), options)?;
    if lanes.iter().any(|id| {
        history
            .commits
            .first()
            .is_some_and(|c| id.format != c.oid.format)
    }) {
        return Err(Error::with_kind(
            ErrorKind::InvalidRequest,
            "Graph object format mismatch",
        ));
    }
    let rows = layout(history.commits, &mut lanes, &history.shallow_boundaries)?;
    Ok(Page {
        rows,
        references: history.references,
        next: history.next.map(|history| Cursor { history, lanes }),
        shallow_boundaries: history.shallow_boundaries,
        generation: history.generation,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::ObjectFormat;
    use std::collections::BTreeSet;

    #[test]
    fn generated_dags_preserve_the_exact_pending_parents_at_every_page_boundary() {
        let id = |i: usize| ObjectId {
            hex: format!("{i:040x}"),
            format: ObjectFormat::Sha1,
        };
        let mut seed = 9157u32;
        for _ in 0..32 {
            let mut random = || {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                (seed >> 12) as usize
            };
            let commits: Vec<_> = (0..64)
                .map(|i| {
                    let mut parents = Vec::new();
                    if i < 63 {
                        for _ in 0..random() % 5 {
                            let parent = id(i + 1 + random() % (63 - i));
                            if !parents.contains(&parent) {
                                parents.push(parent);
                            }
                        }
                    }
                    history::Commit {
                        oid: id(i),
                        tree: id(100),
                        parents,
                        author: vec![],
                        committer: vec![],
                        message: vec![],
                        author_time: 0,
                        committer_time: 0,
                        encoding: None,
                    }
                })
                .collect();
            let all = layout(commits.clone(), &mut Vec::new(), &[]).unwrap();
            let mut pending = BTreeSet::new();
            for row in &all {
                assert_eq!(row.tip, !pending.remove(&row.commit.oid.hex));
                assert_eq!(row.before[row.lane], row.commit.oid);
                pending.extend(row.commit.parents.iter().map(|id| id.hex.clone()));
                assert_eq!(row.after.len(), pending.len());
                assert!(row.after.iter().all(|id| pending.contains(&id.hex)));
            }
            assert!(pending.is_empty());
            let mut lanes = Vec::new();
            let mut paged = Vec::new();
            for chunk in commits.chunks(1 + random() % 13) {
                paged.extend(layout(chunk.to_vec(), &mut lanes, &[]).unwrap());
            }
            assert_eq!(
                serde_json::to_value(all).unwrap(),
                serde_json::to_value(paged).unwrap()
            );
        }
    }
}
