const test = require("node:test");
const assert = require("node:assert/strict");
const { validNumber, reserveSlot, rollbackSlot, sends, globalSends } = require("../server");

test("validates E.164 phone numbers", () => {
  assert.equal(validNumber("+491234567890"), true);
  assert.equal(validNumber("00491234567890"), false);
  assert.equal(validNumber("+0123456789"), false);
  assert.equal(validNumber("not-a-number"), false);
});

test("enforces 3-per-number limit and permits rollback", () => {
  const now = 1_800_000_000_000;
  const a = reserveSlot("+491111111111", now);
  const b = reserveSlot("+491111111111", now + 1);
  const c = reserveSlot("+491111111111", now + 2);
  assert.ok(a && b && c);
  assert.equal(reserveSlot("+491111111111", now + 3), null);
  rollbackSlot(b);
  assert.ok(reserveSlot("+491111111111", now + 4));
  sends.clear(); globalSends.length = 0;
});

test("enforces global limit across different allowlisted numbers", () => {
  const now = 1_800_000_100_000;
  const numbers = Array.from({length: 10}, (_, i) => "+49" + String(1000000000 + i));
  for (const number of numbers) assert.ok(reserveSlot(number, now));
  assert.equal(reserveSlot("+499999999999", now + 1), null);
  sends.clear(); globalSends.length = 0;
});

test("expires old reservations and removes empty number buckets", () => {
  const now = 1_800_000_200_000;
  assert.ok(reserveSlot("+492222222222", now));
  assert.ok(reserveSlot("+492222222222", now + 60 * 60 * 1000 + 1));
  assert.equal(sends.get("+492222222222").length, 1);
  sends.clear(); globalSends.length = 0;
});
