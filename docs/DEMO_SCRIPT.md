# Podwise Demo Script (3–5 minutes)

**Purpose:** DataStraw assessment demo walkthrough. Use only working, verified features. Do not claim unsupported capabilities (e.g., time-aware hourly scheduling, minimum-rest enforcement, production deployment) unless implemented and verified.

## Prep (before recording)
- Run app locally or on verified Preview deployment with seeded demo data.
- Log in as a manager/admin account (do not show secrets).
- Have two scenarios ready: single-resource understaffing and multi-resource covered case.
- Clear browser console noise where possible; avoid showing sensitive env/log data.

## 0:00–0:30 — Introduction
- "Podwise is a workforce roster management system for operations teams managing employees across Brands, Processes, and Pods."
- Problem: generate reliable rosters, maintain staffing coverage, and detect conflicts clearly when constraints or availability change.
- State design principle: "A roster with an honest staffing shortage is better than an apparently complete but invalid roster."

## 0:30–1:15 — Brands, Processes, and Operating Setup
- Open Brands/Brand detail.
- Show a Brand with multiple Processes and configured staffing/working rules.
- Explain: Process eligibility is separate from Pod membership; eligibility is different from availability; availability is different from actual allocation.
- If showing operating schedules, be precise: day-level operating rules/coverage are enforced by the scheduler; start/end times may be stored in configuration but time-aware/hourly engine enforcement should only be claimed if verified.

## 1:15–2:15 — Employees, Pods, Availability
- Open Employees/Employee profile: show status, brand/process assignments, pod membership, availability/leave/weekly off/comp-off.
- Open Pods: show Pod belongs to one Brand, lead, members.
- Mention single-primary-pod rule is enforced by application logic (and note DB constraint status honestly if asked).

## 2:15–3:15 — Roster Generation and Coverage
- Open Rosters and generate/select a roster period.
- Show assignments, coverage/conflicts, and status.
- Explain deterministic engine: checks active status, brand/process assignment, working calendar/holiday, weekly off, approved leave, comp-off, date unavailability, same-day double-booking, and coverage minimums.
- Show conflict details: date, brand/process, reason, required/available counts, suggestions.
- Show that unresolved conflicts make roster INVALID/needs review rather than silently "complete".

## 3:15–4:00 — Unavailability / Conflict Handling
- Demonstrate single-resource scenario: make key employee unavailable (or run preset scenario).
- Show affected processes, staffing gap, why no replacement available, and unresolved requirements.
- Show manual correction/override flow: manager can override only with explicit reason; action is audited. Do not claim silent auto-fix.

## 4:00–4:45 — Scenarios and Conclusion
- Open Scenarios/What-if: run baseline vs scenario comparison.
- Show delta in conflicts/coverage/assignments and explain isolation from live data.
- If persisting scenario as draft, show it creates explicit draft roster (no silent live mutation).
- Close with trade-offs: deterministic explainable scheduling, server-side validation, auditability; note known limitations and next improvements.

## Recording checklist
- [ ] No secrets, credentials, or private env values visible.
- [ ] Use synthetic/demo data only.
- [ ] Show real UI behavior, not mockups.
- [ ] If a feature fails or is unsupported, state it plainly.
- [ ] Keep to 3–5 minutes.