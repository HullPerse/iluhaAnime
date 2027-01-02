import assert from "node:assert/strict";
import { test } from "node:test";
import { createIndexedDeque } from "@hullperse/hp_utils/indexedDeque";
import type { IndexedDequeEntry } from "@hullperse/hp_utils/types";
import { seededRandom } from "./random.fixture.ts";

void test("handles empty and singleton transitions, undefined values and transfer", () => {
  const first = createIndexedDeque<string, undefined>();
  const second = createIndexedDeque<string, undefined>();
  assert.equal(first.popFront(), undefined);
  assert.equal(first.popBack(), undefined);
  assert.equal(first.peekFront(), undefined);
  assert.equal(first.peekBack(), undefined);
  assert.equal(first.moveToFront("absent"), false);
  assert.equal(first.moveToBack("absent"), false);
  first.pushBack("job", undefined);
  first.pushFront("job", undefined);
  assert.equal(first.size, 1);
  assert.equal(first.has("job"), true);
  assert.equal(first.get("job"), undefined);
  assert.equal(first.moveToFront("job"), true);
  assert.equal(first.moveToBack("job"), true);
  assert.deepEqual(first.peekFront(), ["job", undefined]);
  assert.deepEqual(first.peekBack(), ["job", undefined]);
  const entry = first.remove("job");
  assert.deepEqual(entry, ["job", undefined]);
  if (entry) second.pushFront(entry[0], entry[1]);
  assert.equal(first.remove("job"), undefined);
  assert.deepEqual(second.popBack(), ["job", undefined]);
  first.clear();
  second.clear();
  assert.deepEqual([...first, ...second], []);
});

void test("iterates live values and fails fast on changes to membership or order", () => {
  const queue = createIndexedDeque<number, string>();
  queue.pushBack(1, "one");
  queue.pushBack(2, "two");
  const values = queue[Symbol.iterator]();
  assert.deepEqual(values.next().value, [1, "one"]);
  queue.pushBack(2, "updated");
  assert.deepEqual(values.next().value, [2, "updated"]);
  assert.equal(values.next().done, true);

  const before = queue[Symbol.iterator]();
  queue.moveToFront(2);
  assert.throws(() => before.next(), /Deque order changed/);
  const after = queue[Symbol.iterator]();
  assert.deepEqual(after.next().value, [2, "updated"]);
  queue.clear();
  assert.throws(() => after.next(), /Deque order changed/);
  const empty = queue[Symbol.iterator]();
  queue.clear();
  assert.equal(empty.next().done, true);
});

void test("matches a seeded array model and traverses links from both ends", () => {
  const object = {};
  const keys = [
    0,
    -0,
    NaN,
    "0",
    "__proto__",
    undefined,
    object,
    {},
    ...Array.from({ length: 32 }, (_, n) => n + 1),
  ];
  for (const seed of [2, 777, 16_777_217, 1_983_354_364]) {
    const queue = createIndexedDeque<(typeof keys)[number], number | undefined>();
    const model: IndexedDequeEntry<(typeof keys)[number], number | undefined>[] = [];
    const random = seededRandom(seed);
    const removeAt = (index: number) => (index < 0 ? undefined : model.splice(index, 1)[0]);
    for (let i = 0; i < 12_000; i++) {
      const key = keys[random(keys.length)];
      const index = model.findIndex(
        ([candidate]) => key === candidate || Object.is(key, candidate),
      );
      const value = random(4) ? i : undefined;
      const action = random(24);
      if (action < 6) {
        const previous = removeAt(index);
        model.unshift([previous ? previous[0] : key, value]);
        queue.pushFront(key, value);
      } else if (action < 12) {
        const previous = removeAt(index);
        model.push([previous ? previous[0] : key, value]);
        queue.pushBack(key, value);
      } else if (action < 14) {
        assert.deepEqual(queue.popFront(), model.shift());
      } else if (action < 16) {
        assert.deepEqual(queue.popBack(), model.pop());
      } else if (action < 18) {
        const expected = removeAt(index);
        assert.deepEqual(queue.remove(key), expected);
      } else if (action < 20) {
        const item = removeAt(index);
        if (item) model.unshift(item);
        assert.equal(queue.moveToFront(key), index >= 0);
      } else if (action < 22) {
        const item = removeAt(index);
        if (item) model.push(item);
        assert.equal(queue.moveToBack(key), index >= 0);
      } else if (action === 22) {
        queue.clear();
        model.length = 0;
      } else {
        assert.equal(queue.has(key), index >= 0);
        assert.equal(queue.get(key), model[index]?.[1]);
      }
      assert.equal(queue.size, model.length);
      assert.deepEqual(queue.peekFront(), model[0]);
      assert.deepEqual(queue.peekBack(), model.at(-1));
      assert.deepEqual([...queue], model);
      if (i % 997 === 0) {
        while (model.length) {
          assert.deepEqual(queue.popBack(), model.pop());
        }
        assert.equal(queue.size, 0);
        assert.equal(queue.popFront(), undefined);
      }
    }
  }
});
