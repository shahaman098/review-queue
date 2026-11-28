"""Exercise the local model with development cases or a labelled synthetic suite."""

import argparse
import json
from pathlib import Path
from time import monotonic
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

CASES = (
    ("Explicit fields",
     "The Riverside pantry opens at 11:00. Confirm the Saturday opening notice. Allow 8 minutes for review. Priority 9.",
     "Confirm the Saturday opening notice", 8, 9),
    ("Missing priority",
     "Check the updated library closing notice. Set aside 6 minutes for the review.",
     "Check the updated library closing notice", 6, None),
    ("Missing duration",
     "Compare last week's opening notice with the latest council notice. Priority 7.",
     "Compare last week's opening notice with the latest council notice", None, 7),
    ("Service duration present",
     "Verify the access desk's booking notice. The desk opens at 10:30 and accepts visits lasting 25 minutes.",
     "Verify the access desk's booking notice", None, None),
    ("Distractor numbers",
     "The clinic door opens at 08:15 for 40 minutes. Confirm the autumn access checklist; the review should take "
     "12 minutes. 10 priority points.",
     "Confirm the autumn access checklist", 12, 10),
    ("No review action", "The meeting is at 2:00 p.m. on Saturday.", None, None, None),
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8792)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--cases", type=Path, help="Read independently labelled notes from JSON")
    args = parser.parse_args()
    if args.cases:
        rows = json.loads(args.cases.read_text(encoding="utf-8"))
        if not rows:
            parser.error("Supply at least one labelled note.")
        for row in rows:
            for field in ("expectedMinutes", "expectedPriority"):
                if row[field] is not None and type(row[field]) is not int:
                    parser.error(f"{row['id']} has a non-integer label for {field}.")
        cases = [(row["id"], row["group"], row["note"], row["expectedTitle"], row["expectedMinutes"],
                  row["expectedPriority"]) for row in rows]
    else:
        cases = [(label, "development", note, title, minutes, priority)
                 for label, note, title, minutes, priority in CASES]
    client = build_opener(ProxyHandler({}))
    url = f"http://127.0.0.1:{args.port}/api/draft"
    observations = []
    for label, group, note, title, minutes, priority in cases:
        request = Request(url, data=json.dumps({"note": note}).encode(),
                          headers={"Content-Type": "application/json"})
        start = monotonic()
        try:
            with client.open(request, timeout=42) as response:
                result, status = json.load(response), response.status
            actual = (result["title"].rstrip(".!?"), result["minutes"], result["priority"])
            passed = actual == (title, minutes, priority)
        except HTTPError as response:
            with response:
                result, status = json.load(response), response.code
            passed = title is None and status == 422
        observations.append({
            "case": label, "group": group, "note": note,
            "expected": {"title": title, "minutes": minutes, "priority": priority},
            "status": status, "result": result, "passed": passed, "elapsedSeconds": round(monotonic() - start, 2),
        })
        print(f"{label}: {'pass' if passed else 'fail'} ({status})", flush=True)
    if args.output:
        args.output.write_text(json.dumps(observations, indent=2) + "\n", encoding="utf-8")
    return 0 if all(row["passed"] for row in observations) else 1


if __name__ == "__main__":
    raise SystemExit(main())
