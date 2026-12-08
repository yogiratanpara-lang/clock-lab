# Clock Lab

**[Play the public demo](https://yogiratanpara-lang.github.io/clock-lab/)**

An interactive NFL endgame simulator. Take over a real 2025 drive, choose a call, and audit how it changes the game clock, down, and field position. Open **BAL vs PIT · Week 18 · 0:47** first. Reveal the recorded drive after trying your own decisions.

## How it works

1. A Python pipeline filters nflverse play-by-play and compacts it into empirical outcome distributions, held-out metrics, and 23 historical scenarios.
2. A deterministic JavaScript state machine applies clock, possession, and down transitions. The clock ledger shows modeled seconds to snap and seconds of live play separately.
3. The browser runs 1,500 seeded rollouts per legal call using shared random draws across actions. Each call uses the same continuation policy. The tempo control changes the assumed time to line up after an in-bounds play.
4. Success means a touchdown or reaching the opponent's 35 with the clock stopped or a timeout in hand. Reaching the target is a proxy for setting up an attempt. Kicks and wins are outside the modeled outcome.

### Held-out benchmark

| Dataset | Eligible plays | Games represented |
| --- | ---: | ---: |
| 2024 regular season | 1,491 | 260 |
| 2025 regular season | 1,431 | 246 |

On the 2025 holdout, the action-only baseline scored **0.18080 Brier loss** versus **0.18195** using action, down group, and distance group. Lower is better. This score measures one-play threshold conversion probabilities, so it does not validate a whole-drive rollout. The app defaults to the baseline and lets users explore the context model, which fell back to the broad group on 17 of 1,431 held-out plays. Groups need 25 observations to be selectable. The pool counts are fit only on 2024 and train/test games are disjoint. The distance threshold is applied to the full empirical yard distribution.

### Assumptions

The model starts in the final two minutes of regulation, with the offense trailing by at most three and taking over after a change of possession. Eligible model rows are final-two-minute fourth-quarter plays. The model treats recorded dropbacks (including scrambles and sacks) as pass calls and uses observed out-of-bounds flags. It approximates the live-play time and hurry-up interval. It omits defensive timeouts, penalty enforcement, kicks, and opponent possessions. Observational play outcomes reflect historical play-selection and team differences. Rollout comparisons are estimates under the model and continuation policy. Recorded outcomes are shown separately.

## Reproduce

Download the 2024 and 2025 regular-season-plus-postseason CSV releases from [nflverse](https://github.com/nflverse/nflverse-data/releases/tag/pbp), then run:

```sh
python3 build_data.py play_by_play_2024.csv.gz play_by_play_2025.csv.gz
node --test engine.test.mjs
python3 -m http.server 8000
```

The local server is optional for development. The public demo uses relative URLs and needs no backend or API key.

## Data credits

The compact dataset is derived from [nflverse play-by-play](https://github.com/nflverse/nflverse-data/releases/tag/pbp), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes are filtering, grouping, and schema reduction as implemented in `build_data.py`. Timing reference: [NFL Rulebook](https://operations.nfl.com/the-rules/nfl-rulebook/).

## Interview walkthrough

Open the Baltimore–Pittsburgh drive at 0:47. Make a call, read the clock ledger, and compare legal actions at three hurry-up speeds. Explain the coaching trade-off as a decision under uncertainty. Then show the held-out Brier scores and why the lower-complexity baseline ships by default. End by distinguishing the modeled target from the actual drive result.
