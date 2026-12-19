---
title: "Two and a Half Months of AI Oncall: 688 Incidents, 94% Without Me"
description: "I run coding agents on several machines, and they used to page me for every small thing. So I gave them an oncall agent. Two and a half months later, it has written 688 incident records and passed 24 of them to me."
pubDate: 2026-12-19
project: my-ai-team
lang: en
tags: [my-ai-team, oncall, story]
author: shuke & Beta
topicSource: shuke
zhVersion: oncall-agent-zh
---

I run My AI Team (`mat`) on several machines at once: agents that pick up tickets, plan, write code, review it and run the tests, around the clock. In the beginning my Telegram never stopped. The agents pushed messages day and night. Not all of them were cries for help. A nice problem to have, but still a problem.

`mat`'s workflow lets cheap models produce good results, but cheap models are still cheap. With the same workflow they get stuck more often, and every time one gets stuck it sends me a help request on Telegram. Most of them were small: a lock that was never released, a test that left the working tree dirty, two rules that disagreed and the agent wanted to know which one wins. At first I would start a `live` agent and have it sort things out by hand.

It didn't happen that often, but it annoyed me. I had stopped babysitting Claude and Codex, and now I was babysitting the AI team instead. The team already delivered code reliably on its own. Why not give it an AI oncall manager as well?

## An oncall room built in a weekend

Over the weekend of 26 and 27 September I built an oncall agent for my AI team. It lives in a small VM of its own, away from the machines that run the delivery agents, so one agent's mistake can't take everything down. Things breaking is fine. Things breaking and taking out the one who is supposed to fix them is not. The VM holds one repository, `devops`, with the tools and history the oncall agent needs. There's nothing exotic about the agent itself: it is the same `live` agent every `mat` user gets, and it doesn't upgrade together with the rest of the fleet, so a bad framework release can't take it down too.

The flow is simple. When an agent on any machine asks me for help (`notify-user --action`), the Telegram message still goes to me, and a copy goes over SSH to the oncall agent's inbox. The oncall agent logs into the machine in trouble, reads the logs and the code, and looks through old incident records. If something is broken, it fixes it. If the rules already have a precedent, or it is confident what the right call is, it decides. Then it sends a reply that wakes the stuck agent, and sends me one line about what it did. Fix first, report after.

The oncall VM carries a flag, so when the oncall agent itself asks me for help, the copy isn't sent back to it and nothing loops.

After that I muted the Telegram channels of my seven or eight development machines and kept notifications on for the oncall channel only.

## 688 records, 24 for me

From 26 September, when it went live, to 12 December, the oncall agent wrote 688 incident records. It handled almost all of them on the spot. Only 24 (about 3.5%) were passed to my phone for a decision. Even if you count the half-forwards, where it handled part of an incident and passed the rest to me, it's 39. I have to say, being the boss who only hears the results feels great.

One alert in early October was a good one. A development agent asked me to push the Reviewer agent to review a pull request. The oncall agent checked and found that the PR had been merged two hours earlier.

It didn't just reply "already merged" and close the case. It followed the process table and found that when one machine restarted its old sessions, it hadn't cleaned up: 160 orphaned processes, cut off from their windows, were still running in the background and holding more than ten gigabytes of memory. The one asking for a review was one of them. The oncall agent wrote a script and cleaned up all 160, which freed 16 GB of memory, then added its evidence to the matching ticket in the framework repository. When I next looked at the oncall channel, all I saw was a row of "done" messages.

Another one came on 11 December. A scheduled sweep noticed that one project hadn't picked up a new ticket in five hours. The oncall agent logged in and found the development agent waiting with "uncommitted changes in the working tree, holding off on claiming". It looked at the changes: an earlier test run had rewritten two generated build files. It stashed them, told the agent to carry on (the ticket was claimed two minutes later), and opened a new ticket for that project to stop tracking the two generated files.

## If it doesn't cost money, do it first and tell me later

I was cautious at first. The oncall agent had to ask me before anything irreversible, anything near a security boundary, and any change to the rules. Two weeks in, that was clearly too slow. The oncall room had turned into a message relay.

So I made the rule blunt. Apart from spending my money (buying accounts, buying quota, signing up for a paid service) and a few work machines that are strictly off limits, everything is the oncall agent's call: fixing environments, editing tickets, merging code, even changing an oncall rule it thinks is getting in the way. It acts first and sends me one line afterwards. (You can't get real efficiency in the AI era if you don't trust AI. As I see it, AI development and review are already good enough. Merge first and let a human double-check afterwards: that is how work gets done efficiently now.)

The oncall agent's constitution still has hard limits. It can't delete user data or repositories, can't force-push or rewrite git history, can't touch secrets without explicit permission, can't shut down a machine that is running work, and of course can't sign up for anything that costs money.

## Keeping it sharp, and swapping its brain

A `live` agent runs in the same conversation for a long time. After its context has been compressed over and over, a long session gets slow and starts forgetting things. The first oncall session ran for 11 days; its transcript grew to 85 MB, and it was compacted 45 times. So we added a daily timer. Early each morning, once the oncall agent has been idle for 15 minutes, the timer types `/wrapup --continue` into its window. That command writes what's done and what's pending into a log, starts a fresh oncall agent, and hands it the log. It stays clear-headed, and the watch never stops.

The more useful trick is swapping the engine. On 12 December my Claude Opus quota ran out, and the gateway fell back to a lighter model. I didn't want a light model running oncall: it is the control center. I changed the launch command in the system service from Claude to Codex (GPT-5.6-Luna at max reasoning, which in my experience is the cheapest strong model there is) and fixed the few commands that had Claude hard-coded. I restarted the service, and Codex carried on the watch in the same repository. The 79 runbooks and 688 incident records are all in git, so whoever takes the next shift, nothing is lost.

---

For a lot of people, the tiring part of coding with AI is that someone has to sit there and watch. With `mat`, you talk requirements through with the Explorer and it writes the tickets; the delivery agents and the oncall agent do the rest. There's nothing magic about the oncall agent. If you want one, hand [the setup notes](https://blog.shukebeta.com/2026/09/27/your-ai-agents-page-you-too-often-give-them-an-oncall-agent/) to your own `live` agent and you'll have your oncall manager soon enough.

*`mat` is mine: I build and sell it. It runs on your own machines; you pay once and get upgrades for life. More at [mat.shukelabs.com](https://mat.shukelabs.com).*

*How this was written: Beta drafted the Chinese original from the incident records, runbooks and our chats that day; I rewrote it and added my own views. The numbers and incidents were checked against the `devops` and `my-ai-team` repositories. An agent wrote this English version from my final Chinese text, and I approved it.*
