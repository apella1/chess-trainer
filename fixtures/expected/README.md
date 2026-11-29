# Expected Fixtures

JSON files in this directory contain expected analysis output for the PGN fixtures in
`../pgn/`. They are used by worker integration tests to verify that the analysis pipeline
produces deterministic, correct classifications.

## Format

Each file is named after the corresponding PGN fixture (e.g. `simple_game.json` for
`simple_game.pgn`) and is written by `worker/tests/fixture_analysis.py`:

```json
{
  "engine": "Stockfish 17.1",
  "engine_depth": 5,
  "engine_multipv": 3,
  "classifier_version": "3",
  "user_color": "black",
  "moves": [{ "ply": 1, "san": "e4", "classification": "book" }],
  "mistakes": [{ "ply": 30, "kind": "mistake", "type": "hanging_piece" }]
}
```

The user's colour per fixture is set in `FIXTURE_USER_COLOR` in that module.

## Updating Fixtures

Run `scripts/update_fixtures.sh` after changing engine settings or analysis logic.
Review the diff carefully before committing — unexpected changes indicate a regression.
