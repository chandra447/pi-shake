import assert from "node:assert/strict";
import { test } from "node:test";
import { describeShake } from "../src/report.ts";

test("the report gives the size before and after", () => {
  const report = (tokensBefore: number, tokensAfter: number) => describeShake({ tokensBefore, tokensAfter });
  assert.equal(report(92_000, 74_000), "~92k → ~74k tokens (18k freed, 20%)");
  assert.equal(report(9_960, 850), "~10k → ~850 tokens (9.1k freed, 91%)");
  assert.equal(report(200_000, 199_900), "~200k → ~200k tokens (100 freed, <1%)");
  assert.equal(report(0, 0), "~0 → ~0 tokens (0 freed, <1%)");
});
