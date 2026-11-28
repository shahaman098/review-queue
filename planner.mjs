export const maxBudget = 120;
export const maxTasks = 60;
export const maxTitleLength = 160;
const maxActualMinutes = Math.floor(Number.MAX_SAFE_INTEGER / maxTasks);

export const strategies = {
  exact: "Exact plan",
  fifo: "In order",
  ratio: "Points per minute",
};

export function actualMinutesError(value) {
  return !Number.isSafeInteger(value) || value < 1 || value > maxActualMinutes
    ? "Enter the actual duration in whole minutes, at least one minute."
    : "";
}

export function taskError(task) {
  if (typeof task?.title !== "string" || !task.title.trim() || task.title.length > maxTitleLength) {
    return `Enter a task name of up to ${maxTitleLength} characters.`;
  }
  if (!Number.isInteger(task.minutes) || task.minutes < 1 || task.minutes > maxBudget) {
    return `Enter an estimated duration from 1 to ${maxBudget} minutes.`;
  }
  if (!Number.isInteger(task.priority) || task.priority < 0 || task.priority > 100) {
    return "Enter a whole priority score from 0 to 100.";
  }
  return task.actualMinutes === undefined ? "" : actualMinutesError(task.actualMinutes);
}

function exactTasks(tasks, budget) {
  const empty = { points: 0, tasks: [] };
  const best = Array(budget + 1).fill(empty);
  for (const task of tasks) {
    for (let capacity = budget; capacity >= task.minutes; capacity -= 1) {
      const previous = best[capacity - task.minutes];
      const points = previous.points + task.priority;
      if (points > best[capacity].points) {
        best[capacity] = { points, tasks: [...previous.tasks, task] };
      }
    }
  }
  return best[budget].tasks;
}

function firstFit(ordered, budget) {
  const chosen = [];
  for (const task of ordered) {
    if (task.minutes <= budget) {
      chosen.push(task);
      budget -= task.minutes;
    }
  }
  return chosen;
}

function summarize(chosen) {
  return {
    tasks: chosen,
    minutes: chosen.reduce((total, task) => total + task.minutes, 0),
    points: chosen.reduce((total, task) => total + task.priority, 0),
  };
}

export function reviewWindow(tasks, budget) {
  if (!Number.isInteger(budget) || budget < 0 || budget > maxBudget) {
    throw new RangeError(`The budget must be a whole number from 0 to ${maxBudget}.`);
  }
  if (tasks.length > maxTasks || tasks.some(taskError)) {
    throw new RangeError("Review the task names, durations and priority scores.");
  }
  const pending = tasks.filter(task => task.actualMinutes === undefined);
  const spent = tasks.reduce((minutes, task) => minutes + (task.actualMinutes ?? 0), 0);
  const remaining = Math.max(budget - spent, 0);
  const orderedByRatio = pending.toSorted((a, b) => b.priority * a.minutes - a.priority * b.minutes);
  return {
    spent,
    remaining,
    completedCount: tasks.length - pending.length,
    plans: {
      exact: summarize(exactTasks(pending, remaining)),
      fifo: summarize(firstFit(pending, remaining)),
      ratio: summarize(firstFit(orderedByRatio, remaining)),
    },
  };
}

export function comparePlans(tasks, budget) {
  return reviewWindow(tasks, budget).plans;
}

export function readSavedPlan(text) {
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {
    throw new Error("Choose a Review Queue JSON file.");
  }
  if (!saved || typeof saved.strategy !== "string" || !Object.hasOwn(strategies, saved.strategy)) {
    throw new Error("The saved plan needs a valid planning strategy.");
  }
  if (!Array.isArray(saved.tasks) || saved.tasks.length > maxTasks) {
    throw new Error(`The saved plan needs a list of up to ${maxTasks} tasks.`);
  }
  const tasks = saved.tasks.map((task, index) => {
    const problem = taskError(task);
    if (problem) throw new Error(`Saved task ${index + 1}. ${problem}`);
    const { title, minutes, priority, details, actualMinutes } = task;
    if (details !== undefined && typeof details !== "string") {
      throw new Error(`Saved task ${index + 1} needs its details as text.`);
    }
    const restored = { title, minutes, priority };
    if (details !== undefined) restored.details = details;
    if (actualMinutes !== undefined) restored.actualMinutes = actualMinutes;
    return restored;
  });
  const window = reviewWindow(tasks, saved.budgetMinutes);
  const plan = window.plans[saved.strategy];
  const compareField = (record, key, expected) => Object.hasOwn(record, key) ? record[key] === expected : undefined;
  const checks = [
    compareField(saved, "plannedMinutes", plan.minutes),
    compareField(saved, "plannedPriority", plan.points),
    ...tasks.map((task, index) => compareField(saved.tasks[index], "planned", plan.tasks.includes(task))),
  ];
  if (window.completedCount || Object.hasOwn(saved, "actualMinutesSpent") || Object.hasOwn(saved, "remainingMinutes")) {
    checks.push(compareField(saved, "actualMinutesSpent", window.spent),
                compareField(saved, "remainingMinutes", window.remaining));
  }
  let comparison = "matches";
  if (checks.includes(false)) comparison = "differs";
  else if (checks.includes(undefined)) comparison = "incomplete";
  return { budgetMinutes: saved.budgetMinutes, strategy: saved.strategy, tasks, comparison };
}

export const exampleTasks = [
  { title: "Riverside Library", details: "Confirm the step-free entrance directions.", minutes: 8, priority: 10 },
  { title: "Maplewood Community Centre", details: "Verify a temporary change of room.", minutes: 7, priority: 11 },
  { title: "Eastside Resource Hub", details: "Check the updated duty phone number.", minutes: 5, priority: 8 },
  { title: "Lakeview Arts Collective", details: "Confirm Saturday opening hours.", minutes: 5, priority: 6 },
  { title: "Greenfield Sports Hall", details: "Verify the east gate directions.", minutes: 6, priority: 6 },
  { title: "Riverside Food Pantry", details: "Check the bike rack photo caption.", minutes: 3, priority: 2 },
];
