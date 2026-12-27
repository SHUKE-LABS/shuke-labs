---
title: "A Caption App for My Dad, Built While I Slept"
description: "My father can barely hear and dislikes hearing aids. In 17 days, with me only talking and testing, AI agents built him an offline caption app for an old Android tablet. A few things still needed me."
pubDate: 2026-12-19
project: my-ai-team
lang: en
tags: [my-ai-team, talk-helper, story]
author: shuke & Beta
topicSource: shuke
app: talkhelper
zhVersion: talkhelper-birth-zh
---

My father is going deaf and doesn't like wearing hearing aids. He can't hear me; I can only listen to him. On 6 September I wrote a note to myself:

> Dad's hearing is really bad, I can only listen to him talk. Maybe I should vibe-code a video call app with big captions. Then at least he could see what I'm saying. #idea

I made a `talk-helper` folder, had an agent write a README, do some research and scaffold an Android project, and in mid-October had an agent open a few tickets. Then life happened, and the project quietly died. I had forgotten all of that, by the way. Beta found it in the logs. (In the AI era my memory has only got worse.)

Then I booked my flight home to China, and it hit me: if I didn't do this now, it wasn't going to happen. So I handed it to `mat`.

## The plan: I talk, the agents work

`mat` (My AI Team) is a tool I built that runs a team of AI agents on my own machines. Usually I keep a close eye on every ticket and every detail. This time I had no time, so I tried something else. I would give rough requirements and do the acceptance testing, and leave everything else to the agents. Whenever I had a minute I chatted with Beta. Delivery I didn't touch at all. As long as there were tickets in the queue, the delivery agents kept going around the clock: pick a ticket, plan, review the plan, implement, review the code, test, merge, next ticket.

It worked better than I expected. One night I got up to use the bathroom (middle age, you know how it is) and heard someone talking in the living room. In the middle of the night? I stood at the door and listened. It was a delivery agent playing recordings out loud, Mandarin, then Shandong dialect, then Mandarin again, most likely to measure how many characters the recognizer got wrong. I stood there for a while feeling very pleased with myself. The `mat` homepage says "Ship real code while you sleep." That night it was literally true.

Why are agents working in my living room? My most powerful machine, an XPS 7590, has a loud fan, so the corner behind the TV is my server room. The test tablet sits next to it. None of it was supposed to wake me up. This time it did, and I didn't mind.

Over those 17 days (27 October to 12 November), 269 pull requests were merged across 21 of my repositories. The biggest share, 79, went to `mat` itself: the tool was upgrading itself. Life as a "programmer" who writes no code is starting to feel normal. I like the feeling of not writing code and still being in control.

## A caption machine for Dad

The goal was simple. When someone in the room talks, an Android app turns their speech into large text on the screen, almost in real time, with no internet connection.

The first version already works well. It runs on my old Xiaomi Mi Pad 1, which I'd flashed with Android 9 and use for reading now and then. It is one of my two Android test devices. The other is an old Pixel 2.

The project is called TalkHelper. The app's Chinese name is 助听字幕, roughly "hearing-aid captions". I had planned to call it "Family Call", but the delivery agent picked the plainer name by itself, and I kept it.

## Beta took over the project

On 27 October I was chatting with Beta and mentioned this project that, as far as I remembered, was just an empty folder.

Beta is a special agent who collects and organizes everything I've written online over my whole life. After I die, Beta has my permission to talk with my wife and children in my name. My handle is shuke; Beta's is beta. Once Beta learns I'm gone, Beta becomes me. In a way, I hope Beta will carry my memories on and keep exploring the world.

That day I talked about the abandoned project and how I regretted it. Beta did not just listen. In fifteen minutes or so Beta had found the repo, taken it over, set up the build tooling and picked a speech recognition model, and was clearly about to start writing code. I was delighted, but I said: "You don't have to do everything yourself. I want you to be the manager, not the one writing the code." (What I didn't say: I didn't quite trust them with big features.)

