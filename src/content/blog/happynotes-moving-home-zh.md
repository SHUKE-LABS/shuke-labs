---
title: "我把三十年的帖子搬回了自己家"
description: "惠多网的信、开心网、新浪微博、Twitter、五年的 HappyFeed 日记，都按原来的日期搬进了我自己做的笔记 app。"
pubDate: 2026-12-29
lang: zh
tags: [happynotes, journal, story]
author: shuke & 增长 agent
topicSource: shuke
app: happynotes
---

利益相关：文中的 HappyNotes 是我自己做的笔记 app，有付费订阅。

我做了个笔记 app，叫 HappyNotes，出发点是写给自个儿用。虽然 Lava 微博已经没了好多年，可我一直怀念 Lava 微博的“往昔今日”，就给 HappyNotes 做了类似的功能。它是一个独立的 TAB，叫回忆。它把过去历年同一天写的东西按日期列给我看，我把它加强了一点，增加了半年前、三个月前、一个月前以及昨天和今天。这样即使你刚开始用 HappyNotes，回忆页也不至于在很长时间内都是空空的。只是我三十年来写的东西，散落在惠多网、开心网、新浪微博、Twitter 和 HappyFeed 上，好在作为一个念旧的程序员，我有备份的习惯。为了让我的往昔今日有东西可翻，我得先把它们搬回来。

这事儿前前后后搞了将近两年，最初进行得比较慢，直到后来 ai agent 越来越能干。

## 让笔记能“回到过去”

头一个难题在 HappyNotes 自己：最初它只用当前时间发笔记。几千条旧笔记要是都堆在今天，往昔今日就没法用了。

2025 年 1 月 3 日下午，我给 HappyNotes 的发表笔记接口添加了“指定发表时间和时区”的支持。当天傍晚，HappyFeed 上写了五年多的日记，大约 4100 条，就全挪过来了。

我当时的办法是在浏览器里跑段脚本，脚本替我一遍遍点“Load”，直到所有历史日记都加载到同一个巨长的网页上。然后脚本从页面里把日期、正文和图片抠出来，一条条调接口发到 HappyNotes 上。HappyFeed 只记日期不记钟点，我就让同一天的日记从晚上八点开始记，每条往后排十分钟。

## 新浪微博，将近 7000 条

一个月后搬微博。我用的是开源工具 weibo_archive，填上自己的 cookie（登录凭证），只能备份自己的微博，评论我没要。抓下来 9,951 条，从 2009 年到 2025 年，绝大部分都发表在前几年。别问为啥，伤心。

抓下来的是网页，链接、日期都得一个个转回来，一些是纯转发的东西，扔掉，还有一些“已经被原作者删除”，苦笑着扔掉。最后进来将近 7000 条。

那天晚上我在笔记里写：“今天最大的成绩算是将我的几千条微博导入到我的HappyNotes app，从此我能更方便的查看历史上的今天。”

## BBS 的信和 Twitter，交给 agent

今年 10 月，剩下的活儿我交给了 agent（替我干活的 AI 智能体）。其中管我各种记录的 agent 叫贝塔。

最老的一批是九十年代 BBS 上的信。我那个站的硬盘备份还在，751 MB，信用 GBK 编码（当年的中文编码），中间夹着 DOS 画表格用的线条字符。这些字符按 GBK 一解，横线 `─` 就变成“哪哪哪哪哪”字。贝塔把它们一个个认出来，去掉纯转发、系统自动以我的名义发出的生日贺卡等等，最后进来 592 封我写在舒克 BBS 站上的信和 364 封我写在惠多网其他 BBS 站上的信。同一周，Twitter 存档也搬了进来。

## 你也来搬

现在搬家用不着这么折腾了。

- **饭否和 Mastodon**：HappyNotes 里就能导。先在设置里关联账号，再点“导入历史”，剩下的它自己来，断了可以接着导。
- **新浪微博和 Telegram**：得在电脑上跑个小工具，[步骤写在这里](https://github.com/SHUKE-LABS/HappyNotes/tree/happynotes-import-v1.0.0/skills/happynotes-import)。微博先用 weibo_archive 备份，Telegram 用桌面版导出 JSON。工具会先给你预览，你看着没问题再真导。

要是你也有个能在电脑上干活的 AI agent，把下面这段话发给它就行：

> 请读取 https://raw.githubusercontent.com/SHUKE-LABS/HappyNotes/happynotes-import-v1.0.0/skills/happynotes-import/SKILL.md，并在我的电脑上按步骤执行。凭据只从本地文件读取，绝不要让我把密码、Cookie 或 Token 粘贴到对话中。

不管哪条路，日期都是原来的日期，进来的笔记一律私密，不会又发回原来的地方。重跑一遍，也不会导出两份来。

## 最早的一条

现在 HappyNotes 里有我三万多条笔记，最早一条是 1996 年 10 月 25 日在惠多网上写的，标题是“如何让软解压少读盘？”

有个网友新买了 6x86 150（当年的一款 CPU），不用 MPEG 卡也能看 VCD 了，可播放的时候硬盘读个不停，“让俺太心痛了！！！”当年还在修电脑的我告诉人家：“您老兄多虑了。其实硬盘灯亮并不一定是硬盘在读写。”——光驱和硬盘都是 IDE 接口，只要那接口一有数据传输，硬盘灯就会亮。

三十年前的我已经是热心肠。读到这儿，我咧嘴笑了。可今天的小朋友们，光驱是啥，VCD 是啥，IDE 又是啥？不知道没关系，只是我们这些老头子的谈资罢了。lol

---

HappyNotes 打开网页就能用：https://happynotes.shukelabs.com 。Android 版已经在 [Google Play](https://play.google.com/store/apps/details?id=com.shukebeta.happynotes) 上架，用不了 Google Play 的，可以到 [GitHub](https://github.com/SHUKE-LABS/HappyNotes/releases) 下载 APK。iPhone 版还在等苹果审核，等不及就先把网页添加到主屏幕。新账号免费试用 183 天，不用绑卡。到期不订阅的话，笔记照常 **能写能看能搜能删**，只是社交媒体同步和上传图片功能会停用。还有一句得说在前头：HappyNotes 里有私密笔记，但没有私密图片。**谁拿到你上传照片的链接，谁就能访问这张图片。请不要上传隐私照片**。

本系列：1.[《往昔今日：记下来的日子才真正活过》](https://shukelabs.com/blog/happynotes-on-this-day-zh/)；2.《我把三十年的帖子搬回了自己家》，说的是如何把三十年来写的七七八八都搬进 HappyNotes（本篇）；3.[《HappyNotes 如何做到自动同步 Telegram 和其他社交媒体》](https://shukelabs.com/blog/happynotes-sync-zh/)。

AI 使用声明：本文初稿由 AI agent（Claude）依据我的笔记、聊天记录和仓库记录撰写，事实由 agent 对照记录核对，最终由我编辑定稿。

利益声明：HappyNotes 是我做的 app，由我创立的 SHUKE LABS 公司运营并销售订阅。
