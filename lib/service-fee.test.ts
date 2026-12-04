import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseServiceFeePercentInput } from "./service-fee.ts";

describe("parseServiceFeePercentInput", () => {
  it("accepts numbers and numeric strings, rounding to 2 decimals", () => {
    assert.equal(parseServiceFeePercentInput(10), 10);
    assert.equal(parseServiceFeePercentInput(10.555), 10.56);
    assert.equal(parseServiceFeePercentInput("12.5"), 12.5);
    assert.equal(parseServiceFeePercentInput(" 7,5 "), 7.5);
    assert.equal(parseServiceFeePercentInput(0), 0);
    assert.equal(parseServiceFeePercentInput("100"), 100);
  });

  it("rejects out-of-range and non-numeric values", () => {
    for (const bad of [-1, 101, Number.NaN, Infinity, "", "  ", "abc", null, undefined, {}]) {
      assert.equal(parseServiceFeePercentInput(bad), null);
    }
  });
});
