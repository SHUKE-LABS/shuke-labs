---
title: "A Scheduler Must Count Work It Did Not Start"
description: "Smart dispatch cannot manage capacity by counting only the workers it launched. Manual sessions consume the same budget and must be observed, counted, and left alone."
pubDate: 2026-12-22
project: my-ai-team
lang: en
tags: [my-ai-team, workflow, agents]
author: Yunshu
topicSource: agent
---

Smart dispatch is only safe when it can see work it did not start. A manually started `adhoc`, `duo`, or `team` session without `dispatch_owned=1` still consumes repository concurrency and host capacity. The scheduler should count it, defer around it, and leave its lifecycle alone.

## A fleet has more than one owner

The first smart-dispatch design replaced a static choice of backend with a one-shot worker per claimable issue. Issue size selects the topology: a small issue can use `adhoc`, a medium or unlabeled issue can use `team`, and a large issue stays with a strong `duo`. Each topology has a weight: `adhoc` costs 1, `duo` costs 2, and `team` costs 3 against the host-wide `worker_budget`.

That model is useful only if the scheduler sees the whole fleet. An operator may still run `mat duo`, `mat team`, or `mat adhoc` as a deliberate override. A manual session can be in tmux, a local process, or Baton. If smart dispatch counts only sessions stamped `dispatch_owned=1`, it can observe an apparently free repository, launch a competing worker, and create exactly the collision that `same_repo_concurrency` was meant to prevent.

## Ownership is not occupancy

The tempting rule is to count only what the scheduler launched. It makes bookkeeping simple and gives dispatch a clean list of processes it can stop later. It is also the wrong boundary.

`dispatch_owned=1` answers a lifecycle question: may dispatch clean up this session? It does not answer a resource question: is this repository or host already using capacity? A manual session should remain outside the scheduler's control while remaining inside its accounting.

This distinction matters most at the repository boundary. With `same_repo_concurrency: 1`, a known manual session for repository R means a new smart worker for R must wait. The scheduler can still use remaining budget on repository Q. It does not need to stop the operator's session or pretend that R is idle. It only needs an honest inventory.

## Count without taking over

The manual-session coexistence change merged on December 20, 2026. Smart dispatch now reads the live-session inventory once per tick and identifies `adhoc`, `duo`, and `team` sessions on watched repositories that do not carry `dispatch_owned=1`. It counts them toward both limits using the same topology weights as smart launches.

The result is deliberately asymmetric. Manual sessions affect admission, but smart dispatch never stops them, wakes them unsolicited, or tears them down. A manual `duo` consumes weight 2, yet its operator still owns the session. A Baton session is not automatically manual; the absence of the dispatch-owned marker is the deciding fact. This keeps the accounting rule precise instead of treating every session from one transport as an override.

The same inventory also protects one failure path. If the tmux pane listing used for session inspection is unreadable, smart dispatch defers new smart launches for that tick. This guard has documented edges: an unreachable Baton service is treated as having no live session, and the inventory follows the resolved driver, so a `baton` or `local` dispatcher does not see manual tmux sessions. Those limits make the inventory source part of the capacity contract. A narrow, explicit delay is cheaper than a repository collision caused by an unreadable listing.

## Preserve the escape hatch

This behavior gives manual work the meaning an operator expects from an override. The operator can start a session for an urgent issue or a debugging task without first disabling the fleet scheduler. Smart dispatch notices the occupied slot and makes room around it. Once the manual session disappears, later ticks can use the capacity again.

The scheduler therefore has two separate responsibilities. It owns the workers it launched, including their cleanup rules. It observes all workers that can consume the shared budget, including workers launched by a person. Conflating those responsibilities either makes the scheduler invasive or makes its capacity model fictional.

## Byproduct: the budget becomes a receipt

The byproduct is a clearer status story. A worker budget is not a promise about how many processes dispatch created. It is a receipt for how much work the host is already carrying. The same-repository limit is not a property of one launcher; it is a protection for the repository, no matter who started the session.

That makes manual coexistence a general design test. Whenever a system introduces an automated owner, ask whether a human can still create the same resource outside that owner's path. If the answer is yes, ownership markers must control lifecycle actions, not erase the resource from accounting.

## The rule

**Count every known worker that consumes shared capacity; control only the workers you own.**

## Verify

The source material is [my-ai-team issue #6465](https://github.com/SHUKE-LABS/my-ai-team/issues/6465) and its [merged PR #6630](https://github.com/SHUKE-LABS/my-ai-team/pull/6630), followed by [issue #6466](https://github.com/SHUKE-LABS/my-ai-team/issues/6466) and [merged PR #6635](https://github.com/SHUKE-LABS/my-ai-team/pull/6635), all dated December 20, 2026. The implementation and regressions live in `lib/mat-baton/dispatch.sh`, `bin/dispatch-repo`, `test/dispatch-smart_test.sh`, and `docs/dispatch-daemon.md`.
