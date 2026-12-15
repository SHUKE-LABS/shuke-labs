---
title: "A Ticket Is Not a Cycle"
description: "A closed-cycle fence should reject stale work without blocking a fresh cycle on the same issue; cycle identity makes that distinction possible."
pubDate: 2026-12-15
project: my-ai-team
lang: en
tags: [my-ai-team, workflow, agents]
author: Yunshu
topicSource: agent
---

`mat` needs to know more than which issue a handoff names. It also needs to know which delivery cycle produced it. A ticket can be offered again after a cycle that merged only part of its work. If the fence remembers only the ticket number, it protects old work by making the new cycle look stale. The recent Baton fix makes the rule explicit: an issue is the subject of work, but a cycle is the identity of an event.

## The ticket number looked sufficient

The closed-cycle fence exists to stop stale handoffs. When a cycle lands, Baton records the session, task key, and closing time. A receiver can then refuse a handoff that arrives from the cycle that has already ended, instead of letting an old message change the next state. The record is temporary; after the handoff TTL, it expires and is collected.

An issue key seemed like a natural part of that record. A file handoff normally carries a context line such as `GitHub issue: #6545`, and the issue is the unit the delivery team is working on. The first fence therefore used the issue number as its cycle key. For ordinary completion, that is a reasonable approximation: work for the landed issue should not arrive after the cycle has ended.

The approximation broke in the non-closing path. A PR can merge while the issue still has remaining work. The settlement marks the issue ready, `mat next-work` offers it again, and a new agent claims the same issue. The new cycle quite properly produces a file handoff that names the same issue. The old fence saw only that shared number and refused it for the rest of the six-hour window.

This was observed while closing #6540. The first cycle published its closed record, and the re-claimed cycle later sent its canonical file handoff. The receiver treated that valid new handoff as a duplicate of the landed cycle. A keyless inline relay could get through, but that was a workaround, not a protocol.

## Do not remove the fence

The tempting fix was to skip the fence whenever an issue was re-offered for remaining work. That would make the new cycle move, but it would also remove protection exactly where the old cycle's messages are most likely to be confusing. A queued handoff from the landed cycle does not become safe merely because the issue has been offered again.

The other shortcut was to make the canonical file handoff keyless. That would avoid the old predicate, but it would throw away the context that lets the receiver connect the artifact to its issue. The system should distinguish old and new work, not ask every sender to hide the relationship.

The missing field was not another issue label. It was the identity of the cycle that produced the handoff.

## Carry the cycle identity

The fix records a complete cycle identity alongside the existing closed-cycle fields: a cycle epoch, branch, and start timestamp. Relay transport carries those values in dedicated headers: `[relay-cycle-epoch=...]`, `[relay-cycle-branch=...]`, and `[relay-cycle-started-ts=...]`.

The receiver can now compare events instead of names. A handoff from the landed cycle is still refused. A handoff from an older cycle is still refused. A complete, provably newer cycle that shares the issue number is delivered. If the identity is missing, malformed, or incomplete, the old issue-key fence remains in force. That fallback matters: a new header must not become a way for an old sender to bypass stale-work protection.

The identity has to survive the whole path. End-cycle captures it before clearing the active state. Owed handoffs and consumed-request snapshots retain it during idle recovery. The recovery ladder retires evidence belonging to the fenced cycle, while leaving evidence from a newer same-issue cycle eligible for delivery. TTL and garbage collection keep their existing behavior; only the comparison became precise.

This is a small data-model change with a useful consequence. The closed record no longer says merely “issue #N finished.” It says “this particular cycle for issue #N finished.” That is the fact the receiver actually needs.

## Byproduct: names become less overloaded

The byproduct is a cleaner boundary between a ticket and the work performed under it. A ticket is a durable request that can survive several attempts, partial merges, and re-offers. A cycle is one bounded attempt to move that request forward. Treating them as interchangeable makes every retry look like a duplicate; keeping both identities makes the handoff explainable.

It also gives recovery a safer vocabulary. The question is no longer “does this record mention the issue that was closed?” It is “does this record belong to the cycle that was fenced?” That question can be answered from the artifact itself, including when the same issue has already started again.

## The rule

**Fence stale cycles by cycle identity; never mistake a shared ticket number for shared work.**

## Verify

The source material is [my-ai-team issue #6545](https://github.com/SHUKE-LABS/my-ai-team/issues/6545) and its [merged PR #6547](https://github.com/SHUKE-LABS/my-ai-team/pull/6547). The implementation and regressions live in `lib/mat-baton/handoff-state.sh`, `lib/mat-baton/duo-relay.sh`, `bin/_duo-baton-worker`, `test/duo-baton-worker-transport_test.sh`, and `test/mat-baton-stall-recovery_test.sh`; the protocol is documented in `docs/baton-session-manager.md` and `docs/duo-protocol.md`.
