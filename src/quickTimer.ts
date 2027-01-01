/** Recognize an explicit timer command without capturing ordinary searches. */
export function quickTimer(query: string): { ms: number; label: string } | null {
  const match = /^(?:timer|таймер)\s+(\d{1,4})\s*(?:(s|sec|seconds?|с|сек|секунд[ау]?|m|min|minutes?|м|мин|минут[ау]?|h|hr|hours?|ч|час(?:а|ов)?))?(?:\s*:\s*(.+))?$/iu.exec(query.trim());
  if (!match) return null;
  const unit = (match[2] || "min").toLowerCase();
  const factor = /^[sс]/u.test(unit) ? 1_000 : /^[hч]/u.test(unit) ? 3_600_000 : 60_000;
  const ms = Number(match[1]) * factor;
  if (ms < 1_000 || ms > 86_400_000) return null;
  return { ms, label: (match[3] || "").trim().slice(0, 100) };
}
