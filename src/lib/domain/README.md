# The domain — six rules, what shows, and the boundary they read through

Everything under `src/lib/domain/` is pure ([projections.ts](projections.ts) is the read model — sessions, entries, the switches, the calendar — and [week.ts](week.ts) the rules over it): no I/O, `now` is always an argument — and so is the zone `tz` wherever a rule
or a phrase needs a calendar day ([day.ts](day.ts)) — and the only other input is
the event stream read through the upcaster. A screen never
re-derives a rule; it calls the function named here. [WALKTHROUGH.md](../../../WALKTHROUGH.md)
§2 is the long version; this page is the contract the v3 UI rebuild was held to.

## owed — `weekProgress(events, plan, cycle, now, tz)` in [week.ts](week.ts)

A practice owes what its weekly target says minus what the trailing seven days
hold. The count is by **discipline**, not by plan or routine (`countedBy`): yoga
done under a retired plan is still yoga, and cycles that pool (the gym and the
floor are strength) keep one count between them — the target is their shares
added up, and either's session pays it. A goal rewrites the target before this
runs (`composePlan` in [plan.ts](plan.ts)), so "3 a week" is whatever the person
last asked for. Seven days trailing, not a calendar week, so the strip
under Today and the sentence in the Ledger always agree. A class — a routine the
plan names but never writes, the yoga class at a studio — counts the same way,
by the discipline it was stamped with. One session can pay two weeks: a day (in
`tz`) with yoga and no stretch counts as that day's **stretch** too (once a day,
never the other way). The week's tally still counts it as one session, and takes
the saved stretch off what is asked.

## deal — `queue(events, plan, now, tz)` in [week.ts](week.ts)

One candidate per cycle of the composed plan, ranked by a single number whose
bands cannot touch: **owed** (a target above zero) beats everything; then the
**shortfall** under that target; then **staleness** in whole cadences since the
cycle last counted a session (never done counts as four); then **minutes**,
shorter first; then plan order. Today shows the first on its card and every practice
under it (`dealByGroup`: one row per week paid, headed by its best candidate, in this
order). No discipline is privileged — a lift rises because it is owed. In a pool
only the **turn** carries what is owed; the other way to pay the same week is
dealt too, still marked due, and never above anything owed. A cycle that names
a **class** (`class` on the cycle — yoga's is the studio) deals it the same way:
the class is the turn, the cycle's next routine is dealt behind it, and that class
never turns the cycle. A cycle may also list a class among its routines (cardio's
boxing), and that one takes its turn like any of them. Each candidate carries its one-line reason (`whyLine`), the week it pays (`week`) and whether it
is its pool's turn.

## next — `nextInCycle(events, plan, cycle)` in [week.ts](week.ts)

A cycle's position is never stored. It is the routine after the last one of this
cycle you **finished** (`turnedBy`: finished, this plan, a routine on its list).
Do B twice and the pointer sits after B; a removed session does not turn it; a
session in progress does not either. A floor session counts toward strength but
does not turn the gym's A/B, nor a gym session the floor's.

## level — `roundsFor(events, plan, routine)` in [week.ts](week.ts)

A circuit (a routine with `levels`) is dealt rounds, not sets. They are the
level after its last **finished** session: every exercise at its count in every
round (`roundsDone`) → the next level up (`nextRounds`), never past the top;
anything short or skipped → the same level; never done → Level I. Derived, never
stored — but the session stamps the rounds it was dealt (`rounds` on
`SessionStarted`), so a session in progress keeps them, and the step list walks
them round by round. The deal carries the rounds on the workout and says the
level first in its line.

## load — `suggest(history, exercise, now)` in [progression.ts](progression.ts)

Set by set. For a loaded lift (`progress.of === 'size'`): a set that hit the top
of the range last time takes the next real rack size (`racks.ts`) this time, and a
set below it keeps its weight and is offered one rep more, up to the top; a set
that missed the bottom twice inside a fortnight at the same load backs off one
size (`adjust`); more than fourteen days away brings every set back one size,
floored at the programme's start (`reentry`). Holds climb by their `inc` when the
bell rang and stop at the ceiling; ladders take the next rung when every set was
at the top; a stretch, a yoga hold and the run do not progress. `historyFor` in
[projections.ts](projections.ts) is the seam that feeds it, newest first, the
session in progress left out. `nextSet` is the same rule inside a session.

## split — `turnOf(events, plan, cycle, now)` in [week.ts](week.ts), over `FLOOR` in [plans.ts](plans.ts)

Strength is two cycles in one pool: the programme's gym routines and the floor
(one short routine at home, `standsInFor: 'lift'`; the screens call it home). A strength goal says
how many sessions a week and how many of them are on the floor; `composePlan`
makes the floor's share its target and the gym's the rest. The **turn** goes to
the cycle furthest behind its own share this week — level, to the one done
longer ago, then plan order — and a share of none never has it: at 0 on the
floor the floor is a fallback one tap away, at all of them the gym is. The pool
follows the lift's switch and is never switched itself.

## shown — `tuckedAway(events, plan, now)` in [week.ts](week.ts)

A routine or class marked `rare` is kept off Today's list until a session of it is
**finished**, and for `RECENT_DAYS` (eight weeks) after that; then it is off again.
Derived, never stored. It hides an option, never a debt: what is owed, dealt and
counted does not read it. A `retired` one is a name for old sessions and is never
offered at all.

## The boundary

Every row is read through [upcast.ts](upcast.ts) and nowhere else. Its header
carries the dated counts that back each case; a case leaves only when a fresh
count says zero. That file is the one that must never be simplified.

## The freeze

[snapshot.test.ts](snapshot.test.ts) builds a full stream in every stored shape the
upcaster reads — retired names, rows without a mode or a discipline, a load of 0,
a plan chosen, a snapshot of preferences — folds it through every projection above
at a fixed `now` and zone, on a machine set to another, and compares the JSON to the committed
[`__snapshots__/`](__snapshots__/). A change to any rule fails it. When the change
is meant, `pnpm test -- -u` rewrites the file and the diff is the review.
