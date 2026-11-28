import assert from "node:assert/strict";
import test from "node:test";
import { comparePlans, exampleTasks, readSavedPlan, reviewWindow } from "./planner.mjs";

const savedTasks = [
  { title: "Check service notice", details: "Vérifier l’entrée", minutes: 3, priority: 8, planned: false },
  { title: "Check service notice", minutes: 3, priority: 12, planned: true },
];
const savedPlan = { budgetMinutes: 3, strategy: "exact", plannedMinutes: 3, plannedPriority: 12, tasks: savedTasks };
const completedExample = exampleTasks.map((task, index) => index === 1 ? { ...task, actualMinutes: 10 } : task);

test("the sample changes when budget or strategy changes", () => {
  const full = comparePlans(exampleTasks, 18);
  assert.equal(full.exact.points, 25);
  assert.equal(full.exact.minutes, 17);
  assert.deepEqual(full.exact.tasks, exampleTasks.slice(1, 4));
  assert.equal(full.fifo.points, 23);
  assert.equal(full.fifo.minutes, 18);
  const tighter = comparePlans(exampleTasks, 13);
  assert.equal(tighter.exact.points, 19);
  assert.deepEqual(tighter.exact.tasks, exampleTasks.slice(1, 3));
  assert.equal(tighter.fifo.points, 18);
});

test("exact ties retain the earlier selection and a zero budget schedules nothing", () => {
  const notes = ["Earlier", "Later", "Zero"].map((title, index) => ({
    title, minutes: 3, priority: index === 2 ? 0 : 8,
  }));
  assert.deepEqual(comparePlans(notes, 3).exact.tasks, notes.slice(0, 1));
  assert.equal(comparePlans(notes.slice(2), 6).exact.tasks.length, 0);
  assert.equal(comparePlans(notes, 0).ratio.tasks.length, 0);
  assert.equal(comparePlans([], 20).exact.minutes, 0);
});

test("exact selection can improve on both fill heuristics", () => {
  const difficult = [[6, 14], [5, 11], [5, 11]].map(([minutes, priority], index) => ({
    title: `Review ${index + 1}`, minutes, priority,
  }));
  const result = comparePlans(difficult, 10);
  assert.equal(result.exact.points, 22);
  assert.equal(result.fifo.points, 14);
  assert.equal(result.ratio.points, 14);
});

test("invalid inputs cannot export a plan", () => {
  assert.throws(() => comparePlans(exampleTasks, 121), RangeError);
  assert.throws(() => comparePlans([{ title: "A", minutes: 0, priority: 1 }], 20), RangeError);
  assert.throws(() => comparePlans([{ title: " ", minutes: 5, priority: NaN }], 20), RangeError);
});

test("legacy exports replay without a version field and preserve details and row order", () => {
  const loaded = readSavedPlan(JSON.stringify(savedPlan));
  assert.equal(loaded.comparison, "matches");
  assert.deepEqual(loaded.tasks, savedTasks.map(({ planned, ...task }) => task));
  assert.equal(loaded.strategy, "exact");
  assert.equal(loaded.budgetMinutes, 3);
  assert.equal(readSavedPlan(JSON.stringify({
    ...savedPlan, strategy: "fifo", plannedPriority: 8,
    tasks: savedTasks.map(task => ({ ...task, planned: !task.planned })),
  })).comparison, "matches");
  assert.equal(readSavedPlan(JSON.stringify({
    ...savedPlan, budgetMinutes: 0, plannedMinutes: 0, plannedPriority: 0,
    tasks: savedTasks.map(task => ({ ...task, planned: false })),
  })).comparison, "matches");
});

test("saved totals and selected flags are independently checked", () => {
  const wrongTotals = readSavedPlan(JSON.stringify({ ...savedPlan, plannedPriority: 100 }));
  const wrongSelections = readSavedPlan(JSON.stringify({
    ...savedPlan, tasks: savedTasks.map(task => ({ ...task, planned: !task.planned })),
  }));
  assert.equal(wrongTotals.comparison, "differs");
  assert.equal(wrongSelections.comparison, "differs");
  assert.equal(comparePlans(wrongSelections.tasks, wrongSelections.budgetMinutes).exact.points, 12);
  const { plannedMinutes, ...partial } = savedPlan;
  assert.equal(readSavedPlan(JSON.stringify(partial)).comparison, "incomplete");
  assert.equal(readSavedPlan(JSON.stringify({ ...partial, plannedPriority: null })).comparison, "differs");
});

