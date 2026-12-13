import { test } from "node:test";
import assert from "node:assert/strict";
import { authorized } from "./token.ts";

const T = "x".repeat(40);
test("authorized: only the exact bearer token passes", () => {
  assert.equal(authorized(`Bearer ${T}`, T), true);
  assert.equal(authorized(`Bearer ${T}y`, T), false);
  assert.equal(authorized(T, T), false);
  assert.equal(authorized(null, T), false);
});
test("authorized: fails closed without a strong token", () => {
  assert.equal(authorized("Bearer ", ""), false);
  assert.equal(authorized("Bearer undefined", undefined), false);
  assert.equal(authorized("Bearer short", "short"), false);
});
