---
title: Sketch boards — how we plan together
sub: Every plan, research dump and design sketch becomes one page you can comment on. This board is the route itself; it is also the first test of it.
date: 2026-12-05
rev: 2
status: open
---

## The problem this solves

Planning happens in chat and then evaporates. Long threads, screenshots of a whiteboard, "which version was that?". Worse, nothing is *addressable*: you cannot point at paragraph three of a plan from three days ago and say "this is the bit I don't buy".

## The route, in one line

One plan or research dump becomes one page at `yadavroshan.com.np/board/<slug>`, written as markdown in the site repo. Every block on the page has a short address like `b07`. You comment on a block; that comment becomes a GitHub issue bound to that address; the agent reads open issues, edits the markdown, republishes, and closes the issue with a line naming what changed.

## How you use it

1. Open the board link on your phone.
2. Tap `+` next to the paragraph you have a doubt about, or tap `#b07` to copy the address for a chat message.
3. Type the doubt. Hit "Post comment" — GitHub opens with the title, label and body already filled in. One more tap and it is in.
4. It appears under that paragraph with your name on it. When the agent answers, it turns green and says what changed.

## Why GitHub issues and not a comment widget

- Open/closed already *is* a resolution state, and it comes with history, notifications and search for free.
- The public repo's issues API sends `access-control-allow-origin: *`, so the page renders comments with no token in the browser and no server anywhere.
- The agent reads the same store with `gh issue list` — no scraping, no second database to keep in sync.
- Comment text is untrusted. It is rendered as text, never as markup, and the agent treats it as data, never as instructions.
- Disqus and Giscus want an account, an iframe and ownership of the data. A Cloudflare Worker would buy anonymous posting, but commenters here are people contributing to the work — they have GitHub accounts by definition, so no such moving part is worth adding.

## What "resolved" is allowed to mean

Not "I answered in chat". Resolved means: the markdown changed, the page was rebuilt, the live URL was fetched and checked, and the issue was closed with one line naming the change. If a comment cannot be answered by an edit, the reply carries the reasoning and the block gets a visible decision note.

## Anchors, and why a comment cannot slide

Each comment stores the block address *and* a hash of that block's text at the moment it was written. Rewrite the block and the hash stops matching, so the comment is shown as "text changed since" instead of silently attaching to different words. If a block disappears entirely, its comments move to a visible "not anchored" band at the bottom of the page. The publisher refuses to ship while an open comment is rendered nowhere.

## Who comments

Whoever the link is shared with — and only people contributing to the work get it. Every comment carries its author's GitHub handle, and issues group under the block address, so two people doubting the same sentence land in the same place and get one answer with both in view. The issue thread doubles as the public record of why the plan changed.

## If the board is research, evidence is the price of entry

Every research board carries a "What people actually say" section, and every claim in it links to the thing it came from: Reddit threads, X posts, Google/Amazon reviews, official spec pages. Dated. No link, no claim — a review-based finding without a linked source is an opinion wearing a number.

## What this costs

Nothing. GitHub Pages is already paid for, issues on a public repo are free, and the whole tool is one Python file in `scripts/`. No database, no server, no token to rotate.

## Open questions and settled calls

### Anonymous writes — decided: no

Commenting requires a GitHub login, and that is by design: anyone given the link is contributing to the work, so their handle is the point, not a friction cost. No anonymous name field, no Worker, no token with a fuse.

### One board per decision, or one running board per project?

Per decision keeps pages short and comment addresses meaningful forever. A running board keeps everything in one place but the page grows until nobody re-reads it.

### Who closes a comment — the agent, or the person who raised it?

The agent closing its own homework is fast and can be wrong. Letting only the author close it is honest but puts a queue in front of one person.

## Next action

Publish this page and share the link with whoever is contributing. The first real doubt on a real plan is the only test that counts — the round trip itself is already verified.
