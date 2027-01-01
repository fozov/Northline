import test from "node:test";
import assert from "node:assert/strict";
import { quickTimer } from "../src/quickTimer.ts";

test("quick timer recognizes Russian and English commands and preserves the label", () => {
  assert.deepEqual(quickTimer("таймер 15 мин: Чтение"), { ms: 900000, label: "Чтение" });
  assert.deepEqual(quickTimer("TIMER 45 seconds: Rest"), { ms: 45000, label: "Rest" });
  assert.deepEqual(quickTimer("таймер 1 час"), { ms: 3600000, label: "" });
  assert.deepEqual(quickTimer("timer 8"), { ms: 480000, label: "" });
});

test("quick timer leaves normal search and invalid durations alone", () => {
  for (const input of ["timer settings", "таймер 0", "timer 25 h", "timer 5foo", "timer 1 minute or more"]) {
    assert.equal(quickTimer(input), null, input);
  }
  assert.equal(quickTimer("timer 24 h")?.ms, 86400000);
});
