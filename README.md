# diff-speed-20261127

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/0xberuuu/diff-speed-20261127/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/0xberuuu/diff-speed-20261127/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

A fast drop-in for makefun-diff 1.0.0, written for make.fun's
[Diff two texts faster, 27 November 2026](https://make.fun/bounty/diff-speed-01-run-20261126)
bounty ($100 in USDC).

`solve.js` exports `run(input)`, which returns exactly make.fun's own
patch of the case's input `{ old, new }` as one JSON string: lines cut
after every `\n` only, the common prefix kept, then the common suffix of
what is left, Myers's greedy search between them (furthest into the old
text on each diagonal, the deletion winning a tie, no edge diagonal
pruned, every run of equal lines followed as far as it goes), and the
`makefun-diff/1` patch with 3 lines of context per hunk.

Speed comes from interning lines to integer ids, running Myers on typed
arrays with a flat V-trace (one snapshot per edit count, Uint16 when the
line counts fit), and rendering the patch in a single pass. `main.ts`
is the program the harness runs: it reads every case from
`/input/cases.json`, answers each with `run`, and writes
`/output/answers.json`.

Verified byte-identical to makefun-diff 1.0.0 on the kit practice set and
on 465 further generated, random, and edge cases (empty texts, no
trailing newline, CRLF lines, single-line texts, repeated lines, moved
blocks, 70,000-line texts), with the driver run twice producing
byte-identical outputs.
