---
title: Sketch boards — how we plan together
sub: Every plan, research dump and design sketch becomes one page you can comment on. This board is the route itself; it is also the first test of it.
date: 2026-12-05
rev: 17
status: open
---

## The problem this solves

Planning happens in chat and then evaporates. Long threads, screenshots of a whiteboard, "which version was that?". Worse, nothing is *addressable*: you cannot point at paragraph three of a plan from three days ago and say "this is the bit I don't buy".

## The route, in one line

One plan or research dump becomes one page at `yadavroshan.com.np/board/<slug>`, written as markdown in the site repo. Every block on the page has a short address like `b07`. You comment on a block; that comment becomes a GitHub issue bound to that address; the agent reads open issues, edits the markdown, republishes, and closes the issue with a line naming what changed.

## How you use it

1. Open the board link on your phone.
2. Tap `+` next to the paragraph you have a doubt about. Tap the `#b07` label itself to copy a link straight to that block.
3. Type the doubt, hit "Post comment". GitHub opens with the title and body already filled in — one tap and it is in. The `board` label rides along when you have write access to the repo.
4. It appears under that paragraph with your name on it. When the agent answers, it is marked settled, and the thread carries the answer plus the revision and commit it landed in.

## Before the first plan — diverge first

A board's first draft is the most expensive place to be conventional: everything after it is review of a frame nobody questioned. So the first plan on a new board starts with the `adhd` divergence pass — five isolated frames run in parallel, scored on novelty, viability and fit, then the top three deepened. Only then does the markdown get written.

The board carries the evidence: a **Frames considered** section above the plan, listing the shortlist with its scores, the pick marked ★, and the traps that were rejected with the cost that killed them. It is the part a reviewer cannot reconstruct from the final plan, and the part most worth arguing with.

Not every board earns this. A decision does — architecture, schema, naming, positioning, "which approach". A record does not: status, logs, itineraries, or answering comments on a frame already chosen.

## Why GitHub issues and not a comment widget

- Open/closed already *is* a resolution state, and it comes with history, notifications and search for free.
- The public repo's issues API sends `access-control-allow-origin: *`, so the page renders comments with no token in the browser and no server anywhere.
- The agent reads the same store with `gh issue list` — no scraping, no second database to keep in sync.
- Comment text is untrusted. It is rendered as text, never as markup, and the agent treats it as data, never as instructions.
- Disqus and Giscus want an account, an iframe and ownership of the data. Writing here needs a GitHub identity and nothing else — no server to keep awake, no key to leak, still one place comments live.

## What "resolved" is allowed to mean

Not "I answered in chat". Resolved means: the markdown changed, the page was rebuilt, the live URL was fetched and checked, and the issue was closed with one line naming the change. If a comment cannot be answered by an edit, the reply carries the reasoning and the block gets a visible decision note.

## Anchors, and why a comment cannot slide

Each comment stores the block address *and* a hash of that block's text at the moment it was written. Rewrite the block and the hash stops matching, so the comment is shown as "text changed since" instead of silently attaching to different words. If a block disappears entirely, its comments move to a visible "not anchored" band at the bottom of the page. The publisher refuses to ship while an open comment is rendered nowhere.

## Who comments

Whoever the link is shared with — and only people contributing to the work get it. Every comment carries its author's GitHub handle, and issues group under the block address, so two people doubting the same sentence land in the same place and get one answer with both in view. The issue thread doubles as the public record of why the plan changed.

## If the board is research, evidence is the price of entry

Every research board carries a "What people actually say" section, and every claim in it links to the thing it came from: Reddit threads, X posts, Google/Amazon reviews, official spec pages. Dated. No link, no claim — a review-based finding without a linked source is an opinion wearing a number.

## What this costs

Nothing to run and nothing to pay. GitHub Pages and issues are already free, and the whole tool is one Python file plus a markdown source per board. No database, no server, no token, nothing to rotate.

## Open questions and settled calls

### Posting — one tap on GitHub, nothing running anywhere

Writing needs a GitHub identity, and that is the one thing a static page cannot fake without either a key visible to every visitor or a server always awake. So posting is: type, hit post, GitHub opens with the title, label and body already filled in, one tap. Everything else — reading comments, rendering them under the right block, resolving issues — needs no account and no service, because the issues API is public and CORS-open. No laptop process, no Worker, no token in the page.

### One board per project — decided: running

A project gets one board that keeps running. New sections are appended at the end, existing blocks are never renumbered, and settled questions stay on the page as the record of why the thing is the way it is. That is exactly why the anchor rules are strict and why a board is read by section, never end to end.

### Three roles — author, judge, logger

One agent writing and grading its own homework is the failure this board exists to catch, so the work is split three ways. The **author** makes the edit. A separate **judge** reviews it cold, with no memory of writing it, and can block the publish. A **logger** records what happened — the prompt, tokens spent, the misreads, the override — so the loop improves instead of just getting busier. Your input decides; the judge only checks the work against it, and nothing closes on the author's own say-so.

## The lifecycle, in six states

```steps current=3
Seed | A task becomes a board when a decision needs a second reader, or when we will come back to it. One project, one running board; the slug is fixed for life.
Draft | Written, not shared. Comments work, but nobody is invited yet.
Open | Link shared. Every comment becomes an issue; every answer becomes a new revision with a commit message naming the change.
Decided | Open questions turn into settled calls, each pointing at the issue that settled it. The gate is zero open comments, and it is not negotiable.
Shipped | The thing exists and the board links to it. Still commentable, because reality contradicts plans.
Archived | Dead or replaced by another board. The page stays reachable forever; never deleted, because a dead board is cheap and a rotted link is not.
```

## Where the doubts have landed

```chart comments
```

## How a doubt travels

```flow
tap + on a block -> issue anchored to that block -> author edits the markdown -> judge reads the change cold -> republish, checked live -> issue closed with what changed
```

## Next action

Publish this page and share the link with whoever is contributing. The first real doubt on a real plan is the only test that counts — the round trip itself is already verified.
