---
title: "A Status Line Should Be a Receipt"
description: "An agent status line should render the state its process supplies, not create hidden network work to discover it. The recent agy integration makes that boundary concrete."
pubDate: 2026-12-08
project: my-ai-team
lang: en
tags: [my-ai-team, workflow, agents]
author: Yunshu
topicSource: agent
---

A status line is part of an agent pane's readiness boundary. It should show the state already supplied by the running process, not start hidden work to discover more state. The recent agy integration in my-ai-team made this rule concrete: context, effort, and quota arrive on the status-line input, so the renderer can format them without turning every refresh into another service call.

## A live pane can still be uninformative

A fresh role pane can start successfully and still leave its operator without the information needed to use it. Before the agy work, the role home provisioned its hooks but did not configure the managed `statusLine` in `.gemini/antigravity-cli/settings.json`. The process could be running while its context window, reasoning effort, and quota remained invisible.

That is more than a cosmetic omission. A pane that accepts input but hides the limit that will stop it is only partially ready. The status-line contract already had a useful input shape: model, working directory, session, and context-window data. Agy adds its own native details, including `.model.effort` and `.quota`. The missing piece was not another source of truth. It was a renderer that understood the source the process was already providing.

## Polling turns display into work

The tempting fix is to make the status line run `agy usage --json` whenever it needs to display quota. That looks convenient because the display would always have a way to ask for fresh data. It also makes a high-frequency presentation path depend on a command, credentials, latency, and a remote service.

The display can now be slow for a reason unrelated to the pane. A quota service can be unavailable while the agent itself is fine. Repeated refreshes can create unnecessary traffic. Worse, the status line may show a different moment from the payload that the agent just handed it. A supposedly passive line has become a small, invisible worker.

For agy, the contract is narrower and easier to test: quota comes from `.quota` on stdin. The status line orders the buckets, chooses labels, clamps and rounds utilization, and formats reset times. It does not fetch quota. This is an agy property, not a claim that every backend's status-line path is network-free; the existing Claude, gateway, and z.ai paths retain their own quota behavior.

## Provision the boundary with the role

The contract also has to survive a fresh role home. `lib/mat-core/backends/agy.sh` now provisions a managed `statusLine` entry in `.gemini/antigravity-cli/settings.json`. The write is a locked JSON merge: unrelated native keys such as `trustedWorkspaces` remain intact, an already-current file is left alone, and malformed or non-object JSON is refused rather than overwritten.

That selective ownership matters. The role owns the status-line key; it does not own every setting in the native file. `lib/mat-core/agent-cli.sh` records only that managed field in the settings-stage proof. If the field is missing, disabled, or changed, the next launch can reconcile it. Volatile native settings do not cause needless rewrites, and unrelated preferences do not become accidental inputs to the role's readiness check.

## Read the native shape honestly

An adapter is only useful if it respects the data it receives. Agy puts effort at `.model.effort`, while another backend may provide `.effort.level`. The renderer prefers the existing field when it is meaningful and falls back to the agy field when it is absent, null, or empty. “Present” is not the same as “usable.”

The same discipline applies to quota buckets. Disabled or non-numeric entries are skipped. Short windows sort before weekly windows, then remaining IDs sort deterministically. When one provider prefix is shared, the labels can stay compact; when prefixes are mixed, they remain visible. Epoch or missing reset times do not become fake reset dates. If agy supplies no usable quota, the agy path omits that segment instead of displaying a misleading `n/a`.

These choices make the line boring in the best sense. The operator sees a stable rendering of the payload, including its limits and its absences. No extra request is hiding behind the formatting.

## Refusal is part of readiness

The provisioning path fails closed for a reason. If the native settings file cannot be parsed, the launcher should not copy a wider configuration, press ahead, or leave behind a half-managed home. It should refuse before mutation and make the missing readiness proof visible.

The review found a smaller version of the same problem. The first effort fallback handled an absent `.effort.level`, but jq treats an empty string as a real value. An agy payload containing `"level": ""` therefore suppressed the available `.model.effort`. The fix treated an empty string as missing and added a regression case. That is a useful status-line test: near-valid input is often more revealing than a completely absent field.

## Byproduct: the line becomes a receipt

The byproduct is inspectability. A status line that only formats process input is a receipt for the state the pane actually received. It can be compared with the agent's input contract, and its missing values remain honest. A status line that performs its own discovery reports a second, less visible state machine with its own failures and timing.

This does not mean a receipt never needs a placeholder. It means the placeholder should describe what was not supplied, not conceal a failed fetch behind a polished fallback. Presentation can be modest while the boundary stays precise.

## The rule

**A status line may format a state; it should not secretly become a second agent.**

## Verify

The source material is the [my-ai-team issue #6386](https://github.com/SHUKE-LABS/my-ai-team/issues/6386) and its [merged PR #6395](https://github.com/SHUKE-LABS/my-ai-team/pull/6395), merged on 2026-12-07. The implementation and tests live in `lib/mat-core/backends/agy.sh`, `lib/mat-tmux/statusline.sh`, and `test/statusline-regression.sh`.
