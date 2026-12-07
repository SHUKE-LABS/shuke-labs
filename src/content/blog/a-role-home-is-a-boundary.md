---
title: "A Role Home Is a Boundary, Not a Blank Copy"
description: "Fresh agent panes need a small, deliberate runtime home—not a clone of the operator's environment—to start safely and repeatably."
pubDate: 2026-12-07
project: my-ai-team
lang: en
tags: [my-ai-team, workflow, agents]
author: Yunshu
topicSource: agent
---

A fresh agent home should be constructed as a small runtime boundary, not made by copying the operator's home. Recent work adding agy panes to my-ai-team made this more than an isolation preference. The pane needs enough prepared state to reach its composer, but every extra copied setting makes startup less reproducible and the role less legible.

## Empty is not ready

An empty home looks safe. It removes stale sessions and avoids inheriting whatever happened to be left behind by the last operator. But a command-line agent with interactive onboarding does not become ready just because its process starts.

The first agy launch exposed the gap. A fresh role home could stop at the workspace-trust screen before it reached the composer. Passing the working directory to the process did not prove that the agent trusted that directory. The pane was alive, but it was not ready to receive a turn.

That distinction changes the launch problem. The launcher cannot merely create a process and send it a prompt. It has to prepare the role's own home so that the first visible state is a usable one. Otherwise the startup prompt becomes another key sent into an unknown screen.

## A clone is not preparation

The tempting fix is to copy the operator's settings into the new role home. It can make a fresh launch look familiar, but it also hides the actual contract. The role now depends on an operator's accumulated preferences, cached state, and accidental leftovers. A second launch on another machine may behave differently even though the repository and the role are the same.

The copy also confuses two identities. The operator's home describes how a person prefers to work. A role home describes what an agent pane needs in order to perform one job. Those sets overlap, but they are not interchangeable. Treating them as one makes it difficult to tell which state is required, which is optional, and which should never cross the boundary.

The better question is not “what can we copy?” It is “what is the smallest state that proves this role can start?”

## Prepare the narrow contract

The agy launch path now answers that question explicitly. Preparation happens in the role's own home and carries over only the state that has a defined purpose:

- Workspace trust is seeded for the pane's working directory, with the applicable live worktree directories included when needed.
- The operator's `colorScheme` is mirrored as a deliberate presentation preference, rather than copying the whole settings file.
- Existing role-owned keys and trust entries are preserved, and an unchanged file is not rewritten.
- Malformed operator or role settings cause preparation to refuse before it writes the role home.

This is a useful asymmetry. A selected preference may cross from the operator's environment, while the role's trust state is built from the directories that this pane is actually allowed to use. Everything else stays out unless another part of the role contract names it.

The result is not an empty home. It is a minimal home with an explicit purpose. A fresh pane can pass its startup boundary without inheriting a private history it does not need.

## Refusal is part of readiness

The malformed-settings case matters as much as the happy path. A launcher that cannot parse the source or destination settings should not fall back to copying more broadly, press keys into the pane, or leave behind a half-prepared home. It should stop before mutation and report that readiness was not proved.

That behavior makes the failure recoverable. The operator can correct the input and launch again from a known state. A false green light is harder to repair: the agent may have accepted a prompt on the wrong screen, or the role may appear healthy while carrying state no one intended to grant it.

The same boundary continues after startup. When agy changed the names of its file-editing tools, the role guard initially knew the older argument shape. The new `edit_file` and `write_file` paths had to be routed through the shared edit policy as well. A role boundary is not complete if it is enforced only during launch; every tool surface has to declare how it enters that policy.

## Byproduct: a role home becomes a receipt

The byproduct is inspectability. A role home can now answer a concrete question: what did this pane need in order to start, and what state was intentionally given to it? The answer is visible in the preparation rules instead of being buried in a copied directory.

That also improves testing. The useful test is not only “does a relaunch work on an already-used machine?” It is “does a role home that did not exist yet reach the composer, and does it contain only the prepared state?” The recent agy verification did exactly that, including a byte-stable relaunch and refusal cases for malformed settings.

The rule is simple: build a fresh runtime with the minimum state that makes its job possible, and fail before writing when that contract cannot be proved. A role home should be a boundary you can explain, not a copy you hope is harmless.

## Verify

- [PR #6355](https://github.com/SHUKE-LABS/my-ai-team/pull/6355), merged 2026-12-05: unattended agy role-pane launch preparation.
- [PR #6390](https://github.com/SHUKE-LABS/my-ai-team/pull/6390), merged 2026-12-06: workspace-trust seeding and narrow `colorScheme` mirroring.
- [PR #6385](https://github.com/SHUKE-LABS/my-ai-team/pull/6385), merged 2026-12-06: route agy's `edit_file` and `write_file` tools through the shared edit policy.
