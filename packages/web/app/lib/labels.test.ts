import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { AVERY_8163, labelSheets, startPosition } from "./labels.ts";

describe("AVERY_8163", () => {
  test("fills a US Letter page exactly", () => {
    const g = AVERY_8163;
    assert.equal(
      g.sideMargin * 2 + g.labelWidth * g.columns + g.columnGap,
      8.5
    );
    assert.equal(g.topMargin * 2 + g.labelHeight * g.rows, 11);
  });
});

describe("labelSheets", () => {
  const labels = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  test("ten to a sheet, with the last sheet padded", () => {
    const sheets = labelSheets(labels(12));
    assert.equal(sheets.length, 2);
    assert.deepEqual(sheets[0], labels(10));
    assert.deepEqual(sheets[1], [11, 12, ...Array(8).fill(null)]);
  });

  test("skips used spots on the first sheet", () => {
    const sheets = labelSheets(labels(3), 9);
    assert.equal(sheets.length, 2);
    assert.deepEqual(sheets[0], [...Array(8).fill(null), 1, 2]);
    assert.deepEqual(sheets[1], [3, ...Array(9).fill(null)]);
  });

  test("no labels, no sheets", () => {
    assert.deepEqual(labelSheets([], 5), []);
  });
});

describe("startPosition", () => {
  test("accepts 1 to 10 and falls back to 1", () => {
    assert.equal(startPosition("4"), 4);
    assert.equal(startPosition("10"), 10);
    assert.equal(startPosition(null), 1);
    assert.equal(startPosition("0"), 1);
    assert.equal(startPosition("11"), 1);
    assert.equal(startPosition("2.5"), 1);
    assert.equal(startPosition("abc"), 1);
  });
});
