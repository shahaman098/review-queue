import { actualMinutesError, exampleTasks, maxBudget, maxTasks, maxTitleLength, readSavedPlan, reviewWindow, strategies, taskError } from "./planner.mjs";

const budget = document.querySelector("#budget");
const strategy = document.querySelector("#strategy");
const tasksBody = document.querySelector("#tasks");
const addButton = document.querySelector("#add");
const exportButton = document.querySelector("#export");
const openButton = document.querySelector("#open");
const savedFile = document.querySelector("#saved-file");
const fileStatus = document.querySelector("#file-status");
const error = document.querySelector("#error");
const used = document.querySelector("#used");
const meter = document.querySelector("#budget-meter");
const summary = document.querySelector("#summary");
const selected = document.querySelector("#selected");
const decision = document.querySelector("#decision");
const comparison = document.querySelector("#comparison");
const recorded = document.querySelector("#recorded");
const reviewForm = document.querySelector("#record-review");
const reviewTask = document.querySelector("#review-task");
const actualMinutes = document.querySelector("#actual-minutes");
const recordButton = document.querySelector("#record-time");
const recordStatus = document.querySelector("#record-status");

let tasks = [];
let badges = [];
let currentWindow;
let planRevision = 0;

function element(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function updateTasks() {
  badges = [];
  const rows = tasks.map((task, index) => {
    const row = document.createElement("tr");
    const names = document.createElement("td");
    const title = document.createElement("input");
    title.type = "text";
    title.required = true;
    title.className = "task-title";
    title.maxLength = maxTitleLength;
    title.value = task.title;
    const completed = task.actualMinutes !== undefined;
    title.disabled = completed;
    title.setAttribute("aria-label", `Task ${index + 1} name`);
    title.addEventListener("input", () => {
      task.title = title.value;
      const choice = [...reviewTask.options].find(option => option.value === String(index));
      if (choice) choice.textContent = reviewLabel(task, index);
      updatePlan();
    });
    names.append(title);
    if (task.details) names.append(element("span", "task-detail", task.details));

    const minutes = numberCell(task, index, "minutes", "Minutes", 1, maxBudget);
    const priority = numberCell(task, index, "priority", "Priority", 0, 100);
    const status = document.createElement("td");
    const badge = element("span", "badge");
    badges.push(badge);
    status.append(badge);

    const action = document.createElement("td");
    const edit = element("button", completed ? "undo-review" : "remove", completed ? "Undo" : "×");
    edit.type = "button";
    edit.setAttribute("aria-label", completed ? `Undo completion for task ${index + 1}` : `Remove task ${index + 1}`);
    edit.addEventListener("click", () => {
      if (completed) {
        delete task.actualMinutes;
      } else {
        tasks.splice(index, 1);
      }
      updateTasks();
      if (completed) recordStatus.textContent = "Review returned to the queue.";
      const nextRow = tasksBody.rows[Math.min(index, tasks.length - 1)];
      (nextRow?.querySelector(".task-title:not(:disabled)") ?? addButton).focus();
    });
    action.append(edit);
    row.append(names, minutes, priority, status, action);
    return row;
  });
  tasksBody.replaceChildren(...rows);
  reviewTask.replaceChildren(...tasks.flatMap((task, index) => {
    if (task.actualMinutes !== undefined) return [];
    const option = element("option", "", reviewLabel(task, index));
    option.value = String(index);
    return [option];
  }));
  actualMinutes.value = "";
  recordStatus.textContent = "";
  addButton.disabled = tasks.length >= maxTasks;
  document.querySelector("#empty").hidden = tasks.length > 0;
  updatePlan();
}

function reviewLabel(task, index) {
  return task.title.trim() ? `${index + 1}. ${task.title.trim()}` : `Task ${index + 1}`;
}

function numberCell(task, index, field, label, min, max) {
  const cell = element("td", "measure");
  cell.dataset.label = label;
  const input = element("input", "task-number");
  Object.assign(input, { type: "number", min, max, step: 1, required: true });
  input.value = Number.isFinite(task[field]) ? task[field] : "";
  input.disabled = task.actualMinutes !== undefined;
  input.setAttribute("aria-label", `${label} for task ${index + 1}`);
  input.addEventListener("input", () => {
    task[field] = input.valueAsNumber;
    updatePlan();
  });
  cell.append(input);
  return cell;
}

function updatePlan() {
  planRevision += 1;
  fileStatus.textContent = "";
  fileStatus.hidden = true;
  const cap = budget.valueAsNumber;
  const invalid = tasks.findIndex(taskError);
  let message = "";
  if (!Number.isInteger(cap) || cap < 0 || cap > maxBudget) {
    message = `Enter a whole time budget from 0 to ${maxBudget} minutes.`;
  } else if (invalid >= 0) {
    message = `Task ${invalid + 1}. ${taskError(tasks[invalid])}`;
  }
  error.textContent = message;
  error.hidden = !message;
  currentWindow = message ? null : reviewWindow(tasks, cap);
  const plan = currentWindow?.plans[strategy.value];
  const readyToRecord = Boolean(plan && reviewTask.options.length);
  reviewTask.disabled = actualMinutes.disabled = recordButton.disabled = !readyToRecord;
  exportButton.disabled = !plan || !tasks.length;
  for (const [index, badge] of badges.entries()) {
    const task = tasks[index];
    const planned = plan?.tasks.includes(task);
    const completed = task.actualMinutes !== undefined;
    badge.textContent = completed ? `Done · ${task.actualMinutes} min` : plan ? (planned ? "Planned" : "Deferred") : "Pending";
    badge.classList.toggle("planned", Boolean(planned));
    badge.classList.toggle("completed", completed);
  }
  const remaining = currentWindow?.remaining ?? 0;
  used.textContent = plan ? `${plan.minutes} / ${remaining} min` : "—";
  meter.max = Math.max(remaining, 1);
  meter.value = plan?.minutes ?? 0;
  summary.textContent = plan
    ? `${plan.tasks.length} selected · ${plan.points} priority points`
    : "Correct the highlighted data to see the plan.";
  const lines = (plan?.tasks ?? []).map(task => {
    const item = element("li", "", task.title.trim());
    item.append(element("small", "", ` · ${task.minutes} min · ${task.priority} pts`));
    return item;
  });
  selected.replaceChildren(...lines);
  decision.textContent = plan ? describe(plan, currentWindow) : "";
  const spent = currentWindow?.spent ?? 0;
  recorded.hidden = !spent;
  recorded.textContent = spent ? `${currentWindow.completedCount} completed · ${spent} min recorded` : "";
  if (spent > cap) recorded.textContent += ` · ${spent - cap} min over budget`;
  comparison.replaceChildren(...(currentWindow ? comparisonRows(currentWindow.plans) : []));
}

function describe(plan, window) {
  if (!tasks.length) return "Add a review task to compare different plans.";
  if (tasks.length === window.completedCount) return "All reviews are complete.";
  const left = tasks.length - window.completedCount - plan.tasks.length;
  const free = window.remaining - plan.minutes;
  if (!left) return `All tasks are planned. ${free} min remain available.`;
  return `${left} deferred · ${free} min unallocated. Change the budget or strategy to compare alternatives.`;
}

function comparisonRows(plans) {
  const best = Math.max(plans.exact.points, 1);
  return ["fifo", "ratio", "exact"].map(key => {
    const row = element("div", "comparison-row");
    const scale = document.createElement("progress");
    scale.max = best;
    scale.value = plans[key].points;
    scale.setAttribute("aria-label", `${strategies[key]} priority points`);
    row.append(element("span", "", strategies[key]), scale, element("strong", "", `${plans[key].points} pts`));
    return row;
  });
}

function loadExample() {
  tasks = exampleTasks.map(task => ({ ...task }));
  budget.value = 18;
  strategy.value = "exact";
  updateTasks();
}

function exportPlan() {
  if (!currentWindow) return;
  const plan = currentWindow.plans[strategy.value];
  const data = {
    budgetMinutes: budget.valueAsNumber,
    strategy: strategy.value,
    plannedMinutes: plan.minutes,
    plannedPriority: plan.points,
    tasks: tasks.map(task => ({ ...task, title: task.title.trim(), planned: plan.tasks.includes(task) })),
  };
  if (currentWindow.completedCount) {
    data.actualMinutesSpent = currentWindow.spent;
    data.remainingMinutes = currentWindow.remaining;
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }));
  const link = document.createElement("a");
  link.setAttribute("download", "review-plan.json");
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openSavedPlan() {
  const file = savedFile.files[0];
  savedFile.value = "";
  if (!file) return;
  const revision = planRevision;
  openButton.disabled = true;
  let message;
  try {
    if (file.size > 128 * 1024) throw new Error("Choose a saved plan up to 128 KB.");
    const text = await file.text().catch(() => {
      throw new Error("The saved file could not be read.");
    });
    const saved = readSavedPlan(text);
    if (revision !== planRevision) throw new Error("The queue changed while the file opened. Open it again to replace the current queue.");
    tasks = saved.tasks;
    budget.value = saved.budgetMinutes;
    strategy.value = saved.strategy;
    updateTasks();
    const results = {
      matches: "The recalculated result matches.",
      differs: "The recalculated result differs from the saved totals or selections.",
      incomplete: "The plan was recalculated. The file omits some saved totals or selections.",
    };
    message = `Saved plan reopened. ${results[saved.comparison]}`;
  } catch (error) {
    message = error.message;
  } finally {
    openButton.disabled = false;
    fileStatus.hidden = false;
    fileStatus.textContent = message;
  }
}

