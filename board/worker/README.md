# Board comment Worker

One POST → one GitHub issue. This is what makes "Post comment" post from the page
instead of opening GitHub.

**Contract**

```
POST /            (content-type: application/json)
{ "slug": "board-route", "bid": "b21", "text": "…", "hash": "eac86230", "rev": 3 }

201 { "number": 9, "url": "https://github.com/…/issues/9", "author": "Yadav-Roshan" }
400 { "error": "bad block id" }     413 { "error": "over 2000 characters" }
429 { "error": "slow down" }        502 { "error": "github token rejected" }
```

Secrets: `GH_TOKEN` (fine-grained PAT, **Issues: Read and write**, only
`Yadav-Roshan/yadav-roshan.github.io`, 90-day expiry). Optional:
`ALLOWED_ORIGINS` (comma list), `TURNSTILE_SECRET`.

Without a Worker URL the page falls back to the prefilled GitHub tab, so posting
is never broken — just slower.

## Deploy, no CLI

1. Cloudflare dashboard → Workers & Pages → Create → Worker → name `board-comments`.
2. Edit code → paste all of `comment.js` → Deploy.
3. Settings → Variables and Secrets → add `GH_TOKEN` as a **secret**.
4. Copy the worker URL (`https://board-comments.<subdomain>.workers.dev`) into
   `board/worker/url.txt`.
5. `python scripts/board.py publish board-route --bump -m "board: one-tap posting live"`.

## Deploy with wrangler

```bash
cd board/worker && npx wrangler login && npx wrangler deploy
npx wrangler secret put GH_TOKEN
```

`wrangler login` opens a browser for OAuth — the cloudflared `cert.pem` on this
laptop cannot be reused for it.

## Token rotation

The PAT expires (max 366 days). When it does, every POST returns
`github token rejected` and the page silently falls back to the GitHub tab —
comments still land, nobody is blocked, and the only symptom is the extra tap.
Re-mint the token and `wrangler secret put GH_TOKEN` again.
