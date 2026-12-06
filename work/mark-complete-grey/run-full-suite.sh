#!/bin/bash
# Full existing suite as run for the v48.23.9 publish (975 checks) plus v48.23.10 and this change.
set -u
ROOT="${ROOT:-/workspace/envss-complete-btn-grey}"
LOGDIR="${LOGDIR:-$ROOT/work/mark-complete-grey/suite-logs}"
mkdir -p "$LOGDIR"
cd "$ROOT"
tests=(
  "work/v48-23-9/hide-create.test.mjs"
  "work/v48-23-9/storage-warning.test.mjs"
  "work/v48-23-8/unpool.test.mjs"
  "work/v48-23-7/dmirs.test.mjs"
  "work/v48-23-6/linked-stop-dailylog.test.mjs"
  "work/v48-20/linked.test.mjs"
  "work/v48-19c/test.mjs"
  "work/v48-21/fixes.test.mjs"
  "work/v48-23/slm.test.mjs"
  "work/v48-19/noise.test.mjs"
  "work/v48-19/jobtypes.test.mjs"
  "work/v48-19/multi.test.mjs"
  "work/v48-6/test.mjs"
  "work/v48-23-4/equip-refresh.test.mjs"
  "work/projlist/test.mjs"
  "work/v48-23-10/lab-status.test.mjs"
  "work/v48-23-10/runner.test.mjs"
  "work/v48-23-10/sql.test.mjs"
  "work/mark-complete-grey/complete-btn.test.mjs"
)
summary="$LOGDIR/summary.txt"
: > "$summary"
# Run up to 2 at a time
running=0
pids=()
names=()
run_one() {
  local t="$1"
  local base
  base=$(echo "$t" | tr '/' '_')
  local log="$LOGDIR/${base}.log"
  echo "START $t" >&2
  # shellcheck disable=SC2086
  ( cd "$ROOT" && ROOT="$ROOT" NO_OCR="${NO_OCR:-1}" node "$t" >"$log" 2>&1 )
  local ex=$?
  local pass fail line
  pass=$(grep -c '^PASS' "$log" || true)
  fail=$(grep -c '^FAIL' "$log" || true)
  line=$(tail -n 1 "$log" | tr '\n' ' ')
  echo "$t exit=$ex  $pass pass  $fail fail | $line" | tee -a "$summary" >&2
}
# sequential is safer for Chrome; a few of these are 5-10 min
for t in "${tests[@]}"; do
  run_one "$t"
done
echo "DONE" | tee -a "$summary"