reviewForm.addEventListener("submit", event => {
  event.preventDefault();
  const task = tasks[reviewTask.value];
  if (!currentWindow || !task || task.actualMinutes !== undefined) return;
  const minutes = actualMinutes.valueAsNumber;
  const problem = actualMinutesError(minutes);
  if (problem) {
    recordStatus.textContent = problem;
    actualMinutes.focus();
    return;
  }
  task.actualMinutes = minutes;
  updateTasks();
  recordStatus.textContent = `Recorded ${minutes} min for ${task.title.trim()}.`;
  const focus = reviewTask.disabled ? reviewForm.parentElement.querySelector("summary") : reviewTask;
  focus.focus();
});

async function enableIntake() {
  const panel = document.querySelector("#note-intake");
  const response = await fetch("./", { method: "HEAD" }).catch(() => null);
  if (response?.headers.get("X-Review-Queue-Intake") !== "local") return;
  panel.hidden = false;
  const note = document.querySelector("#staff-note");
  const draftButton = document.querySelector("#draft-note");
  const status = document.querySelector("#draft-status");
  const form = document.querySelector("#review-draft");
  const title = document.querySelector("#draft-title");
  title.maxLength = maxTitleLength;
  const minutes = document.querySelector("#draft-minutes");
  const priority = document.querySelector("#draft-priority");
  const evidence = document.querySelector("#draft-evidence");

  draftButton.addEventListener("click", async () => {
    form.hidden = true;
    if (!note.value.trim()) {
      status.textContent = "Enter a staff note.";
      note.focus();
      return;
    }
    draftButton.disabled = true;
    const submittedNote = note.value;
    status.textContent = "Reading the note with the local model…";
    try {
      const result = await fetch("./api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: submittedNote }),
      });
      const draft = await result.json();
      if (!result.ok) {
        status.textContent = draft.error || "Could not draft a task.";
        return;
      }
      if (submittedNote !== note.value) {
        status.textContent = "The note changed. Draft it again to review the current version.";
        return;
      }
      title.value = draft.title;
      minutes.value = draft.minutes ?? "";
      priority.value = draft.priority ?? "";
      evidence.textContent = [
        draft.minutesSource ? `Minutes from “${draft.minutesSource}”` : "Enter a review duration.",
        draft.prioritySource ? `Priority from “${draft.prioritySource}”` : "Enter a priority.",
      ].join(" · ");
      status.textContent = "Check the draft before adding it.";
      form.hidden = false;
      title.focus();
    } catch {
      status.textContent = "The local intake is unavailable. Add the task manually.";
    } finally {
      draftButton.disabled = false;
    }
  });
  note.addEventListener("input", () => {
    form.hidden = true;
    status.textContent = "";
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const task = { title: title.value.trim(), minutes: minutes.valueAsNumber, priority: priority.valueAsNumber };
    const problem = taskError(task);
    if (tasks.length >= maxTasks || problem) {
      status.textContent = problem || `The queue can hold ${maxTasks} tasks.`;
      return;
    }
    tasks.push(task);
    updateTasks();
    form.hidden = true;
    status.textContent = "Reviewed task added.";
    tasksBody.lastElementChild.querySelector(".task-title").focus();
  });
}

budget.addEventListener("input", updatePlan);
strategy.addEventListener("change", updatePlan);
addButton.addEventListener("click", () => {
  tasks.push({ title: "New notice", minutes: 5, priority: 5 });
  updateTasks();
  const title = tasksBody.lastElementChild.querySelector(".task-title");
  title.focus();
  title.select();
});
document.querySelector("#example").addEventListener("click", loadExample);
exportButton.addEventListener("click", exportPlan);
openButton.addEventListener("click", () => savedFile.click());
savedFile.addEventListener("change", openSavedPlan);
loadExample();
enableIntake();
