# Competitor audit and product roadmap

Audit date: 2026-12-26

This is a product/architecture comparison, not a claim that the projects are equivalent. Features below are taken from the public project documentation available on the audit date. Before copying any implementation, re-check the exact file, dependency, and license at the time of reuse.

## Tempo's intended project model

Tempo is currently hosted in a public GitHub repository because that makes development, review, history, branches, and pull requests convenient. The owner's intention is not necessarily to distribute Tempo as an open-source product, and the repository may become private later.

Therefore:
- Do not add an MIT, GPL, AGPL, or other open-source license to Tempo unless the owner explicitly decides to do so.
- In the absence of an application license, do not treat Tempo's own code as freely reusable by others. Public visibility is not the same as an open-source license.
- Keep third-party licenses and notices distinct from Tempo's own code. Existing dependencies and bundled assets still have their own obligations.
- Public hosting has practical limits: people may already have viewed, cloned, or forked public content before a later switch to private.

## How to evaluate competitor code

We can reuse third-party code when its exact license and the way we intend to use it permit that reuse, and when all conditions can be met. Before any code is copied or adapted:

1. Identify the exact upstream repository, file/module, version or commit, and copyright notices.
2. Check the license applying to that exact component. Do not infer a whole repository's license from its README or from a neighbouring directory.
3. Check bundled assets, generated files, engines, datasets, and transitive dependencies separately.
4. Record required attribution, license copies, notices, source-offer or source-sharing obligations, and modification notices.
5. Check whether the license is compatible with Tempo's intended distribution and possible future private/commercial use. If uncertain, do not copy; implement the idea independently instead.
6. Keep a small third-party reuse record in the repository whenever code is actually adopted.

A missing, unclear, source-available, or non-redistribution license means no code reuse unless the rights holder grants permission. Studying product behaviour and independently implementing a general idea is a separate question; do not copy protected implementation, distinctive text, artwork, or assets.

## Tempo today

Tempo is already more than a game analyser. Its current codebase includes:

- Local Chess.com game import and Stockfish analysis in a browser worker.
- Stored FEN, played move, engine best move/PV, evaluation before/after, and error categories.
- Personal exercises generated from mistakes and missed tactical opportunities, with prioritisation of repeated mistakes and direct feedback back to the source game and move.
- Calm-position exercises where several moves are acceptable, teaching the difference between a critical decision and a flexible position.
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
- Threat-check drills that ask the player to identify the opponent's threat before moving.

License note: the project documents its application code as AGPL-3.0 and separately identifies bundled Stockfish binaries as GPL-3.0. Direct reuse may carry obligations that need to be evaluated against the intended way Tempo is distributed or offered as a service. Do not assume the worker boundary alone resolves every licensing question.

Tempo overlap: personal blunder exercises, threat training, spaced review, and the "quiet position / multiple acceptable moves" exercise type (calm positions) are now all implemented. No remaining product gap against this project's list; future work should go beyond copying its feature set.

### Kibitz — https://github.com/avienu/kibitz

Useful ideas:
- Explain positions in human terms using material, pawn structure, king safety, piece activity, files/diagonals, space, and development.
- Every profile claim can link to the exact game and ply that supports it.
- Run the engine when tactically needed or explicitly requested; do not make every quiet position an engine-centric explanation.
- Endgame training graded with Syzygy tablebases.
- Opening repertoires scheduled with FSRS.

License note: the repository explicitly separates BSD-3-Clause core crates from its GPL-3.0 desktop app. These components must be assessed separately; the app's license does not automatically apply to the core crates, and vice versa.

Tempo overlap: the current deterministic move explanations and descriptive pawn profile are foundations. The next step is evidence-linked explanations of a small number of positional facts, not an LLM coach or a full rewrite.

### Chess Trainer (antimike) — https://github.com/antimike/chess_trainer

Useful ideas:
- FSRS-4.5 scheduling for personal puzzles and openings.
- Exercises from a player's own mistakes.
- Opening explorer/repertoire and endgame tablebase workflows.

