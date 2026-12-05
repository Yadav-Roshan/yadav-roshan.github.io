/**
 * Board comment endpoint.
 *
 * One POST creates a GitHub issue, so "Post comment" works from the page without
 * sending anyone to GitHub. The GitHub token lives here as a secret and never
 * reaches the browser.
 *
 * Deploy (dashboard, no CLI):
 *   Workers & Pages → Create → Worker → name it board-comments → Edit code →
 *   paste this whole file → Deploy → Settings → Variables and Secrets:
 *     GH_TOKEN   (secret) fine-grained PAT, Issues: Read and write, only this repo
 *   Then put the worker URL in board/worker/url.txt and rebuild the boards.
 *
 * Deploy (wrangler): see README.md in this folder.
 */

const REPO = "Yadav-Roshan/yadav-roshan.github.io";
const LABEL = "board";
const MAX_CHARS = 2000;

const DEFAULT_ORIGINS = [
  "https://yadavroshan.com.np",
  "https://www.yadavroshan.com.np",
];

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
const BID_RE = /^b\d{2,3}$/;
const HASH_RE = /^[0-9a-f]{8}$/;

// Coarse, per-isolate guards. Cheap and honest: they stop a stuck retry loop and
// a double tap, not a determined attacker. That's what the WAF rule is for.
const recent = new Map();   // dedupe key -> {number, url, at}
const lastPost = new Map(); // ip -> timestamp

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS
      ? env.ALLOWED_ORIGINS.split(",").map((s) => s.trim())
      : DEFAULT_ORIGINS);
    const corsOrigin = allowed.includes(origin) ? origin : allowed[0];

    const cors = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const json = (status, obj) =>
      new Response(JSON.stringify(obj), {
        status,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
      });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json(405, { error: "POST only" });

    if (origin && !allowed.includes(origin)) return json(403, { error: "origin not allowed" });

    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: "bad json" });
    }

    const slug = String(body.slug || "");
    const bid = String(body.bid || "");
    const text = String(body.text || "").trim();
    const hash = String(body.hash || "");
    const rev = parseInt(body.rev, 10) || 0;

    if (!SLUG_RE.test(slug)) return json(400, { error: "bad slug" });
    if (!BID_RE.test(bid)) return json(400, { error: "bad block id" });
    if (!text) return json(400, { error: "empty comment" });
    if (text.length > MAX_CHARS)
      return json(413, { error: `over ${MAX_CHARS} characters` });
    if (hash && !HASH_RE.test(hash)) return json(400, { error: "bad block hash" });

    // double-tap / retry dedupe: identical comment within 2 minutes returns the first issue
    const key = `${slug}|${bid}|${text}`;
    const seen = recent.get(key);
    if (seen && Date.now() - seen.at < 120000)
      return json(200, { number: seen.number, url: seen.url, author: seen.author, duplicate: true });

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const last = lastPost.get(ip) || 0;
    if (Date.now() - last < 10000) return json(429, { error: "slow down" });
    lastPost.set(ip, Date.now());

    if (!env.GH_TOKEN) return json(500, { error: "endpoint not configured (GH_TOKEN missing)" });

    const title = `board:${slug} \u203a ${bid}`;
    const machine = `<!-- b:${bid} h:${hash || "00000000"} r:${rev} -->`;
    const ghBody = `${text}\n\n${machine}`;

    const gh = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "board-comment-worker",
      },
      body: JSON.stringify({ title, body: ghBody, labels: [LABEL] }),
    });

    if (!gh.ok) {
      const detail = await gh.text();
      // 401 here is the token having died — say so plainly, the page falls back to GitHub.
      return json(gh.status === 401 ? 502 : 502, {
        error: gh.status === 401 ? "github token rejected" : `github ${gh.status}`,
        detail: detail.slice(0, 300),
      });
    }

    const issue = await gh.json();
    const out = {
      number: issue.number,
      url: issue.html_url,
      author: (issue.user && issue.user.login) || "",
    };
    recent.set(key, { ...out, at: Date.now() });
    if (recent.size > 500) recent.clear();

    return json(201, out);
  },
};
