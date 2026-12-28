# Checkrift

**13 jobs failed. How many failed at `Run tests`?**

Checkrift compares two GitHub Actions runs by job and step. Find new CI failures, see what failed on both runs and check which jobs actually ran a step. Use it in a browser or from the command line.

[Try the interactive demo](https://aerocrafter.github.io/Checkrift/) · [Download the offline HTML](https://github.com/AeroCrafter/Checkrift/releases/latest/download/checkrift.html) · [简体中文](README.zh-CN.md)

[Open the packaging example](https://aerocrafter.github.io/Checkrift/#packaging). All 13 failures first appear at `Create tarball` on both runs. Select `Run tests` to see **14 passes, 3 jobs without that step, and zero failed test steps**. Click **Absent 3** to find the three jobs, then **Create tarball** to inspect the failing builds.

[Read the sample report](examples/packaging.md) · [Plain-text CLI guide](docs/llms.txt) · [GitHub Actions 失败对比演示](https://aerocrafter.github.io/Checkrift/#packaging-zh)

[![Checkrift compares two workflow runs, highlights a new failure and shows which jobs ran tests](media/checkrift.png)](https://aerocrafter.github.io/Checkrift/)

## Try it with your workflow

1. Pick two runs of the same workflow. A useful baseline is a recent run on the target branch with the same matrix.
2. Export their jobs as UTF-8 JSON. Substitute your repository and the numeric IDs from the run URLs.
3. In [Checkrift](https://aerocrafter.github.io/Checkrift/), choose **Open runs**, then drop or paste the exports. You can leave the baseline empty to inspect a single run.

```sh
repo=OWNER/REPO
fields=databaseId,number,attempt,workflowDatabaseId,workflowName,url,jobs
gh run view BASE_ID --repo "$repo" --json "$fields" > base.json
gh run view CURRENT_ID --repo "$repo" --json "$fields" > current.json
```

Click a failing step to filter the jobs. Expand a job to compare its steps and durations. The step tally covers the entire current run even while filtering. **Export report** produces a Markdown summary with links and job evidence for a PR.

### Use it offline

Open [checkrift.html](https://github.com/AeroCrafter/Checkrift/releases/latest/download/checkrift.html) in a modern browser. The single file includes the code, styles and two synthetic examples. You can also open `docs/index.html` from a checkout. Neither requires a server or a build.

Comparison runs in the browser. The app has no account, telemetry, network API or persistent data store. Visiting the hosted demo downloads its static files from GitHub Pages. External job links open GitHub when clicked. Review job names, step names and URLs before sharing a report.

## Command line

The CLI uses Node.js 20 or newer and has no npm dependencies. Only the optional `--repo` mode calls your existing [GitHub CLI](https://cli.github.com/manual/gh_run_view). It reads workflow metadata without fetching logs or posting comments.

```sh
git clone https://github.com/AeroCrafter/Checkrift.git
cd Checkrift
node cli.cjs --demo --step "Run tests"
```

The first four lines of that example are

```text
Checkrift  13/17 jobs failed
0 new · 0 changed · 13 repeated · 0 recovered
  13 × Create tarball
Step Run tests: 14 success, 3 missing
```

```sh
# Two exports on disk, or one current run from stdin
node cli.cjs base.json current.json --step "Run tests" --markdown > report.md
node cli.cjs - --json < current.json

# Retrieve both runs using gh
node cli.cjs --repo OWNER/REPO BASE_ID CURRENT_ID --step "Run tests"

# Alternative input for paginated GitHub REST results
gh api --paginate --slurp repos/OWNER/REPO/actions/runs/CURRENT_ID/jobs > current.json
```

Use `--json` for structured output or `--markdown` for a shareable report. The default is a text summary. Exit code 0 means the comparison succeeded even if the workflow failed. Exit code 2 indicates an input or retrieval error.

## How it works

| Result | Evidence |
| --- | --- |
| New failure | A uniquely named job passed on the baseline and failed or timed out now. |
| Repeated | Both jobs failed with the same conclusion and the same ordered list of uniquely named failing steps. |
| Changed | Both jobs failed, with a different conclusion or sequence of failing steps. |
| Recovered | A failed job now passes. Skips and cancellations stay separate. |
| Unverified or ambiguous | Evidence is missing, names repeat, or the reported runner labels changed. |
| Added or removed | The exact job name appears on only one side. A newly added failing job has its own category. |

- The engine pairs **exact, case-sensitive job names**. It checks repository and workflow IDs when available. Inputs with conflicting run attempts or incomplete REST page counts are rejected. Two exports of the same identified attempt show unverified changes.
- Failure groups use the first recorded failing step in export order. Matching names cannot establish a shared root cause. Check logs before drawing that conclusion.
- The step audit counts jobs, not individual test cases. It distinguishes a skipped step, an absent name and a name present more than once. A green step alone cannot establish test coverage.
- An export containing only `jobs` works with less identity information. Use the fields above for stronger checks. Each input supports up to 32 MiB, 10,000 jobs and 100,000 steps. Reports use GitHub.com links when available.
- Markdown covers the full run and omits routine passes from the evidence list. The step summary names up to eight jobs per non-passing outcome. With `--json --step "Run tests"`, look up `step.indices.missing` in the zero-based `rows` array to see every job missing the step. JSON includes the normalized inputs and should be treated as sensitive.

## Development

```sh
node --test
node scripts/bundle.cjs
```

The build creates `dist/checkrift.html` and `dist/SHA256SUMS`. On macOS, verify them with `cd dist && shasum -a 256 -c SHA256SUMS`. Linux users can run `sha256sum -c SHA256SUMS` in that directory.

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