test("saved plan validation rejects invalid JSON, bad strategies and malformed task rows", () => {
  assert.throws(() => readSavedPlan("{ bad"), /JSON file/);
  for (const strategy of ["toString", ["exact"], null]) {
    assert.throws(() => readSavedPlan(JSON.stringify({ ...savedPlan, strategy })), /strategy/);
  }
  assert.throws(() => readSavedPlan(JSON.stringify({ ...savedPlan, budgetMinutes: "3" })), /budget/);
  for (const task of [null, { ...savedTasks[0], title: [] }, { ...savedTasks[0], details: [] }]) {
    assert.throws(() => readSavedPlan(JSON.stringify({ ...savedPlan, tasks: [task] })), /Saved task 1/);
  }
  assert.throws(() => readSavedPlan(JSON.stringify({ ...savedPlan, tasks: Array(61).fill(savedTasks[0]) })), /up to 60/);
});

test("elapsed review time reduces capacity and every strategy skips completed reviews", () => {
  const result = reviewWindow(completedExample, 18);
  assert.equal(result.spent, 10);
  assert.equal(result.remaining, 8);
  assert.equal(result.completedCount, 1);
  assert.equal(result.plans.exact.minutes, 8);
  assert.equal(result.plans.exact.points, 10);
  assert.deepEqual(result.plans.exact.tasks, [exampleTasks[0]]);
  for (const plan of Object.values(result.plans)) {
    assert.ok(plan.minutes <= 8);
    assert.ok(!plan.tasks.includes(completedExample[1]));
  }
  const withoutCompletion = [...completedExample];
  const { actualMinutes, ...restored } = withoutCompletion[1];
  assert.equal(actualMinutes, 10);
  withoutCompletion[1] = restored;
  assert.equal(restored.minutes, 7);
  assert.deepEqual(reviewWindow(withoutCompletion, 18).plans, comparePlans(exampleTasks, 18));
});

test("overspend leaves zero planning minutes and invalid actual durations are rejected", () => {
  const result = reviewWindow([
    { ...exampleTasks[0], actualMinutes: 6 }, { ...exampleTasks[1], actualMinutes: 14 }, ...exampleTasks.slice(2),
  ], 18);
  assert.equal(result.spent, 20);
  assert.equal(result.remaining, 0);
  assert.equal(result.completedCount, 2);
  for (const plan of Object.values(result.plans)) {
    assert.equal(plan.minutes, 0);
    assert.deepEqual(plan.tasks, []);
  }
  for (const actualMinutes of [0, -1, 2.5, "5", null, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => readSavedPlan(JSON.stringify({
      ...savedPlan, tasks: [{ ...savedTasks[0], actualMinutes }],
    })), /actual duration/i);
  }
  assert.throws(() => reviewWindow(completedExample, 121), RangeError);
});

test("reopening verifies saved elapsed totals and planned fields independently", () => {
  const saved = {
    budgetMinutes: 18, strategy: "exact", plannedMinutes: 8, plannedPriority: 10,
    actualMinutesSpent: 10, remainingMinutes: 8,
    tasks: completedExample.map((task, index) => ({ ...task, planned: index === 0 })),
  };
  const loaded = readSavedPlan(JSON.stringify(saved));
  assert.equal(loaded.comparison, "matches");
  assert.deepEqual(loaded.tasks, completedExample);
  assert.equal(readSavedPlan(JSON.stringify({ ...saved, actualMinutesSpent: 9 })).comparison, "differs");
  assert.equal(readSavedPlan(JSON.stringify({ ...saved, remainingMinutes: 9 })).comparison, "differs");
  const wrongFlags = saved.tasks.map((task, index) => index === 1 ? { ...task, planned: true } : task);
  assert.equal(readSavedPlan(JSON.stringify({ ...saved, tasks: wrongFlags })).comparison, "differs");
  const { remainingMinutes, ...partial } = saved;
  assert.equal(readSavedPlan(JSON.stringify(partial)).comparison, "incomplete");
});

test("exact selection matches exhaustive search for 150 small queues", () => {
  let seed = 20261127;
  const next = (range) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed % range;
  };
  for (let queue = 0; queue < 150; queue += 1) {
    const tasks = Array.from({ length: 9 }, (_, i) => ({ title: `Notice ${i + 1}`, minutes: 1 + next(11), priority: next(18) }));
    const budget = next(25);
    let best = 0;
    for (let mask = 0; mask < 1 << tasks.length; mask += 1) {
      const chosen = tasks.filter((_, i) => mask & (1 << i));
      const time = chosen.reduce((total, task) => total + task.minutes, 0);
      const value = chosen.reduce((total, task) => total + task.priority, 0);
      if (time <= budget) best = Math.max(best, value);
    }
    const plans = comparePlans(tasks, budget);
    assert.equal(plans.exact.points, best);
    for (const plan of Object.values(plans)) {
      assert.ok(plan.minutes <= budget);
      assert.ok(plan.points <= best);
      assert.equal(new Set(plan.tasks).size, plan.tasks.length);
    }
  }
});
