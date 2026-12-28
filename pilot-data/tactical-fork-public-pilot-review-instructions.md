# Blind fork review

Review the position and candidate move in `tactical-fork-public-pilot-packet.json`. Do not look up the source game or discuss decisions with the other reviewer before both responses are complete.

For each position, answer whether the candidate move creates a fork under this operational definition:

- The legal move leaves its moved non-king piece attacking at least two enemy pieces. A target counts if it is the king, is more valuable than the attacking piece, or is an undefended bishop, knight, rook, or queen.
- The attacking piece is safe if it is not attacked, or is defended and the detector's simple exchange check does not show it losing material. This is a heuristic, not a full exchange or tactical-line analysis.
- `positive`: both conditions above are met.
- `negative`: that criterion is not met.
- `uncertain`: the position or tactical status is ambiguous.

This checks for the fork pattern; it does not ask whether the move forces a win or whether the player found the move. Pins, intermediate moves, and longer tactical lines can change the outcome. Explain each decision in at least 20 characters. Use a separate copy of the response template per reviewer, set a distinct reviewer ID, and return both files without merging them.

The sample is for discovering detector errors, not estimating how often forks occur or the detector's performance across all games.
