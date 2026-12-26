# Open-source comparison and product roadmap

Audit date: 2026-12-26

This is a product/architecture comparison, not a claim that the projects are equivalent. Features below are taken from the public project documentation available on the audit date. Before copying any implementation, re-check the exact file, dependency, and license at the time of reuse.

## Tempo today

Tempo is already more than a game analyser. Its current codebase includes:

- Local Chess.com game import and Stockfish analysis in a browser worker.
- Stored FEN, played move, engine best move/PV, evaluation before/after, and error categories.
- Personal exercises generated from mistakes and missed tactical opportunities.
- A conservative "spot the opponent's threat" drill.
- Tactical diagnostics and training recommendations with minimum-evidence guards.
- Training attempts stored locally, basic spaced review intervals, and descriptive before/after training-transfer signals.
- Opening summaries, concept pages, player-style indicators, and a descriptive pawn-structure snapshot.
- A large regression-test suite invoked by `npm test`.

Important existing implementation details:
- `TrainingAttempt` already records exercise ID, theme, outcome, hint use, completion time, optional puzzle rating, and optional training domain.
- `spacedReview.ts` currently uses fixed intervals (10 minutes after showing a solution, 1 day after an assisted attempt, then 1/3/7/14/30/60 days after independent successes). This is a useful first version, not FSRS.
- `trainingFollowUp.ts` and `trainingTransfer.ts` already compare training with later games, and explicitly treat the result as descriptive rather than causal.
- `moveExplanations.ts` already produces deterministic explanations from verifiable chess facts. The next step should improve evidence and positional reasoning, not add ungrounded prose.

## Projects reviewed

### FlawChess — https://github.com/flawchess/flawchess
Useful ideas:
- Personalised puzzles mined from the player's own blunders.
- Quiet positions where multiple moves are acceptable, teaching the player to distinguish a critical decision from a position with several reasonable choices.
- Scheduled training modes and an archive for mastered positions.
- Practical move scoring that considers likely human responses, in addition to objective engine evaluation.

License note: the project documents its application code as AGPL-3.0 and separately identifies bundled Stockfish binaries as GPL-3.0. Treat direct code reuse as a legal/compatibility decision, not a default.

Tempo overlap: personal blunder exercises and spaced review already exist. The most valuable product gap is the "quiet position / multiple acceptable moves" exercise type, if it can be implemented with reliable engine evidence and clear acceptance thresholds.

### Kibitz — https://github.com/avienu/kibitz
Useful ideas:
- Explain positions in human terms using material, pawn structure, king safety, piece activity, files/diagonals, space, and development.
- Every profile claim can link to the exact game and ply that supports it.
- Run the engine when tactically needed or explicitly requested; do not make every quiet position an engine-centric explanation.
- Endgame training graded with Syzygy tablebases.

License note: the repository explicitly separates BSD-3-Clause core crates from its GPL-3.0 desktop app. The core crates and app must not be treated as having one interchangeable license.

Tempo overlap: the current deterministic move explanations and descriptive pawn profile are foundations. The next step is evidence-linked explanations of a small number of positional facts, not an LLM coach or a full rewrite.

### Chess Trainer (antimike) — https://github.com/antimike/chess_trainer
Useful ideas:
- FSRS-4.5 scheduling for personal puzzles and openings.
- Exercises from a player's own mistakes.
- Opening explorer/repertoire and endgame tablebase workflows.

License note: repository identifies its license as MIT. Verify the exact component and bundled dependency licenses before reuse.

Tempo overlap: personal exercises and a first spaced-review scheduler already exist. FSRS is a possible later upgrade, but only after reviewing the current schedule's outcomes and defining a safe migration that preserves old attempts.

### Kiebitz — https://github.com/kiebitz-dev/Kiebitz
Useful ideas:
- A measured weekly training programme, based on actual time spent rather than arbitrary streaks.
- A position-tree opening repertoire with spaced review.
- Reports that explicitly account for small/noisy samples.
- Local-first storage and direct device-to-device sync.

License note: the repository states it is source-available, not open source, and prohibits redistribution or building a product on it. Do not copy its code. Its product ideas can still be evaluated independently.

Tempo overlap: Tempo is local-first and already has an opening summary, but no structured repertoire or measured weekly study plan. These are later candidates, not immediate work.

## Prioritised roadmap

### P0 — Make licensing explicit before any code reuse
A root-level `LICENSE` file was not found in the Tempo repository during this audit (checked `LICENSE`, `LICENSE.md`, `LICENCE`, and `COPYING`). The README describes the application code as free, but that wording alone does not grant a reuse license. The project owner must choose and add an explicit license. Until then:
- Do not copy code from competitor repositories.
- Do not assume third-party contributors have permission to reuse Tempo code.
- Keep existing Stockfish and other third-party notices separate from the application license.

### P1 — Improve the existing personal-review loop (next implementation)
Do not build another duplicate "mistakes to review" screen. Instead, audit the current exercise identity and review queue, then improve:
1. Stable identity for a position/exercise across regenerated sessions.
2. Prioritisation of repeated mistakes and overdue reviews.
3. Clear distinction between tactical errors, missed opportunities, and threat-awareness positions.
4. Feedback that links the exercise back to its source game and move.
5. Tests for duplicate positions, old stored attempts, missing source games, and review scheduling.

Keep the current fixed scheduler initially. Compare it with FSRS on a test fixture or shadow calculation before considering a migration.

### P2 — Add quiet-position exercises
Prototype a conservative exercise mode from a player's own games:
- Find positions where the played move and multiple alternatives are all within a documented evaluation tolerance.
- Ask whether the position requires a critical move or allows several reasonable moves.
- Accept a set of moves, not one engine principal variation.
- Exclude unstable/tactical positions, forced moves, and positions without sufficient engine depth.
- Explain why the position is flexible, with engine evidence and explicit uncertainty.

Only ship if false positives can be bounded with tests and representative fixtures.

### P3 — Evidence-linked positional explanations
Extend deterministic explanations with a small set of verifiable features (e.g. open file, outpost, bishop pair, weak king, passed pawn, pawn structure). Every claim must link to the source position and be labelled as a heuristic where appropriate. Avoid free-form AI explanations until evidence coverage is strong.

### P4 — Opening repertoire and measured weekly plan
Later, consider:
- Personal opening repertoire built from the player's actual games, with one review card per position/line.
- A weekly training plan based on measured time and due work.
- Syzygy-backed endgame exercises only if a lightweight browser-compatible integration is practical.

## Explicit non-goals for now

- No cloud account or server; keep local-first privacy.
- No full rewrite or migration to Rust/Tauri.
- No LLM-generated chess claims without verifiable evidence.
- No bulk copying of competitor code.
- No attempt to implement every tactical motif at once.
- No FSRS migration before comparing it with the current simple scheduler.

## Decision

The next coding task should be a narrow improvement to the current personal exercise/review pipeline, not a brand-new generic trainer. Before implementing it, resolve Tempo's own license. After that, prototype quiet-position drills as the next differentiating feature.
