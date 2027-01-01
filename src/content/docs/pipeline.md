---
title: "Pipeline and agents"
description: "One YAML file says who does the work, what checks it and where a person decides."
source: "https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md"
---

## Pipeline config

The pipeline is config as code: one YAML file, `chart/forge/pipeline.yaml`, says who does the work
(`agents`: title, description, `system_prompt`, optional `model`, `effort` and `skills`), what they can install
(`skills`), what tells an agent its role in a run (`briefs`: `work`, `rework`, `check` and `advise`, and
`station`, the template of a run's system prompt), what a run of each station is asked to do (`tasks`), what
runs at each station (`stations`: a `work` agent, its `checks` and its `advisors`, and `off` for
the ones switched off), where a person decides (`gates`) and which path
each risk level takes (`risks`). `system_prompt`, `content`, the briefs and the tasks are block scalars, so a change to one
sentence is one changed line in a pull request. Every key and name is lowercase snake_case, apart
from the risk levels `R0` to `R3` and the free-text `title`.

- **Read only.** Forge has no route that writes it. A change is a pull request to the file and a
  rollout. An admin can save another model and effort for an agent, which forge keeps in its database
  (see [Models and effort](#models-and-effort)).
- **Loaded at boot.** Forge reads the file at `PIPELINE_CONFIG_PATH` once, validates it and keeps
  it in memory. When the file is missing, is not YAML or breaks a rule, forge logs every problem
  and exits with code 1. The shape is checked first (unknown `version` or field, station keys,
  titles, snake_case names, models, effort levels, `max_attempts` and `max_rounds` from 1 to 5, the five
  briefs, a task for each of the four stations), then the texts and the names (an empty brief, task, system prompt or skill content, a placeholder forge does not fill in that text, a skill over 64 KB, a station naming an agent
  that is not defined or naming one twice, `off` naming an agent that is not one of the station's
  checks or advisors, an agent listing a skill that is not defined, a risk listing a gate that is
  not defined, a risk listing `ui_check` while the build task has no `ui_changes`), so a file with problems of both kinds reports them in two starts. Last, forge
  builds each station's system prompt, which is the same for every ticket: one over 200 KB fails
  the start with the station named, so a prompt too long never fails inside a pod.
- **Deployed as a ConfigMap.** The chart renders the file into a ConfigMap and mounts it at
  `/etc/forge/pipeline.yaml`; a checksum annotation restarts the pods when it changes. The image
  holds no copy. `pipeline.existingConfigMap` mounts your own ConfigMap instead (see
  [Deploying with Helm](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#deploying-with-helm)). Locally, `./loadEnv.sh local` points
  `PIPELINE_CONFIG_PATH` at the file in the repo.
- **Served resolved.** `GET /v1/pipeline` answers the loaded pipeline in its resolved form: the
  four stations in order, each agent whole (its system prompt, its skills, the `model` and `effort` its
  next run gets when they are set, with `model_from` and `effort_from`, and `enabled` on a check or an advisor), the gates as a list, `version`, `briefs`,
  `tasks`, `risks` and `defaults` as in the file, and `config`, the sha256 of the file.
- **Briefs and placeholders.** A brief tells an agent its place in the run: `work` for the
  station's worker, `check` for each check, `advise` for each advisor. The worker also gets
  `rework` when a check can send work back: the station has a check on and more than one round
  (so not review, whose `max_rounds` is 1, nor deploy, which has no checks). Forge writes no
  sentence of what an agent reads: it only fills placeholders, and each text takes its own:

  | Text                                                            | Placeholders forge fills there                                  |
  | --------------------------------------------------------------- | --------------------------------------------------------------- |
  | An agent's `system_prompt`; `work`, `rework`, `check`, `advise` | The run's: `{station}`, `{max_rounds}`, `{check_count}`         |
  | `briefs.station`                                                | The run's, and `{worker}`, `{checks}`, `{advisors}`, `{skills}` |
  | A task's `task`                                                 | The ticket's                                                    |
  | A task's `changes`                                              | The ticket's, and `{comments}`                                  |
  | The build task's `ui_changes`                                   | `{comments}`                                                    |
  | A task's `conflicts`                                            | `{conflicts}`                                                   |

  `{check_count}` counts the checks that are on. Forge refuses to start on any other `{name}` in
  a text, so a run gets finished texts. Filling is one pass: a placeholder inside a filled value
  (a description containing `{title}`) stays as literal text. Skills are not filled.

- **A run's system prompt.** `system_prompt` is `briefs.station`, the one template of every
  station, filled from the ticket's copy for the run's station. It holds no ticket text, so it is
  the same for every ticket at that station. Its four blocks are the only thing forge assembles:

  ```
  {worker}     <worker skills="…">
               <the work agent's system_prompt>

               <the work brief>

               <the rework brief>
               </worker>

  {checks}     <check name="…" model="…" effort="…" skills="…">
               <its system_prompt>

               <the check brief>
               </check>

  {advisors}   <advisor name="…" model="…" effort="…" skills="…">
               <its system_prompt>

               <the advise brief>
               </advisor>

  {skills}     <skill name="…">
               <content>
               </skill>
  ```

  `{checks}` and `{advisors}` hold one block per agent that is on, a blank line between them, and
  nothing when none is on, so the template has to read well for a station without them. After
  filling, a run of three or more newlines becomes one blank line and the end is trimmed, so an
  empty block leaves no gap and the prompt does not end in blank lines (the same goes for such a
  run inside an agent's own text). `{skills}`
  holds each skill those agents name, once, in name order. A block's tag names the skills its
  agent uses, and has no `skills` when it uses none. A check's or an advisor's tag also names
  the model and the effort it runs on, after its name, when it has them; the
  worker's tag does not, since they are the answer's `model` and `effort`. The worker starts each check and advisor as
  its own subagent and hands it its block, as the template tells it to; the rounds are the
  worker's to keep, not forge's. Headings inside an agent's own text are left as they are: the
  blocks, not the heading levels, mark where a part starts and ends.

- **A run's task.** `tasks` has one entry per station (`plan`, `build`, `review`, `deploy`), each
  with a `task` and an optional `changes`, `ui_changes`, `conflicts` and `failed_checks`. `task` in the answer is the entry's `task`, filled from
  the ticket as it is when the instructions are asked for, so a retry after an edit sees the edit:

  | Placeholder      | Filled with                                                                       |
  | ---------------- | --------------------------------------------------------------------------------- |
  | `{key}`          | The ticket's key, e.g. `GM-042`                                                   |
  | `{title}`        | As stored                                                                         |
  | `{description}`  | As stored                                                                         |
  | `{dod}`          | One `- ` line per item                                                            |
  | `{tags}`         | Comma-separated                                                                   |
  | `{type}`         | As stored                                                                         |
  | `{priority}`     | As stored                                                                         |
  | `{risk}`         | The level only, e.g. `R1`; `R3` when unset, as the pipeline counts it             |
  | `{repositories}` | One `owner/name` per line                                                         |
  | `{plan}`         | The content of the ticket's latest artifact of type `plan`, the last one attached |

  The values go in as plain text, with nothing around them: the task is the message where the
  agent expects the ticket. An empty text or list fills in as `(none)`, and so does `{plan}` for a
  ticket with no plan artifact. Forge reads the plan once per instructions
  request.

  The entry's `changes` follows its `task`, after a blank line, once a person decided the
  station's gate `changes_requested`: `plan_approval` for plan, `code_review` for build and for
  review, none for deploy. So planning again is the plan task with the comments, and a fix is the
  build task with the comments. `{comments}` is one item per such decision, oldest first, every
  one of them: its comment, or `(no comment)` when it is blank, then when it was decided, not by whom: the agent does not need to know. A
  comment of several lines stays one item: its later lines are indented by two spaces:

  ```
  - Split the migration into two steps (2026-12-16T09:30:00.000Z)
  ```

  For the plan task, the [plan comments](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#plan-comments) sent with a decision follow in its item, by
  line, each with the heading it is under and its quote. `(on an earlier version)` marks one whose lines
  are not those of the plan in this task:

  ```
  - (no comment) (2026-12-29T10:00:00.000Z)
    - Lines 12-14 · Data model (on an earlier version), quoting:
      > Add a column `sent`
      > and backfill it
      Split this into two migrations
  ```

  A build run then gets the entry's `ui_changes` once a person asked for changes at
  [Check the UI](#check-the-ui). Its `{comments}` has the same items, but only the decisions since the last
  approved `ui_check`: an approved round is settled. A review run does not get them.

  After that come the entry's `conflicts` while an unmerged pull request of the ticket
  conflicts with its base branch (see [Merge conflicts](#merge-conflicts)), and last its
  `failed_checks` while one has failed checks. `{conflicts}` is one item per pull request:

  ```
  - grey-mother/forge#12: conflicts with its base branch main
  ```

  The default plan task names no repositories: the plan agent finds them and sets the ticket's
  `repositories` with its report's `result.repositories`, which the build task lists. The default build task has the plan under
  `## Plan`, and the plan's `changes` has the earlier plan under `## The earlier plan`, so a
  revision sees what it changes. The review task has no plan: it reviews the pull requests
  against the ticket. A ticket stamped before `{plan_url}` was removed keeps it in its
  pipeline copy, where it stays as written. Every ticket starts at plan, whatever its risk: the
  build needs the plan's repositories. A copy stamped while `R0` still had `skip: [plan]` keeps
  that line, and forge ignores it. A build or a review run of a ticket with no plan artifact
  still gets its task, and forge logs a warning. A task is not capped, since every comment is sent: forge logs a warning
  for one over 200 KB and still answers. It also logs one when a plan task has no `changes`, so the sent
  plan comments did not reach the agent.

- **A run's model and effort** are looked up when its instructions are read, not in the ticket's copy
  (see [Models and effort](#models-and-effort)). The chart's pipeline sets
  `defaults.model` to `claude-opus-5-6` and `defaults.effort` to `medium`, so without a saved setting every run gets both.

- **Stamped on every ticket.** A new ticket stores the resolved pipeline (the `tickets.pipeline`
  column) and answers `pipeline: { id, config, version }`: the ticket's pipeline id, and the
  sha256 (`config`) and schema version of the file the copy came from. From then on its gates, retries and
  its runs' instructions come from that copy: a later rollout does not change a ticket
  in flight. A ticket that waited in the backlog is stamped again when a person starts it, so it runs on
  the pipeline loaded then, not on the one it was saved under. When that one has no approval gates for the
  ticket's risk and the old copy did, starting it needs the permission `risks:ungate`. A task of an epic keeps
  its copy, as its plan was approved under it. The exception is the model and effort of each agent, which are today's: a release that
  changes `defaults.model` or `defaults.effort`, or a setting an admin saves, also changes the next run of a ticket in flight. Every ticket has its copy (the column is `NOT NULL`).
- **Not used yet.** The `deploy` station's `promoter` is loaded and validated, and no run starts it.
  Forge itself reads the gates `plan_approval`, `ui_check` and `code_review`, and `max_attempts`.

## Models and effort

An admin can save which model, and which effort, each worker, check and advisor runs on, with
`PUT /v1/pipeline/agents/:name/settings`. The next run of any ticket uses it, also of one that exists
already.

- **The order,** for the model and the effort apart: what an admin saved (the `model_settings` table),
  the agent's own `model` or `effort` in the loaded `pipeline.yaml`, its `defaults`, none.
  `GET /v1/pipeline` answers the result, and `model_from` and `effort_from` say `agent` (saved, or the
  agent's own in the file) or `default`. An agent of an old ticket that the loaded pipeline no longer has
  keeps the model of the ticket's copy, unless one is saved for it.
- **Saving.** A field left out keeps its saved value, and `null` clears it. A model must be in
  `GET /v1/models`, and the effort one that the resulting model supports: `400` names what it can be. A
  model cannot be checked before forge got a first list, which is `503`; an effort alone can be saved and
  anything cleared without the gateway.
- **An effort the model does not support** is left out of the run, and never fails it: a default for
  every agent, say, or one saved alone before the agent's model changed. A model and an effort saved together
  were checked as a pair and are sent as they are.
- **The list of models** is the LLM gateway's: `GET {LLM_BASE_URL}/models` with `LLM_API_KEY`, the ids
  with `claude` in them. A new model shows up by itself. It serves runs on a Claude plan too. Forge asks
  only when `GET /v1/models` is read or a setting is saved, keeps the answer for a minute in each pod, and requests
  at the same time share one call. When the gateway does not answer, the last good list stays,
  `metadata.available` is false and `metadata.error` says why. Starting forge, `GET /v1/pipeline` and a
  run's instructions never call it.
- **Without a gateway** (`LLM_BASE_URL` set but empty) the list is `Models.BUILT_IN` in
  `src/helpers/constants.ts`, with `metadata.source` `builtin` and no `fetched`. A setting is checked against it.
  Add a new model there by hand.
- **Effort levels** come from `Models.EFFORTS` in `src/helpers/constants.ts`, a table by model family, so a
  new model of a family needs no change. Levels that the gateway declares for a model
  (`capabilities.effort`, as Anthropic's Models API does; LiteLLM does not) win over it. A name no row
  knows takes no effort:

  | Models                                                           | Effort levels                           |
  | ---------------------------------------------------------------- | --------------------------------------- |
  | Opus 4.7 and later, Sonnet 5 and later, Haiku 5.5, Fable, Mythos | `low`, `medium`, `high`, `xhigh`, `max` |
  | Opus 4.6, Sonnet 4.6                                             | `low`, `medium`, `high`, `max`          |
  | Opus 4.5                                                         | `low`, `medium`, `high`                 |
  | Sonnet 4.5, Haiku 4.5 and older models                           | none                                    |

  Checked in December 2026 against Anthropic's
  [effort page](https://platform.claude.com/docs/en/build-with-claude/effort) and the `claude-api` skill of
  [anthropics/skills](https://github.com/anthropics/skills).

## Waiting for checks

A build run that succeeds does not request the review yet: the ticket stays `in_progress` at
`build`, with no open run, until the checks (CI) of its pull requests finish. Every check counts,
required or not, and forge does not look at what one does: a pull request is green or it is not.

- **Ready first.** The agent opens drafts, and a repo may skip checks on a draft. So the first sweep
  marks the drafts the App opened ready for review, which may notify reviewers, and the next one
  reads the checks.
- **Reading them.** Each sweep reads the last commit's check runs and commit statuses from GitHub,
  from `CHECKS_GRACE` ms after the build ended. When a check ran more than once, its latest run
  counts, unless that one was skipped. A run cancelled for a newer one of its workflow does not count.
  `SUCCESS`, `NEUTRAL` and `SKIPPED` pass; anything else that finished fails. Forge waits
  until the checks of every pull request finished. A workflow run that is queued has not finished,
  and one that ended without a job (an invalid workflow file) failed.
- **Green, or no checks:** the review is requested, unless a person has to
  [check the UI](#check-the-ui) first. An `R0` ticket with a pull request that has no
  checks, or only skipped ones, opens a `code_review` gate after its review, where it would have merged.
- **Failed:** a build run is requested, a fix run on the same pull requests. Its `task` ends with
  the build entry's `failed_checks`: each failed check and its link. After `CHECKS_MAX_ROUNDS` such
  runs in a row the ticket waits at a `code_review` gate, `R0` too. So does a ticket whose pipeline
  copy has no `failed_checks` wording, at once. The count starts again when the ticket changes
  station and when the checks pass, so the rounds a person asks for at `ui_check` take none of them.
- **Not finished** `CHECKS_TIMEOUT` ms after the build ended: a `code_review` gate, `R0` too. While
  GitHub cannot be read forge keeps waiting, up to the same limit; it never takes that for a pull
  request without checks.
- **Closed on GitHub meanwhile:** a `code_review` gate, `R0` too. One merged there is recorded, and
  forge waits for the others (see [Merged by hand](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#merging-and-the-github-hook)).
- **Before a merge** forge reads them again, only for the pull requests the approval was for. When one
  of those has a failed or unfinished check, cannot be read, was closed, is a draft again (forge marks
  it ready), or has no checks where it had some before, or [conflicts](#merge-conflicts) with its base
  branch, none is merged and its `merge_error` says why. A commit pushed after that read makes GitHub refuse the merge. Forge cannot override a red check: a person merges on GitHub.
- **On the ticket.** Each of `pull_requests` has `checks`: a `status` (`pending`, `passed`, `failed`
  or `none`) and the `failed` ones, each with a `name` and a `url`.

The GitHub App needs Checks, Commit statuses and Actions read for this. Without them every read fails,
and each build waits `CHECKS_TIMEOUT` for a person: add them before upgrading.

## Check the UI

When the checks of a build pass, or there are none, a ticket with screenshots waits at a `ui_check` gate
before its review. It stays at `build`, `waiting`. Screenshots are the artifacts of type `image` with an
`image` (`screen`, `size` and `stage`), which the build run reports.

- **When it opens.** The ticket's own pipeline copy lists `ui_check` for its risk (`R1` to `R3` in the
  chart's), it has a screenshot, and a person did not approve the screenshots yet: no `ui_check` was
  decided, the last one was not approved, or a screenshot was saved after that approval. So it opens
  again after every build that changes were requested of, also when that build saved no new screenshots.
  `R0`, a ticket without screenshots and one stamped before the gate existed go straight to review.
- **Approved:** the review is requested.
- **Changes requested:** a build run on the same pull requests, with the comment in its `task` through
  `ui_changes`. The comment is required (`400` when it is missing or blank). The board writes one block per
  screenshot, `### <screen>, <size>` and the text below it, and the rest under `### Anything else`. Forge
  stores it as text and does not parse it.
- **Rejected:** the ticket is cancelled and its unmerged pull requests the App opened are closed.
- **Not opened** when the checks failed for the last time, did not finish or a pull request was closed:
  those go to `code_review`, as before.
- **It does not guard the merge.** A risk that lists only `ui_check` counts as one without a gate for the
  permission `risks:ungate`, since the gate opens only with screenshots.

The board must know the gate before forge opens one: deploy a forge-ui with Check the UI first. Before a
rollback to a forge without it, decide the open `ui_check` gates.

## Review rounds

When forge's reviewer asks for changes, forge starts a build run that fixes them, at every risk, and
nobody is asked. Checks and a new review follow, and the ticket goes on as usual once every pull request
is approved. One gate can open in between: when the fix saves new screenshots, `R1` to `R3` wait at
[`ui_check`](#check-the-ui) before the new review.

- **What is a round.** One build run that forge started because the review before it asked for changes. A
  retry of that run, a run that fixes its checks and a run that fixes a [conflict](#merge-conflicts) are not
  rounds.
- **The limit.** After `REVIEW_MAX_ROUNDS` rounds a review that still asks for changes opens a
  `code_review` gate, `R0` too, and `show_ticket` names the pull requests it refuses. With `0` the first such
  review opens it.
- **What starts the count again.** Only a person who asks for changes at a `code_review` gate, in forge
  or on GitHub. An approval whose merge then fails does not.
- **What goes to a person at once.** A review that gives a pull request a `comment`, or leaves out one that
  is not merged: forge cannot tell what to fix, so it opens the gate, also when the review asks for changes on
  another. A pull request the review lists twice gets its worst verdict, and `comment` is worse than
  `approve` but not than `request_changes`.
- **At that gate** forge starts no run by itself, not for a conflict either: the `merge_error` names the
  conflict, and the run a person asks for gets it.
- **Cost.** A round is a build run and a review run like any other: they count against the ticket's cap,
  which may open a `budget` gate first, and the monthly limit. A round held there counts once it starts.

**When you upgrade,** a ticket that already waits at `review` with no gate stays there. Start it, and its
`code_review` gate opens. The setting is read when a review ends, so a new value also applies to tickets
under way.

## Merge conflicts

While a ticket waits at a `code_review` gate, its base branch moves on. When GitHub then says that an
unmerged pull request conflicts with its base branch, forge starts a run that fixes it. The sweep that
reads the reviews reads this with them, so it costs no extra request.

- **The run.** Forge closes the gate as `changes_requested`, decided by `forge`, with the comment
  `Merge conflict: grey-mother/forge#12 conflicts with its base branch main`, and requests a build run on
  the same pull requests. Its `task` has the build entry's `conflicts`, which names only those that
  conflict and tells the agent to merge the base branch and push. Checks, review and a new gate
  follow. An approval of the old commit does not count for the new one.
- **After a failed merge too.** A merge that a conflict stops opens a `code_review` gate, `R0` too, and
  the next sweep starts the run from there. When forge knows of a conflict before it merges, it merges
  none of the ticket's pull requests.
- **What goes first.** Changes a person requested on GitHub that no run got yet decide the gate, and
  that one run gets the conflict too. A conflict goes before an approval on GitHub, as that commit
  cannot merge. A decision in forge or a merge on GitHub at the same moment holds.
- **What starts nothing.** While GitHub does not know yet, forge asks again at the next sweep. A pull
  request that is blocked, behind its base, not reviewed or whose checks run is not a conflict. Nor does
  forge start a run while one of the pull requests is closed or cannot be read.
- **The limit.** After `CONFLICTS_MAX_ROUNDS` such runs in a row the gate stays open and the
  `merge_error` says so. A decision of a person at a `code_review` gate starts the count again; a conflict
  that was fixed and came back without one counts too. The gate also stays open, and the `merge_error`
  only names the conflict, when the setting is `0`, when the ticket's pipeline copy has no `conflicts`
  wording, and at a gate that opened before the review (checks that failed or never finished) or after a
  [review that did not approve](#review-rounds), until a person approves it.
- **Cost.** It is a build run like any other: it counts against the ticket's cap, which may open a
  `budget` gate first, and the monthly limit.

**When you upgrade,** a ticket started before keeps its pipeline copy, without the wording: its
conflicts wait for a person. Add `tasks.build.conflicts` to a pipeline file of your own
(`pipeline.existingConfigMap`), or new tickets wait too. An older forge refuses a file that has it, so
roll the file back with the image. An agent that merges changes to `.github/workflows/` can only push
them when the GitHub App may write workflows.

## Epics

A plan may propose 2 to 6 tasks (`result.parts`). Such a plan waits at its `plan_approval` gate on every risk
level, `R0` too, as a person chooses how it is built:

- **The choice.** `PATCH /v1/gates/:id` with `status: approved` needs `split`. `false` builds the ticket as one,
  as a plan without tasks. `true` makes one ticket per task and the ticket becomes their epic. The choice is not
  kept on the gate.
- **A refused `split`** is a `400` that saves nothing: it is missing for a plan with tasks, or it is sent for a
  plan without tasks, with another decision, or at another kind of gate, `false` too.
- **What a task gets.** From the plan: its title, description, `dod` (its `done` items), repositories, what it
  waits for and `start_by_hand`. From the epic: creator, organization, origin, type, risk, tags, priority,
  project and its copy of the pipeline. Its description starts by saying which task of the plan to build. It
  has the epic's latest plan and its other artifacts attached, but no older plan. All tasks are made in the
  transaction of the decision, or none.
- **Starting.** A task starts at `build`, also when a person starts it, and never has a plan run. Forge starts
  one when all it waits for is `done`, unless the epic is paused, cancelled or the task is `start_by_hand`. Only
  `done` counts: a task at a `ui_check`, in a fix for its review, or with one of two pull requests merged holds
  back those behind it.
- **When.** Right after the split, after a task ends, when the pause is taken away, and at every sweep, which
  covers a start that failed or was cut short. The epic's row is locked first, so two tasks that end together
  start the next one once.
- **A task that failed or stopped** keeps the epic open until a person tries it again or cancels it. A task
  behind a cancelled one never starts by itself: start it with `start_anyway`, or cancel it.
- **The end.** The epic is done when all its tasks are done or cancelled and one at least is done, and cancelled
  when all are cancelled, also while it is paused. Cancelling the epic stops further starts; its running tasks go
  on. Each task has its own cap (`BUDGET_TICKET_CAP_USD`).
- **Deleted.** The tasks of a deleted epic are ordinary tickets. When all tasks of an open epic are deleted,
  nothing ends it: a person cancels it.

## Budget

`GET /v1/budget` answers the spend of the current UTC calendar month against the limits in
`BUDGET_MONTHLY_USD` and `BUDGET_TICKET_CAP_USD`. The runner controller reads it before it starts a
run, and waits while `allowed` is false.

```json
{
  "month": "2026-12",
  "spent_usd": 503.25,
  "allowed": false,
  "monthly_usd": 500,
  "remaining_usd": 0
}
```

- **Spend.** `spent_usd` sums `runs.cost_usd` of the runs whose `finished` falls in the month, from
  its first millisecond (UTC) up to, not including, the next month's. The runs of deleted tickets
  count too: their rows stay.
- **Limits.** Both settings are optional; a limit that is not set is left out of the body, and
  `remaining_usd` with the monthly one. `allowed` is false only when `BUDGET_MONTHLY_USD` is set and
  `spent_usd` has reached it, so with no limits it is always true. `remaining_usd` is
  `monthly_usd - spent_usd`, never below 0. A limit of `0` allows nothing. `BUDGET_TICKET_CAP_USD`
  holds one ticket's runs at a `budget` gate (below), not the month's.
- **AI plans.** A run its creator's [AI plan](/docs/access/#ai-plans) pays for spends no budget: it adds nothing to
  `spent_usd`, starts on a ticket at its cap, and is not held in a month over its limit. A retry
  on LiteLLM counts as any other run.
- **Soft limit.** A run's cost is known only once it ends, so runs already going can take the month
  past its limit. This is accepted.
- **The ticket cap.** With `BUDGET_TICKET_CAP_USD` set, a move that would start a run (the next
  station, a retry, a gate approval that starts one) checks the ticket's `cost_usd` first. Once it
  has reached the ticket's cap, the ticket waits at a new `budget` gate at the station of the run it
  holds, and no run is requested. The cap is the higher of `tickets.cost_cap_usd` (null until a
  `budget` gate is approved) and `BUDGET_TICKET_CAP_USD`. So raising the setting lifts the caps
  approved under a lower one, and lowering it never lowers a cap already approved. Raising it does
  not close a `budget` gate already open: that one still needs a person's approval.
  - Approving the gate requests the held run and sets `cost_cap_usd` to the ticket's spend then plus
    `BUDGET_TICKET_CAP_USD`, so the ticket gets one more cap's worth of spend. It is kept at most
    999999.999999, the column's largest value.
  - Like every gate, only a signed-in approver or admin decides it.
  - Rejecting it cancels the ticket like a person's cancel: its unmerged pull requests are closed,
    and it is a `409` once one of them is merged.
  - `changes_requested` is a `400`: there is nothing for an agent to change.
  - Merges and cancels are never held: forge's own merge, a pull request merged on GitHub (which
    also closes an open `budget` gate as approved, by `github:<login>`) and a person's cancel.
  - The cap is checked after the fact, so a ticket can go over it by one run. A run that reports no
    cost counts as 0. Unset, nothing is held.
- **Headers.** `X-Request-Id` is required (`400` without it); no session and no `X-User-Id`, like the run routes.
- **Network.** With `networkPolicy.enabled`, `networkPolicy.controller` lets the runner controller
  reach `GET /v1/budget` by default (see [NetworkPolicy](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#networkpolicy)). Real authentication is
  GM-050.
- **The sweep holds requested runs.** While `allowed` is false the controller holds their
  `station.requested` messages on purpose, so the timeout sweep does not fail runs still
  `requested`: failing them would strand their tickets and later start Jobs for ended runs.
  `running` runs still time out, and so do requested runs on an AI plan, which the controller does
  not hold. Once the month has room again, a requested run's timeout counts
  from then: with `BUDGET_MONTHLY_USD` set, requested runs are not timed out until
  `RUN_REQUESTED_TIMEOUT` has passed since the later of the month's start and the pod's start. Room
  comes back at the month's rollover or when the limit is raised, which is a rollout, so this needs no
  stored state. The pod's start is each pod's own: the floor covers a raised limit only because a
  rollout restarts every pod, and a pod that has not restarted still times requested runs out from
  the month's start. The cost: each month start, and each pod restart while there is room, holds
  requested runs for up to one `RUN_REQUESTED_TIMEOUT`.
- **A failed read.** When the sweep cannot read the spend it logs the error and holds requested
  runs, as the controller waits when it gets no answer; running runs and merges are swept as usual.
  With no monthly limit the sweep reads nothing and nothing changes.
- **Rollout.** Older pods still fail held runs, so set a limit only once every pod runs this version.
- **Unblocking a month.** Raise `BUDGET_MONTHLY_USD`; don't unset it. Without a limit there is no
  restart floor, so the first sweep on the new pods fails every held requested run older than
  `RUN_REQUESTED_TIMEOUT`.
