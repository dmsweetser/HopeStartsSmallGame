#!/bin/bash
# Final full-arc run: every section in order, results appended to e2e-log.txt
cd "$(dirname "$0")"
LOG=e2e-log.txt
echo "Hope Starts Small — end-to-end playtest, full arc" > "$LOG"
echo "Started: $(date -u '+%Y-%m-%d %H:%M:%S UTC') — tree at $(cd .. && git rev-parse --short HEAD)" >> "$LOG"
echo "Sections run strictly sequentially, one browser at a time." >> "$LOG"
for s in t01-boot t02-overworld t03-rescues t04-wild t05-economy t06-endgame t07-systems t08-viewports t09-touch; do
  echo "" >> "$LOG"
  echo "===== $s =====" >> "$LOG"
  node "$s.js" >> "$LOG" 2>&1
  echo "----- $s exit=$? -----" >> "$LOG"
done
echo "" >> "$LOG"
echo "===== TOTALS (from section summaries) =====" >> "$LOG"
grep -h '^== ' "$LOG" >> "$LOG"
echo "Finished: $(date -u '+%Y-%m-%d %H:%M:%S UTC')" >> "$LOG"
