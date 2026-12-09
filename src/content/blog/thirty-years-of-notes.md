---
title: "Moving thirty years of my posts into one place"
description: "FidoNet letters, Weibo, Twitter and five years of HappyFeed diaries: 30,000-odd notes, each moved in at its original date. What the move took, and why I bothered."
pubDate: 2026-12-10
project: happynotes
lang: en
tags: [happynotes, story]
author: shuke & the growth agent
topicSource: agent
zhVersion: thirty-years-of-notes-zh
---

On the evening of 17 September 2024 I wrote a long diary entry in HappyFeed, pressed submit, and it was gone. All I wrote down afterwards was: "I spent ages writing that and HappyFeed lost it. I'm angry."

By then I had been building my own notes app, HappyNotes, for five months. I still opened HappyFeed for the diary out of habit. Two weeks earlier I had wondered whether it was habit, or whether HappyNotes just wasn't good enough yet, and decided to believe it was habit.

## Too many places

I have been writing online for nearly thirty years. In the nineties it was letters on FidoNet-style bulletin boards in China, including one I ran myself. Then came Weibo (China's Twitter), Fanfou, Twitter itself, and Lava, a microblog my own team built at a company I worked for. Since 2019 it had been HappyFeed for the diary.

Some of those places have shut down; Lava is gone. Others are still up, but my posts are not always still there. We assumed anything online could be searched up again whenever we wanted it. We were badly wrong.

That is a big part of why HappyNotes exists. Notes start there and get copied out to other platforms. If I delete something, that's my choice. If a platform deletes it, I can't stop that, but the original is still mine.

## First, notes had to travel back in time

The first problem was HappyNotes itself: a note could only be posted at the current time. Pile five years of diary onto one day and "on this day" becomes useless.

On the afternoon of 3 January 2025 I added a publish time and time zone to the API. By that evening about 4,100 HappyFeed entries were in.

HappyFeed has no export. I wrote a snippet that sat in the browser clicking "Load" until the whole history was on one long page, then scraped the date, text and photo out of each entry and posted them one by one. HappyFeed stores a date but no time, so each day's entries start at 8 pm and step ten minutes apart. (The scripts are on [my old blog](https://blog.shukebeta.com/2025/01/03/migrated-your-moments-from-happyfeed-to-happynotes/).)

## Weibo: nearly 7,000 posts

A month later it was Weibo's turn. The open-source weibo_archive tool backs up your own account with your login cookie; I switched off comments. It fetched 9,951 posts from 2009 to 2025.

The work was in the cleanup. The text came as HTML; every link was wrapped in a Weibo redirect that had to be unwrapped; dates looked like `Mon May 02 21:14:52 +0800 2011`; and a repost with nothing but the default "转发微博" (Repost) as its text said nothing, so those went. Nearly 7,000 posts were left. That night I noted that, from then on, "on this day" would be much easier to look back on.

## BBS letters, and an eight-hour bug

This October I handed the rest to an agent.

The oldest batch was the BBS letters. The backup of my board's disk still exists: 751 MB of JAM and Hudson message bases in GBK, the Chinese encoding of the day, with DOS box-drawing characters mixed in. Those are CP437 bytes, and decoded as GBK the line character `─` turns into the Chinese character 哪. The agent sorted them out, dropped forwards, automated birthday cards and duplicates, and imported 592 letters from my own board plus 364 from the wider FidoNet. The same week, the Twitter archive went in too.

Then the times turned out wrong. Old notes posted with the `Asia/Shanghai` time zone were stored eight hours early: a letter written at 11:42 pm on 12 April 1997 came out at 3:42 pm. We took a full `mysqldump` first, fixed the code, then corrected 3,617 notes. (One of them sat in the extra hour on 1 April 2018, when New Zealand left daylight saving, and got a look of its own.)

## Now

HappyNotes holds 30,614 of my notes. The oldest is from 25 October 1996, a FidoNet letter titled "How to make software decoding read the disk less?" Someone had a new 6x86 150 that could play VCDs without an MPEG card, but the hard disk never stopped reading and it hurt him to listen to. Two people were arguing about it, and I wrote: "This won't do, I'd better step in..."

Every day the app shows me what I wrote on this date in earlier years, as far back as thirty years.

The entry HappyFeed lost that evening never made the move.

---

HappyNotes is open on the web at [happynotes.shukelabs.com](https://happynotes.shukelabs.com), with a 183-day free trial and no card; the iOS app is on its way to the App Store. Importing an old diary uses the same API described above: give each note its date and time zone.
