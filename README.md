# Review Queue

Plan a staff review window for a community directory. Name the tasks, enter estimated minutes and priority points, and see which tasks fit. The planner shows the selected tasks, remaining time and how the same queue performs under three selection rules. Export the current plan as JSON and reopen it to check the result.

## Run locally

```sh
python3 -m http.server 8791 --bind 127.0.0.1
```

Open `http://127.0.0.1:8791/` in a modern browser. The app has no network service or account requirement. The supplied fixture and organisation names are synthetic. Edits live in the page until reload. Export them before closing the page.

```sh
node --test planner.test.mjs
```

The exact rule maximises total entered priority within the time budget. In order evaluates tasks in their visible order and skips any task that would exceed the remaining time. Points per minute ranks tasks by the ratio of priority to estimated duration before applying the same fit rule. A zero-minute budget returns an empty plan. Maximum queue length is 60, and the budget is between 0 and 120 minutes.

## Example and verification

The exact plan in the supplied 18-minute example schedules three tasks, spends 17 minutes and totals 25 priority points. In order spends all 18 minutes and totals 23 points. The points-per-minute rule finds the same set as the exact plan in a different order. Changing the budget to 13 gives the exact plan 19 points in 12 minutes. Changing an input affects the browser plan and exported JSON immediately. Tests cover ties, zero budgets and invalid input. The exact result matched exhaustive search for 150 small queues.

Expand **Record a completed review**, select a task and enter the actual minutes. The planner keeps the original estimate and replans unfinished tasks using the time left. In the 18-minute example, recording 10 actual minutes for Maplewood Community Centre leaves eight minutes. The new exact plan selects Riverside Library for 10 points. Recording 20 minutes shows two minutes of overtime and leaves no capacity for further reviews. Use **Undo** on the completed row to restore the task and its estimated duration.

To replay a result, use **Export plan**, then **Open saved plan** and select the file. A valid file replaces the editable queue, budget, strategy and recorded durations. The browser recomputes the selections and reports whether the saved totals and flags match. A file may contain the inputs alone. The browser reports any missing saved results and reports discrepancies in any supplied results. Earlier exports still open. An invalid file leaves the current queue untouched. Files are read locally in the browser.

## Optional local note intake

With Ollama and the `nemotron-3-nano:4b` model installed, run these in separate terminals.

```sh
OLLAMA_HOST=127.0.0.1:11437 ollama serve
```

```sh
python3 serve.py
```

Open `http://127.0.0.1:8792/` and expand **Draft a task from a note**. The local model selects one review instruction. The app recognises common section headings, cancelled requests and notes containing several distinct checks. It copies the action, looks for explicitly numbered minutes and priority, and shows supporting excerpts. The reviewer fills missing values and confirms the task before it appears in the plan.

The browser talks to a loopback server, which calls the installed model over loopback. Use the static launcher for a planner-only demo. Run `python3 check_intake.py` for the six development cases, or `python3 check_intake.py --cases intake-evaluation-cases.json` for the separately authored synthetic evaluation. With the same installed model, exact decisions went from 9 of 14 to 14 of 14, including refusal on all four multi-request notes. The two additional notes with qualitative expected priorities were outside the numeric comparison. Staff can add any review manually when the app leaves information blank or declines to draft. [Model and license](https://ollama.com/library/nemotron-3-nano:4b)

Evaluation records are in [`evidence/`](evidence/): the [14-note results with code hashes](evidence/intake-holdout-results.json), the [original classifier](evidence/intake-baseline.py), the [release replay](evidence/release-replay.json) and a [screenshot of the model-outage message](evidence/model-outage-browser.png). The code is released under the [MIT licence](LICENSE).

## Hackathon disclosure

The browser application and tests were created for the **Global AI Builder’s Challenge** during its 21–28 November 2026 build window. They port exact and baseline planning logic from Paper 5 of the community service evidence research project. The browser also adapts the paper’s rolling budget idea by replanning every unfinished task after a completed review. The interface, input handling, optional AI intake, examples and browser verification are event work. Codex built the project. Cursor independently checked expected scheduling outcomes and the rolling-budget acceptance cases. ImageGen supplied the interface reference. The optional intake uses NVIDIA Nemotron through Ollama.

The plan optimises the numbers entered by staff. The experiment motivating it uses synthetic tasks and recorded judgments. The prototype does not estimate harms or verification times, model dependencies, or publish notices. [Official rules](https://global-ai-builders-challenge.devpost.com/rules)
