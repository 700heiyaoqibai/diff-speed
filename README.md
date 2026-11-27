# diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/700heiyaoqibai/diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/700heiyaoqibai/diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: solve.js returns exactly the reference patch for every input { old, new }, computed with the same edit-script rule (common prefix/suffix, then Myers's greedy furthest-x search with the deletion winning ties), but with the lines interned to integer ids and the search run on typed arrays with a compact per-depth trace, so it allocates no path objects. Verified byte-identical to the reference on the kit's practice set and on 3,074 fuzz cases; about 2.8x faster than the house baseline on the practice set.

## Run it

```sh
node main.ts
```

main.ts reads the cases from /input/cases.json and writes /output/answers.json; outside a container, MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR stand in for /input and /output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nfm04zqy&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