License note: repository identifies its license as MIT. Verify the exact component, notices, and bundled dependency licenses before reuse. MIT may be a practical source for isolated reusable components, subject to attribution and notice requirements.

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

### P0 — Establish a safe third-party reuse process

No application license should be added to Tempo unless the owner explicitly chooses to grant reuse rights. Before borrowing code from another project, apply the checklist in "How to evaluate competitor code" and record the component, version, license, notices, changes, and obligations. If the license is unclear or incompatible with Tempo's intended future, do not copy the code; implement the general idea independently.

### P1 — Improve the existing personal-review loop — DONE

Delivered: stable exercise identity (`exerciseReviewId`), prioritisation of repeated and overdue reviews, distinction between error types, and feedback linking each exercise back to its source game and move. The remaining step is the FSRS shadow comparison below, not more review-queue features.

Original checklist, kept for reference:
1. Stable identity for a position/exercise across regenerated sessions.
2. Prioritisation of repeated mistakes and overdue reviews.
3. Clear distinction between tactical errors, missed opportunities, and threat-awareness positions.
4. Feedback that links the exercise back to its source game and move.
5. Tests for duplicate positions, old stored attempts, missing source games, and review scheduling.

Keep the current fixed scheduler initially. Compare it with FSRS on a test fixture or shadow calculation before considering a migration.

### P2 — Add quiet-position exercises — DONE

Delivered as calm-position exercises accepting multiple good moves. The conservative rules below remain the acceptance criteria for any future extension.

Original prototype scope, kept for reference:
- Find positions where the played move and multiple alternatives are all within a documented evaluation tolerance.
- Ask whether the position requires a critical move or allows several reasonable moves.
- Accept a set of moves, not one engine principal variation.
- Exclude unstable/tactical positions, forced moves, and positions without sufficient engine depth.
- Explain why the position is flexible, with engine evidence and explicit uncertainty.

Only ship if false positives can be bounded with tests and representative fixtures.

### P3 — Evidence-linked positional explanations — DONE

Delivered through the move-explanations refactor (deterministic detectors, text layer and position context split) and proven-claims explanations: each statement links to verifiable position facts (open file, outpost, bishop pair, passed pawn, pawn-structure profile). Free-form AI prose remains excluded until evidence coverage justifies it.

### P3-bis — Compare FSRS with the current scheduler — DONE

FSRS (ts-fsrs, MIT) is the active scheduler (`buildFsrsReviewQueue`); the fixed-interval queue remains available as `buildSpacedReviewQueue` for shadow comparison in CI. No data migration was needed: cards are rebuilt by replaying the append-only `TrainingAttempt` history. See `FSRS-COMPARISON.md` for the comparison results and the activation decision.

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

Tempo remains publicly hosted for development convenience for now, without granting an open-source license to Tempo's own application code. Competitor code may be reused selectively only after a component-level license and obligations check. Product ideas can be studied and independently implemented where copying code is not permitted.

The personal exercise/review pipeline and quiet-position drills are now delivered. Since then: FSRS became the active scheduler after a shadow comparison, decision-quality metrics V2 landed, opponent benchmarks reached the Bilan, tactical motifs require causal engine proof, proven-claims explanations cover the verifiable positional facts, and the opening repertoire gained transpositions and the full offline ECO catalog.

Remaining priorities, in order (kept in sync with the vision roadmap):
1. Build an annotated corpus of real games with independent review or adjudication: the annotation labs exist, the corpus is still empty. This is the precondition for validating deflection, attraction and endgame diagnostics on real games rather than Lichess puzzles.
2. Lichess game import and direct PGN import (today only Chess.com games are importable), to widen the funnel without touching the measurement core.
3. Bots: adjust difficulty mid-game (ease pressure when the player is overwhelmed, increase it when they cope); theory-exit detection stays a later, by-design item.
4. Usage documentation refresh and a docs index.
5. Product discoverability: the promise (measured training transfer, honest measurements, local and free) appears nowhere on the landing page.
