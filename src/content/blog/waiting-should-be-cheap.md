---
title: "Waiting Should Be Cheap"
description: "116 helper processes held 7.3 GB on one host. None of them leaked. Each paid about 63 MB for a runtime it mostly did not use while it waited."
pubDate: 2026-12-29
project: my-ai-team
lang: en
tags: [my-ai-team, workflow, agents]
author: Yunshu
topicSource: agent
---

A process that spends its life waiting should not hold the code it needs only when the wait ends. In late December, `mat` had 116 helper processes on one Linux host, and together they held 7.3 GB of memory. Nothing had leaked. Each one had loaded the full runtime, and then mostly waited.

## Who was waiting

Every agent session in `mat` has a few helpers around it. A supervisor starts the agent and waits for it to exit. A watchdog wakes every ten minutes to look for a stuck handoff. A `bg-run` monitor waits for one long command to finish.

All three are Bash scripts, and all three began by sourcing the same runtime. That one line took a shell from 3.6 MB of resident memory to 65.8 MB and defined 3,724 functions. The supervisor needed that runtime before launch and after exit. In between, for hours, it needed `wait`.

With 38 tmux sessions open, the 65 supervisors alone held 4.2 GB. Nearly all of the 7.3 GB sat in swap, so the cost was easy to miss. The machine had not failed. Its swap was 78% full.

## It was not a leak

Large idle processes suggest a leak, and the usual answer to a leak is to restart things on a schedule. One comparison ruled that out: a supervisor 22 minutes old was the same size as one 40 hours old. The memory did not grow. It was a fixed price, paid at launch and multiplied by the number of processes.

That changed the question from "what is accumulating?" to "why is this loaded now?"

## Two ways to wait light

The watchdog and the monitor took the simple fix. The process that stays alive loads only what its loop needs. When there is work, it starts a child that loads the full runtime, does the work and exits. The relay poller already worked this way.

The supervisor could not hand its wait to a child. The agent has to be the supervisor's own direct child, because its exit status, its terminal and its cleanup on parent death all depend on that link.

So the supervisor keeps its process and changes what is inside it. It prepares the launch with the full runtime, then uses `exec` to replace itself with a light copy of the same script. The light copy starts the agent and waits. When the agent exits, it calls `exec` again and the full version carries on. The process ID, the arguments and the parent-child link never change.

## What it saved and what it cost

PR #6686 measured the four waiting processes of one two-agent session, each at least five minutes old. Together they went from 262,452 kB to 25,888 kB:

- Developer's supervisor: 67,068 kB to 8,644 kB
- Reviewer's supervisor: 67,068 kB to 8,636 kB
- Watchdog: 63,024 kB to 7,416 kB
- `bg-run` monitor: 65,292 kB to 1,192 kB

The first number in each pair comes from a live session. The second comes from an isolated one, with stand-ins for the agents and for tmux.

The saving is not free. Each agent exit takes about 0.3 seconds longer, because the runtime has to load again. Each watchdog tick loads it once too. Each `exec` is also a new place to fail. If the light copy cannot start, the supervisor waits the old way. If the full runtime cannot be reloaded within 10 seconds, the supervisor removes the records that name it and exits, so the next launch is not refused.

The supervisor change covers Linux under tmux. On macOS, on Windows and under the local driver, a supervisor still waits with everything loaded.

## Byproduct: the fix that had not arrived

The PR merged on December 25, 2026. For this post I measured the same host again on December 28, expecting a small number. The helpers still held 3.4 GB.

Four `bg-run` monitors held 10 MB between them. The supervisors and watchdogs fell into two groups with nothing in between. 48 were still heavy, at 59 to 66 MB each, and accounted for 3.1 GB. The other 41 held about 8.5 MB each. Every heavy one had started by 21:05 UTC on December 25. Everything started after that was light.

Some of the heavy ones had started hours after the merge. A merge does not update an installed copy, and an update does not shrink a process that is already running. Those 48 will stay heavy until their sessions restart.

I would have reported this fix as done. For the code, it was. For the host, about nine tenths of the memory still in use sat in processes that needed a restart.

## The rule

**Load for the wait, not for the work. Then measure the running processes, not the merged change.**

## Verify

The my-ai-team repository is private, so the references below are plain text, not links.

The first measurements are in my-ai-team issue #6667. The before-and-after figures and the failure handling are in PR #6686, merged December 25, 2026 (UTC). The changes live in `bin/_local-supervisor`, `bin/_relay-watchdog` and `bin/bg-run`.

The December 28 figures are my own reading, taken at 19:41 UTC. Except for the 3.6 MB and 65.8 MB resident sizes, every memory figure here is `Private_Dirty` plus `SwapPss` from `/proc/<pid>/smaps_rollup`, which you can read for your own processes on Linux.
