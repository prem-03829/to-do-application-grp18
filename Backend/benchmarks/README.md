# TaskFlow AI Provider Benchmark: Gemini vs. Groq

This directory contains a manual benchmarking tool to evaluate and compare the latency, reliability, and quality of **Google Gemini** and **Groq** across TaskFlow's core AI features:

1. `parse_task` (Natural language to structured task object)
2. `daily_plan` (Daily timetable scheduling with constraint satisfaction)
3. `admin_summary` (Aggregated statistics executive summarization)

> **Important**: This script is **NOT** part of the automated `pytest` suite. It must only be run manually on demand.

---

## Prerequisites & API Keys

The benchmark loads keys and model configuration directly from `Backend/.env`:

- `GEMINI_API_KEY` (Gemini API access token)
- `GEMINI_MODEL` (e.g. `gemini-3.5-flash-lite`)
- `GROQ_API_KEY` (Groq API access token)
- `GROQ_MODEL` (e.g. `openai/gpt-oss-120b`)

If a key is missing in `.env`, the script automatically skips that provider and tests the remaining one. If neither key is present, the script refuses to run.

---

## Cost & Rate-Limit Warning

- **Real API Calls**: Every run consumes live API quota against your Gemini and Groq accounts.
- **Free-Tier Limits**: Both Gemini and Groq have requests-per-minute (RPM) limits on free tiers. The script defaults to an inter-call delay (`--delay 2.0`) to avoid triggering HTTP 429 errors.
- **Confirmation Prompt**: Before executing any calls, the script calculates and displays the exact number of total API requests that will be made and prompts for confirmation (`y/N`). Pass `--yes` to bypass this prompt.

---

## How to Run

Navigate to the `Backend/` folder and run `python benchmarks/compare_providers.py`:

```bash
cd Backend

# Quick run (parse_task only, 2 runs per case)
python benchmarks/compare_providers.py --runs 2 --features parse

# Full run across all features (default 5 runs per case)
python benchmarks/compare_providers.py

# Custom options: 3 runs, delay of 3 seconds, specific features
python benchmarks/compare_providers.py --runs 3 --features parse,plan --delay 3.0 --yes
```

### Command-Line Options:

| Flag              | Default               | Description                                                            |
| ----------------- | --------------------- | ---------------------------------------------------------------------- |
| `--runs N`        | `5`                   | Number of iterations per test case.                                    |
| `--features`      | `parse,plan,summary`  | Comma-separated list of features to test (`parse`, `plan`, `summary`). |
| `--delay SECONDS` | `2.0`                 | Delay in seconds between successive API calls.                         |
| `--out PATH`      | `benchmarks/results/` | Output directory where Markdown, CSV, and JSON reports will be saved.  |
| `--yes`, `-y`     | `False`               | Skip confirmation prompt and execute immediately.                      |

---

## Output Metrics & How to Read

Results are logged in terminal tables and written to timestamped files in `benchmarks/results/` (which is ignored by Git):

- `report_<timestamp>.md`: Formatted Markdown report with summary tables.
- `raw_<timestamp>.csv`: Detailed CSV row per API invocation.
- `raw_<timestamp>.json`: Machine-readable results and outputs for deep inspection.

### Metrics Defined:

1. **Latency (ms)**:
   - Wall-clock time measured using `time.perf_counter()`.
   - Reported as Average, Median, Minimum, Maximum, and p95 (95th percentile).
   - One warm-up call per provider is conducted beforehand and excluded from measurements.
2. **Success Rate (%)**:
   - Percentage of calls that returned valid, well-formed JSON conforming to schema within the 15-second timeout window.
3. **Quality Score (%)**:
   - Percentage of automatic constraint and accuracy checks passed:
     - `parse_task`: Field extraction correctness (title keywords, priority, status, relative date resolution, length constraints).
     - `daily_plan`: Chronological ordering, no overlapping intervals, within working hours, scheduling priority tasks first.
     - `admin_summary`: Factuality check ensuring numbers and team names strictly originate from the input statistics.
4. **Error & 429 Tracking**:
   - Logs timeouts, rate limits (429), malformed JSON, and provider exceptions.
   - On a 429, the script automatically waits and retries once before marking a failure.

_Note: Results depend on network bandwidth, physical region, and model version. No opinionated winner is declared._
