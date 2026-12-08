# Catch Window · NFL Passing Observatory

**[Open the live demo](https://yogiratanpara-lang.github.io/clock-lab/)**

Catch Window scores individual NFL targets, then decomposes a quarterback–receiver pairing’s catch rate into two changes:

1. **Throw mix** · Expected catch rate for the selected targets minus league-wide expected catch rate.
2. **Results above expectation** · Observed catch rate minus expected catch rate for the same targets.

The **Target Atlas** lets you isolate depth and direction. Every zone opens the underlying plays. Inspect one to compare it with similar observed throws and see how its modeled completion probability moves when you change its depth by five yards. Numbers describe the selected sample and joint outcomes. They do not identify which player caused the result.

## Model evaluation

| Metric | Constant 2024 rate | Charted-throw model |
|---|---:|---:|
| Brier loss | 0.21996 | 0.19632 |
| Log loss | 0.63182 | 0.57957 |

A regularized logistic regression is fitted on **16,817 targets from 272 games in 2024** and scored on **16,413 targets from 272 separate games in 2025**. The baseline predicts the 2024 completion rate for every throw. The pipeline excludes targets with missing IDs or required charting, penalties, sacks, spikes and two-point attempts. The ledger identifies each throw by game and source play ID. Skipped rows are reported in `targets.json`. The browser uses a reproducible cluster bootstrap over games to show how much the observed gap can vary. Probability estimates are held fixed during resampling.

The model uses air yards, charted direction, down, distance and field position. It learns no player-specific parameters. Public play-by-play does not include exact ball placement or defender separation for this dataset. The depth comparison is a sensitivity calculation holding the other recorded inputs constant. It does not establish how changing the throw would have affected the play.

## Reproduce

```sh
curl -fLO https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_2024.csv.gz
curl -fLO https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_2025.csv.gz
python3 build.py play_by_play_2024.csv.gz play_by_play_2025.csv.gz
node --test metrics.test.mjs
python3 -m http.server 8000
```

The local server is optional for development. The public site opens directly over HTTPS. No API key or account is required.

Data derived from [nflverse play-by-play](https://github.com/nflverse/nflverse-data/releases/tag/pbp) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and transformed by the build script. The repository keeps its original URL so previous links continue to resolve.