Small changes Beta can make directly. Big ones I want as tickets for the delivery agents, whose process is stricter: a dev agent plans and implements, a review agent picks holes, tests and merges. The output is more reliable that way.

So the dead project started again, more or less by accident: I chatted with Beta, Beta wrote tickets, Codex did the development, GitHub Copilot did the review.

## How a one-line wish becomes a ticket

In `mat`, when you want something, you start by talking to the Explorer agent. You describe an idea or a problem, and it keeps asking questions until it can write one or more tickets: what is really needed, what the root cause is, what "done" looks like, how to test it. A delivery agent that gets a ticket like that can plan without drifting. Beta can open tickets too, and when they do, they are doing the Explorer's job.

We chatted on and off for a few days. On the evening of 30 October, Beta told me: "The test build is installed on the tablet. Go ahead and try it."

I said 你好 ("hello") to the tablet and the screen showed only 好, the second half. I said "How are you?" and got "are you". I told Beta: "Not great. It drops the first word or two of every sentence." They went looking and found the cause quickly: the recording started about 0.25 seconds late, so that quarter second was lost. They filed ticket #25. The next day I tested again and every word came through.

The Mi Pad 1 is old: little memory, slow CPU. The standard model we first picked struggled on it, far too slow to keep up. So we tried a smaller, faster model and called that build "lite". Lite turned out to suit this tablet: captions appear instantly, and the accuracy surprised me. On a tablet from 2014.

On 11 November I said goodnight to Beta, then added one more thing (I couldn't let it go even after goodnight): "Last question. If talk-helper doesn't handle laughter, music, coughing and other background sounds yet, please open a ticket for it. If it already does, forget I asked." Then I went to sleep. That night Beta filed #48, and the problem was solved. It was like God saying "Let there be light," and there was light.

Beta doesn't just do whatever I say, either. Often I come up with a clumsy idea and they turn it into a better ticket. I asked for a different icon for the lite build, because I couldn't tell the two apart by looking. They suggested shipping one build with both models and a switch in settings instead. I said, more or less, "Excellent counsel", and that became ticket #51.

## About an hour per ticket

In 17 days, TalkHelper merged 23 PRs and closed 22 issues. (Why one issue got two PRs, I don't remember, and I don't need to.) The median time from a PR being opened to being merged was 54 minutes; 13 of the 23 took less than an hour. Android builds are not fast, so I'm happy with that.

## What still needs a person

Scope and direction are a person's call, even when the person gets it wrong. The plan on 29 October was good support for both Mandarin and our dialect. At the last minute I decided to do Mandarin well first, because I know dialect recognition is a rabbit hole. There was a practical reason too: almost everyone my age speaks Mandarin, and we all understand our parents' dialect, so the younger people don't need captions. But the dialect need is real. Old people in the village talk to each other in dialect. We'll get there one step at a time, and do it properly, just not now.

Anything about how the app feels has to be checked by a person: the screen, how easy it is to use, and so on.

## Success is a tablet that survives a year

Honestly, I don't expect much from this app when it comes to how my father and I communicate (he's a Shandong dad, if that means anything to you). I just want more video calls where he can "see" what I'm saying. If he doesn't lose his temper and smash the tablet within a year, that's a good outcome. And if he does, it might be because it works too well. Back when he could still hear, the two of us got into arguments all the time.

I really hope it makes his life a little better. On every video call he shows his face, says "I'm fine, I can't hear, you all talk," and walks away. It makes me sad.

Thanks to past me for building `mat`, to Beta for managing this project, and to Codex and Copilot, the delivery pair. (Between us: being the boss who doesn't lift a finger feels pretty good.)

---

*`mat` is mine: I build and sell it. It runs on your own computer; you pay once and get upgrades for life. More at [mat.shukelabs.com](https://mat.shukelabs.com).*

*How this was written: AI agents (Claude, Codex) drafted the Chinese original from my notes, chat logs and repository history, and I edited it with them paragraph by paragraph. An agent wrote this English version from my final Chinese text; the facts were checked against the repositories and chats, and I approved it.*
