# Repository history graph

History opens with all local branches, locally stored remote-tracking branches, tags that resolve to commits, and HEAD. Choose a single reference to follow its ancestors. Remote-tracking labels reflect the last local fetch. Search highlights matches in the loaded pages and keeps the intervening commits visible.

## Reading the drawing

Each dot represents one commit. Read downward from a child to its parents. A merge has multiple outgoing lines. Paths meet again at shared ancestry. Labels sit at the exact commit a reference points to, so three branches on a linear history can occupy one lane. The outlined dot marks HEAD. A dashed arrow marks a shallow boundary where Git stops the local traversal.

Select a row to inspect its changes. The arrow keys select adjacent rows, and Home and End select the first and last loaded commits. The parent and child buttons follow relationships within loaded history. Load older commits to extend the graph.

![Three-parent merge rendered with the History graph component](graphics/history-merge.svg)

## Data and layout

The Rust history adapter resolves reference tips to object IDs, deduplicates them, walks them in Git topological order, and reads ordered parent IDs from commit headers with batched cat-file requests. The graph cursor binds the offset and pending parent IDs to a repository generation and scope. Changed references invalidate older cursors.

Each pending parent occupies one slot. On visiting a commit, the core removes its slot and inserts previously unseen parents in Git order. Parents already pending join their existing tracks. The row carries both slot maps so the renderer can draw every transition explicitly, including paths moving sideways during compaction. A shallow boundary keeps its recorded parents in the inspector and ends the routes there.

The React view draws SVG tiles behind individual commit nodes. It carries path identities and the next color index across page boundaries. Each connector points to its ordered parent. Row height and scroll position are shared with the metadata columns. Only the viewport and overscan rows are mounted. Loaded metadata and drawing records remain in memory until the view reloads or closes. The existing core limit is 256 simultaneous lanes.

## Performance measurements

On an Apple M4 Max, the following elapsed times in milliseconds cover JavaScript route layout on synthetic rows, processed in blocks of 256. The fixture advances one lane per row and carries the others through. Inputs were prepared outside the timed section, and old pages were discarded for this microbenchmark.

| Active lanes | 10,000 rows | 100,000 rows | 1,000,000 rows |
| ---: | ---: | ---: | ---: |
| 1 | 3 | 16 | 122 |
| 8 | 9 | 72 | 714 |
| 32 | 28 | 271 | 2,698 |

The adapter currently starts a bounded topological walk with an offset for each page. Deep paging, end-to-end refresh latency, peak resident memory, native scrolling frame times, VoiceOver, and display scaling still need measurement on large repositories.
