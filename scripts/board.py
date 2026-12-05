#!/usr/bin/env python3
"""
board.py — sketch boards on yadavroshan.com.np with GitHub-issue comments.

A "board" is one plan / research dump / design sketch:
    board/src/<slug>.md   source of truth (frontmatter + markdown)
    board/<slug>/index.html  built page, pushed to Pages

Comments live as GitHub issues in the same public repo, one issue per comment:
    title:  board:<slug> › b07
    body:   <!-- b:b07 h:<hash8> r:<rev> -->  <free text>
    state:  open = unresolved, closed = resolved
The page reads them with the unauthenticated CORS API (no token in the browser)
and the write path is a prefilled issues/new link (his own GitHub login).

Commands:
    new <slug> "<Title>"          scaffold a board
    build <slug>                  render board/<slug>/index.html
    comments <slug> [--refresh]   list comments grouped by block
    resolve <slug> <issue#> -n "note"
    publish <slug> [-m "msg"]     refresh + build + commit + push + verify live
    status                        every board: rev, open, live state
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone

REPO = "Yadav-Roshan/yadav-roshan.github.io"
SITE = "https://yadavroshan.com.np"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOARDS = os.path.join(ROOT, "board")
SRC = os.path.join(BOARDS, "src")
LABEL = "board"
BID_RE = re.compile(r"^board:([a-z0-9][a-z0-9-]*) › (b\d+)$")
MACHINE_RE = re.compile(r"<!--\s*b:(b\d+)\s+h:([0-9a-f]{8})\s+r:(\d+)\s*-->")

# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def die(msg: str, code: int = 1):
    print(f"board: {msg}", file=sys.stderr)
    raise SystemExit(code)


def sh(cmd: list[str], cwd: str = ROOT, check: bool = True) -> str:
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8")
    if check and p.returncode != 0:
        die(f"{' '.join(cmd)} failed: {(p.stderr or p.stdout).strip()[:400]}")
    return (p.stdout or "").strip()


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def h8(text: str) -> str:
    norm = re.sub(r"\s+", " ", text).strip().lower()
    return hashlib.sha1(norm.encode("utf-8")).hexdigest()[:8]


def slug_ok(slug: str) -> bool:
    return bool(re.fullmatch(r"[a-z0-9][a-z0-9-]*", slug))


def src_path(slug: str) -> str:
    return os.path.join(SRC, f"{slug}.md")


def cache_path(slug: str) -> str:
    return os.path.join(SRC, f"{slug}.comments.json")


def out_path(slug: str) -> str:
    return os.path.join(BOARDS, slug, "index.html")


def page_url(slug: str) -> str:
    return f"{SITE}/board/{slug}/"


# --------------------------------------------------------------------------- #
# frontmatter + markdown
# --------------------------------------------------------------------------- #

def read_source(slug: str) -> tuple[dict, str, str]:
    path = src_path(slug)
    if not os.path.exists(path):
        die(f"no source at {path} — run: board.py new {slug} \"Title\"")
    raw = open(path, encoding="utf-8").read()
    meta: dict[str, str] = {}
    body = raw
    if raw.startswith("---"):
        parts = raw.split("---", 2)
        if len(parts) == 3:
            for line in parts[1].strip().splitlines():
                if ":" in line:
                    k, v = line.split(":", 1)
                    meta[k.strip()] = v.strip()
            body = parts[2].lstrip("\n")
    return meta, body, raw


def inline(text: str) -> str:
    """Escape first, then a small, predictable inline subset."""
    out = html.escape(text, quote=False)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", out)
    out = re.sub(r"(?<![\w*])\*([^*\n]+)\*(?![\w*])", r"<i>\1</i>", out)

    def link(m):
        label, url = m.group(1), m.group(2)
        if not re.match(r"^(https?://|/|#)", url):
            return label
        return f'<a href="{url}">{label}</a>'

    out = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, out)
    return out


def parse_blocks(body: str) -> list[dict]:
    lines = body.split("\n")
    blocks: list[dict] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s:
            i += 1
            continue
        if s.startswith("```"):
            lang = s[3:].strip()
            i += 1
            buf = []
            while i < len(lines) and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            blocks.append({"kind": "code", "lang": lang, "text": "\n".join(buf)})
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", s)
        if m:
            blocks.append({"kind": "h", "level": len(m.group(1)), "raw": m.group(2)})
            i += 1
            continue
        if s.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip()[1:].strip())
                i += 1
            blocks.append({"kind": "note", "raw": " ".join(buf)})
            continue
        if re.match(r"^([-*]|\d+\.)\s+", s):
            ordered = s[0].isdigit()
            items = []
            while i < len(lines) and re.match(r"^\s*([-*]|\d+\.)\s+", lines[i]):
                items.append(re.sub(r"^\s*([-*]|\d+\.)\s+", "", lines[i]).strip())
                i += 1
            blocks.append({"kind": "list", "ordered": ordered, "items": items,
                           "raw": " \n".join(items)})
            continue
        buf = [s]
        i += 1
        while i < len(lines) and lines[i].strip() and not re.match(
            r"^(#{1,4}\s|[-*]\s|\d+\.\s|>|```)", lines[i].strip()
        ):
            buf.append(lines[i].strip())
            i += 1
        blocks.append({"kind": "p", "raw": " ".join(buf)})
    return blocks


def number_blocks(blocks: list[dict]) -> list[dict]:
    """Commentable blocks get a stable-by-order address bNN + a content hash."""
    n = 0
    for b in blocks:
        if b["kind"] == "h" and b["level"] == 1:
            b["bid"] = None
        elif b["kind"] == "code":
            b["bid"] = None  # code is shown, not commented on
        else:
            n += 1
            b["bid"] = f"b{n:02d}"
            b["hash"] = h8(b.get("raw") or "")
    return blocks


# --------------------------------------------------------------------------- #
# comments: GitHub issues as the store
# --------------------------------------------------------------------------- #

def fetch_issues(slug: str | None = None) -> list[dict]:
    """Board issues (open+closed). slug=None returns every board, for the inbox."""
    raw = sh(["gh", "api", "--paginate",
              f"repos/{REPO}/issues?state=all&per_page=100"])
    # gh --paginate concatenates JSON arrays/objects; normalise to a list
    decoder = json.JSONDecoder()
    items, idx, text = [], 0, raw.strip()
    while idx < len(text):
        try:
            obj, end = decoder.raw_decode(text, idx)
        except json.JSONDecodeError:
            break
        items.extend(obj if isinstance(obj, list) else [obj])
        idx = end
        while idx < len(text) and text[idx] in ", \n\r\t":
            idx += 1
    out = []
    for it in items:
        if "pull_request" in it:
            continue
        m = BID_RE.match(it.get("title", ""))
        if not m or (slug is not None and m.group(1) != slug):
            continue
        body = it.get("body") or ""
        mm = MACHINE_RE.search(body)
        out.append({
            "slug": m.group(1),
            "number": it["number"],
            "state": it["state"],
            "bid": mm.group(1) if mm else m.group(2),
            "hash": mm.group(2) if mm else "",
            "rev": int(mm.group(3)) if mm else 0,
            "text": MACHINE_RE.sub("", body).strip(),
            "title": it.get("title", ""),
            "url": it.get("html_url", ""),
            "author": (it.get("user") or {}).get("login", ""),
            "created": it.get("created_at", ""),
            "closed": it.get("closed_at") or "",
            "comments": it.get("comments", 0),
        })
    out.sort(key=lambda c: c["number"])
    return out


def write_cache(slug: str, comments: list[dict]):
    os.makedirs(SRC, exist_ok=True)
    with open(cache_path(slug), "w", encoding="utf-8") as f:
        json.dump({"slug": slug, "fetched": now_iso(), "comments": comments}, f,
                  ensure_ascii=False, indent=1)


def read_cache(slug: str) -> dict:
    path = cache_path(slug)
    if not os.path.exists(path):
        return {"slug": slug, "fetched": "", "comments": []}
    return json.load(open(path, encoding="utf-8"))


# --------------------------------------------------------------------------- #
# build
# --------------------------------------------------------------------------- #

CSS = """
:root{--bg:#080f26;--card:rgba(7,13,32,.86);--ink:#f7f2e6;--body:#ded8ca;--mute:#a9a493;
--gold:#eec06a;--rule:rgba(247,242,230,.14);--red:#d98a6a;--green:#8fc79a;
--serif:"Instrument Serif",Georgia,serif;--sans:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%;background:var(--bg);scroll-behavior:smooth}
body{background:var(--bg);color:var(--body);font:400 1.0625rem/1.62 var(--sans);
-webkit-font-smoothing:antialiased;background-image:radial-gradient(circle at 20% -10%,rgba(94,126,196,.16),transparent 55%),radial-gradient(circle at 90% 0%,rgba(238,192,106,.07),transparent 40%);background-attachment:fixed}
a{color:var(--gold);text-decoration:none;border-bottom:1px solid rgba(238,192,106,.3)}
.sheet{max-width:min(92vw,46rem);margin:0 auto;padding:clamp(1.4rem,4vw,3rem) 0 clamp(3rem,8vw,6rem)}
.chrome{font:400 .78rem/1.5 var(--mono);color:var(--mute);display:flex;flex-wrap:wrap;gap:.4rem 1rem;
padding-bottom:.9rem;border-bottom:1px solid var(--rule);margin-bottom:1.6rem}
.chrome b{color:var(--body);font-weight:500}
.chrome .dot{opacity:.4}
h1{font:400 clamp(1.9rem,5.2vw,2.9rem)/1.1 var(--serif);color:var(--ink);letter-spacing:-.01em;margin-bottom:.5rem}
h1+.sub{color:var(--mute);font-size:.95rem;margin-bottom:1.4rem}
h2{font:400 clamp(1.3rem,3.4vw,1.7rem)/1.25 var(--serif);color:var(--ink);margin:2.4rem 0 .2rem}
h3{font:600 1.02rem/1.4 var(--sans);color:var(--ink);margin:1.6rem 0 .2rem;letter-spacing:.01em}
.blk{position:relative;padding:0 .2rem}
.tgt{position:relative;padding:.35rem 0}
.tgt .addr{position:absolute;left:-3.1rem;top:.45rem;font:400 .68rem/1 var(--mono);color:transparent;
text-decoration:none;border:0;transition:color .15s}
.tgt:hover .addr,.tgt:focus-within .addr{color:var(--mute)}
.tgt .cmbtn{position:absolute;right:-2.1rem;top:.3rem;background:none;border:1px solid transparent;
color:var(--mute);font:400 .8rem/1 var(--mono);cursor:pointer;padding:.25rem .35rem;border-radius:4px;opacity:.35}
.tgt:hover .cmbtn,.tgt:focus-within .cmbtn{opacity:1;border-color:var(--rule)}
.tgt .cmbtn.has{opacity:1;color:var(--gold);border-color:rgba(238,192,106,.4)}
p{margin:.5rem 0}
ul,ol{margin:.55rem 0 .55rem 1.15rem}
li{margin:.3rem 0}
code{font:400 .9em/1.5 var(--mono);background:rgba(247,242,230,.07);padding:.12em .35em;border-radius:3px}
pre{background:rgba(0,0,0,.35);border:1px solid var(--rule);border-radius:8px;padding:.85rem 1rem;
overflow-x:auto;margin:.7rem 0}
pre code{background:none;padding:0;font-size:.85rem}
.note{border-left:2px solid var(--gold);padding:.5rem 0 .5rem .9rem;color:var(--body);
background:linear-gradient(90deg,rgba(238,192,106,.06),transparent);margin:.8rem 0}
.cm{margin:.15rem 0 .7rem 0;display:flex;flex-direction:column;gap:.45rem}
.c{background:var(--card);border:1px solid var(--rule);border-radius:8px;padding:.6rem .75rem;font-size:.93rem}
.c.open{border-left:2px solid var(--gold)}
.c.done{border-left:2px solid var(--green);opacity:.72}
.c .meta{font:400 .7rem/1.4 var(--mono);color:var(--mute);display:flex;gap:.6rem;flex-wrap:wrap;margin-bottom:.2rem}
.c .who{color:var(--ink)}
.c .txt{white-space:pre-wrap;word-break:break-word}
.c .drift{color:var(--red)}
.box{display:none;margin:.3rem 0 .8rem}
.box.on{display:block}
.box textarea{width:100%;min-height:4.6rem;background:rgba(0,0,0,.32);color:var(--ink);
border:1px solid var(--rule);border-radius:8px;padding:.6rem .7rem;font:400 .95rem/1.5 var(--sans);resize:vertical}
.box .row{display:flex;gap:.6rem;align-items:center;margin-top:.4rem;flex-wrap:wrap}
.box button{background:var(--gold);color:#0a0f22;border:0;border-radius:6px;padding:.42rem .8rem;
font:600 .86rem/1 var(--sans);cursor:pointer}
.box .hint{font:400 .72rem/1.4 var(--mono);color:var(--mute)}
.unplaced{margin-top:2.6rem;border-top:1px solid var(--rule);padding-top:1rem}
.unplaced h2{font-size:1.15rem;margin-top:0}
.foot{margin-top:2.6rem;padding-top:1rem;border-top:1px solid var(--rule);
font:400 .76rem/1.6 var(--mono);color:var(--mute)}
@media(max-width:640px){
 .tgt .addr{position:static;display:inline-block;color:var(--mute);margin-right:.4rem}
 .tgt .cmbtn{position:static;float:right;opacity:.7;border-color:var(--rule)}
 .sheet{max-width:94vw}
}
"""

JS = r"""
(function(){
 const R=%(repo)s, S=%(slug)s, REV=%(rev)d, W=%(worker)s;
 const api='https://api.github.com/repos/'+R+'/issues?state=all&per_page=100';
 const PREFIX='board:'+S+' \u203a ';
 const q=s=>document.querySelector(s), qa=s=>[...document.querySelectorAll(s)];
 const bid=el=>el.getAttribute('data-b'), bh=el=>el.getAttribute('data-h');
 function el(t,c,x){const n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n;}

 function renderOne(c, block){
   const box=q('.cm[data-for="'+block+'"]'); if(!box) return;
   const d=el('div','c '+c.state);
   const m=el('div','meta');
   m.appendChild(el('span',null,'#'+c.number));
   if(c.author) m.appendChild(el('span','who','@'+c.author));
   m.appendChild(el('span',null,c.state==='open'?'open':'resolved'));
   m.appendChild(el('span',null,(c.created||'').slice(0,10)));
   const cur=qa('.tgt[data-b="'+block+'"]')[0];
   if(c.state==='open' && cur && c.hash && bh(cur) && c.hash!==bh(cur)){
     const dr=el('span','drift','text changed since'); m.appendChild(dr);
   }
   const age=Math.floor((Date.now()-Date.parse(c.created||Date.now()))/86400000);
   if(c.state==='open'&&age>0) m.appendChild(el('span',null,age+'d old'));
   d.appendChild(m);
   d.appendChild(el('div','txt',c.text||'(empty)'));
   const a=el('a',null,'github \u2197'); a.href=c.url; a.target='_blank'; a.rel='noopener';
   m.appendChild(a);
   box.appendChild(d);
 }

 function mark(){
   qa('.tgt').forEach(t=>{
     const n=q('.cm[data-for="'+bid(t)+'"]');
     const btn=t.querySelector('.cmbtn');
     const c=n?n.querySelectorAll('.c.open').length:0;
     if(btn){btn.textContent=c?('\u25cf '+c):'+'; if(c)btn.classList.add('has');}
   });
 }

 function load(){
   fetch(api,{headers:{'Accept':'application/vnd.github+json'}}).then(r=>{
     if(!r.ok) throw new Error('http '+r.status); return r.json();
   }).then(list=>{
     qa('.cm').forEach(n=>n.innerHTML='');
     const seen={};
     list.filter(i=>!i.pull_request&&(i.title||'').indexOf(PREFIX)===0).forEach(i=>{
       const b=(i.title||'').slice(PREFIX.length).trim();
       const mb=/\u003c!--\s*b:(b\d+)\s+h:([0-9a-f]{8})\s+r:(\d+)\s*--\u003e/.exec(i.body||'');
       seen[b]=1;
       renderOne({number:i.number,state:i.state,author:(i.user||{}).login||'',
         text:(i.body||'').replace(/\u003c!--[\s\S]*?--\u003e/,'').trim(),
         hash:mb?mb[2]:'',created:i.created_at,url:i.html_url},b);
     });
     Object.keys(seen).forEach(b=>{ if(!q('.tgt[data-b="'+b+'"]')) orphan(b); });
     mark(); q('.chrome .live') && (q('.chrome .live').textContent='live');
   }).catch(e=>{ const s=q('.chrome .live'); if(s) s.textContent='snapshot (api: '+e.message+')'; });
 }

 function orphan(b){
   let host=q('.unplaced'); if(!host){host=el('section','unplaced');host.appendChild(el('h2',null,'Comments not anchored to a block'));
     q('.sheet').insertBefore(host,q('.foot'));}
   if(!q('.cm[data-for="'+b+'"]')){const n=el('div','cm');n.setAttribute('data-for',b);host.appendChild(n);}
 }

 qa('.tgt').forEach(t=>{
   const b=bid(t);
   const a=el('a','addr','#'+b); a.href='#'+b; a.setAttribute('aria-label','address '+b);
   t.insertBefore(a,t.firstChild);
   const btn=el('button','cmbtn','+'); btn.type='button'; btn.title='comment on '+b;
   t.appendChild(btn);
   const box=el('div','box');
   const ta=el('textarea'); ta.placeholder='your doubt about '+b+' \u2014 saved as a GitHub issue, opens in a new tab';
   const row=el('div','row');
   const send=el('button',null,'Post comment'); send.type='button';
   const hint=el('span','hint','one tap on github to submit');
   row.appendChild(send); row.appendChild(hint); box.appendChild(ta); box.appendChild(row);
   t.appendChild(box);
   const cm=el('div','cm'); cm.setAttribute('data-for',b); t.appendChild(cm);
   const key='board:'+S+':'+b;
   try{ const d=localStorage.getItem(key); if(d) ta.value=d; }catch(e){}
   ta.addEventListener('input',()=>{try{localStorage.setItem(key,ta.value);}catch(e){}});
   btn.addEventListener('click',()=>{
     box.classList.toggle('on'); if(box.classList.contains('on')){ta.focus();
       const y=box.getBoundingClientRect().bottom; if(y>innerHeight) box.scrollIntoView({block:'center'});}
   });
   send.addEventListener('click',()=>{
     const txt=ta.value.trim(); if(!txt) return;
     const title='board:'+S+' \u203a '+b;
     const body=txt+'\n\n\u003c!-- b:'+b+' h:'+(bh(t)||'')+' r:'+REV+' --\u003e';
     const gh='https://github.com/'+R+'/issues/new?labels=board'
       +'&title='+encodeURIComponent(title)+'&body='+encodeURIComponent(body);
     if(!W){ window.open(gh,'_blank','noopener');
       hint.textContent='submitted? reload to see it'; return; }
     send.disabled=true; hint.textContent='posting\u2026';
     fetch(W,{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({slug:S,bid:b,text:txt,hash:bh(t)||'',rev:REV})})
      .then(r=>r.json().then(j=>r.ok?j:Promise.reject(new Error(j.error||('http '+r.status)))))
      .then(j=>{
        try{localStorage.removeItem(key);}catch(e){}
        ta.value=''; box.classList.remove('on'); send.disabled=false;
        hint.textContent='posted as #'+j.number;
        renderOne({number:j.number,state:'open',author:j.author||'',text:txt,
                   hash:bh(t)||'',created:new Date().toISOString(),url:j.url},b);
        mark();
      })
      .catch(e=>{ send.disabled=false;
        hint.textContent='couldn\u2019t save \u2014 opening github instead';
        window.open(gh,'_blank','noopener'); });
   });
 });
 load();
})();
"""


def cm_html(c: dict, show_bid: bool = False) -> str:
    """One comment, escaped. Used for the baked snapshot and the unplaced band."""
    who = f'<span class="who">@{html.escape(c["author"])}</span>' if c.get("author") else ""
    bid = f'<span>{html.escape(c["bid"])}</span>' if show_bid else ""
    state = "open" if c["state"] == "open" else "resolved"
    return (
        f'<div class="c {c["state"]}"><div class="meta"><span>#{c["number"]}</span>{who}'
        f'{bid}<span>{state}</span><span>{(c.get("created") or "")[:10]}</span>'
        f'<a href="{html.escape(c.get("url", ""))}" target="_blank" rel="noopener">github ↗</a>'
        f'</div><div class="txt">{html.escape(c.get("text", ""))}</div></div>'
    )


def worker_url() -> str:
    """One-tap posting endpoint. Empty means: fall back to the prefilled GitHub tab."""
    p = os.path.join(BOARDS, "worker", "url.txt")
    if os.path.exists(p):
        return open(p, encoding="utf-8").read().strip()
    return os.environ.get("BOARD_WORKER_URL", "").strip()


def build(slug: str, quiet: bool = False) -> str:
    meta, body, raw = read_source(slug)
    blocks = number_blocks(parse_blocks(body))
    cache = read_cache(slug)
    snap = {c["bid"]: c for c in cache.get("comments", [])}
    rev = int(meta.get("rev", "1"))
    title = meta.get("title", slug)
    status = meta.get("status", "open")
    date = meta.get("date", "")

    # revision history straight from git — no second place to remember
    try:
        hist = sh(["git", "log", "--format=%h|%ad|%s", "--date=short", "-12", "--",
                   os.path.relpath(src_path(slug), ROOT)])
    except SystemExit:
        hist = ""
    hist_rows = [h.split("|", 2) for h in hist.splitlines() if h.strip()]

    open_n = sum(1 for c in cache.get("comments", []) if c["state"] == "open")
    voices = sorted({c.get("author") for c in cache.get("comments", []) if c.get("author")})

    parts: list[str] = []
    parts.append(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)} · board</title>
<meta name="description" content="{html.escape(meta.get('sub',''))}">
<meta name="robots" content="noindex,follow">
<style>{CSS}</style></head><body><main class="sheet">
<div class="chrome"><b>r{rev}</b><span class="dot">·</span>{html.escape(status)}
<span class="dot">·</span><span class="live">snapshot</span>
<span class="dot">·</span>{open_n} open
<span class="dot">·</span>{" ".join("@" + v for v in voices) if voices else "no voices yet"}
<span class="dot">·</span>built {now_iso()}
<span class="dot">·</span><a href="https://github.com/{REPO}/blob/main/{os.path.relpath(src_path(slug), ROOT)}" style="border:0">source</a>
</div>
<h1>{html.escape(title)}</h1>""")
    if meta.get("sub"):
        parts.append(f'<p class="sub">{html.escape(meta["sub"])}</p>')

    for b in blocks:
        bid = b.get("bid")
        kind = b["kind"]
        if kind == "h":
            lvl = min(max(b["level"], 2), 4)
            inner = f"<h{lvl}>{inline(b['raw'])}</h{lvl}>"
        elif kind == "p":
            inner = f"<p>{inline(b['raw'])}</p>"
        elif kind == "note":
            inner = f'<div class="note">{inline(b["raw"])}</div>'
        elif kind == "list":
            tag = "ol" if b.get("ordered") else "ul"
            items = "".join(f"<li>{inline(i)}</li>" for i in b["items"])
            inner = f"<{tag}>{items}</{tag}>"
        elif kind == "code":
            esc = html.escape(b["text"])
            inner = f'<pre><code>{esc}</code></pre>'
        else:
            inner = ""
        if bid:
            baked = [c for c in snap.values() if c["bid"] == bid]
            baked_html = "".join(cm_html(c) for c in sorted(baked, key=lambda x: x["number"]))
            parts.append(f'<div class="blk"><div class="tgt" id="{bid}" data-b="{bid}" '
                         f'data-h="{b.get("hash","")}">{inner}'
                         f'<div class="cm" data-for="{bid}">{baked_html}</div></div></div>')
        else:
            parts.append(f'<div class="blk">{inner}</div>')

    # comments whose block vanished stay visible instead of being dropped
    placed = {b["bid"] for b in blocks if b.get("bid")}
    orphans = [c for c in cache.get("comments", []) if c["bid"] not in placed]
    if orphans:
        parts.append('<section class="unplaced"><h2>Comments not anchored to a block</h2>'
                     '<p class="sub">The block these were written against is gone (rewritten or '
                     'renumbered). Nothing was dropped — deal with these before shipping.</p>')
        for c in orphans:
            parts.append(cm_html(c, show_bid=True))
        parts.append("</section>")

    if hist_rows:
        parts.append('<div class="foot"><div style="margin-bottom:.35rem">revisions</div>')
        for bits in hist_rows[:8]:
            if len(bits) == 3:
                parts.append(f'<div>{bits[1]} · {bits[2]}</div>')
        parts.append("</div>")

    js = JS % {"repo": json.dumps(REPO), "slug": json.dumps(slug), "rev": rev,
               "worker": json.dumps(worker_url())}
    parts.append(f'<script>{js}</script></main></body></html>')

    out = out_path(slug)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(parts) + "\n")
    if not quiet:
        print(f"built {os.path.relpath(out, ROOT)}  r{rev}  {len(blocks)} blocks  "
              f"{open_n} open comments  {len(orphans)} unplaced")
    if orphans and not quiet:
        print("warn: unplaced comments present — resolve or re-anchor them", file=sys.stderr)
    return out


# --------------------------------------------------------------------------- #
# commands
# --------------------------------------------------------------------------- #

TEMPLATE = """---
title: {title}
sub: {sub}
date: {date}
rev: 1
status: draft
---

## What this is

One paragraph. What question this board answers and what you want back.

## The plan

- step one
- step two
- step three

## Open questions

> The doubt you most want answered. Comment on the block it lives in.

## Risks

What could go wrong, and the trigger that tells you it did.

## Next action

The single next thing that happens, with a date.
"""


def cmd_new(args):
    slug = args.slug
    if not slug_ok(slug):
        die("slug must be lowercase letters, digits, hyphens")
    if os.path.exists(src_path(slug)):
        die(f"{src_path(slug)} already exists")
    os.makedirs(SRC, exist_ok=True)
    text = TEMPLATE.format(title=args.title, sub=args.sub or "", date=args.date or
                           datetime.now().strftime("%Y-%m-%d"))
    open(src_path(slug), "w", encoding="utf-8").write(text)
    write_cache(slug, fetch_issues_safe(slug))
    build(slug)
    print(f"→ {page_url(slug)}  (publish: board.py publish {slug})")


def fetch_issues_safe(slug: str) -> list[dict]:
    try:
        return fetch_issues(slug)
    except SystemExit:
        print("board: gh fetch failed, using empty cache", file=sys.stderr)
        return []


def cmd_comments(args):
    if args.refresh or not os.path.exists(cache_path(args.slug)):
        comments = fetch_issues(args.slug)
        write_cache(args.slug, comments)
    else:
        comments = read_cache(args.slug)["comments"]
    open_c = [c for c in comments if c["state"] == "open"]
    if not open_c:
        print(f"no open comments on {args.slug}"
              f" ({len(comments) - len(open_c)} resolved)")
        return
    meta, body, _ = read_source(args.slug)
    blocks = {b["bid"]: b for b in number_blocks(parse_blocks(body)) if b.get("bid")}
    for c in sorted(open_c, key=lambda x: (x["bid"], x["number"])):
        b = blocks.get(c["bid"])
        label = (b.get("raw") or "")[:70].replace("\n", " ") if b else "[block gone]"
        drift = " [text changed]" if b and c["hash"] and b["hash"] != c["hash"] else ""
        print(f"#{c['number']} {c['bid']}{drift}  {label}")
        print(f"    {c['text']}")
        print(f"    {c['url']}")
    print(f"\n{len(open_c)} open · {len(comments) - len(open_c)} resolved · "
          f"source {os.path.relpath(src_path(args.slug), ROOT)}")


def cmd_resolve(args):
    note = args.note or "Addressed."
    sh(["gh", "issue", "comment", str(args.issue), "-R", REPO, "-b", note])
    sh(["gh", "issue", "close", str(args.issue), "-R", REPO, "-c", "resolved in this revision"])
    print(f"#{args.issue} closed — {note}")


def cmd_publish(args):
    slug = args.slug
    meta, body, raw = read_source(slug)
    comments = fetch_issues(slug)          # always fresh: never publish from a stale snapshot
    write_cache(slug, comments)

    rev = int(meta.get("rev", "1"))
    if args.bump:
        rev += 1
        raw2 = re.sub(r"(?m)^rev:\s*\d+\s*$", f"rev: {rev}", raw, count=1)
        open(src_path(slug), "w", encoding="utf-8").write(raw2)

    build(slug)
    build_index()
    html_text = open(out_path(slug), encoding="utf-8").read()

    # conservation gate: every open comment must be rendered somewhere on the page
    open_ids = {c["number"] for c in comments if c["state"] == "open"}
    lost = [n for n in open_ids if f"#{n}<" not in html_text and f">#{n}</span>" not in html_text]
    if lost:
        die(f"refusing to publish: open comments {lost} are not rendered "
            f"(would silently drop them)")

    msg = args.message or f"board/{slug}: r{rev} ({len(open_ids)} open comments)"
    sh(["git", "add", "--", "board", "scripts/board.py"])
    sh(["git", "commit", "-m", msg], check=False)
    sh(["git", "push", "origin", "HEAD:main"])
    print(f"pushed: {msg}")

    url = page_url(slug)
    deadline = time.time() + 300
    while time.time() < deadline:
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) board-publish-check",
                "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=15) as r:
                page = r.read().decode("utf-8", "replace")
            if f"<b>r{rev}</b>" in page and slug in page:
                print(f"live ✓ {url}  r{rev}")
                return
            last = f"page up but stale (wanted r{rev})"
        except Exception as e:
            last = f"{type(e).__name__}: {e}"
        time.sleep(8)
    print(f"pushed but not live yet: {url} — last check: {last}", file=sys.stderr)


def build_index():
    """board/index.html — one link the other two get."""
    rows = []
    if os.path.isdir(SRC):
        for fn in sorted(os.listdir(SRC)):
            if not fn.endswith(".md"):
                continue
            slug = fn[:-3]
            meta, _, _ = read_source(slug)
            cache = read_cache(slug)
            open_n = sum(1 for c in cache.get("comments", []) if c["state"] == "open")
            voices = len({c.get("author") for c in cache.get("comments", []) if c.get("author")})
            rows.append(
                f'<a class="row" href="{slug}/"><span class="t">{html.escape(meta.get("title", slug))}</span>'
                f'<span class="s">{html.escape(meta.get("status",""))} · r{html.escape(meta.get("rev","?"))} '
                f'· {open_n} open · {voices} voices · {html.escape(meta.get("date",""))}</span></a>')
    body = "\n".join(rows) or '<p class="sub">No boards yet.</p>'
    page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>boards · yadavroshan.com.np</title><meta name="robots" content="noindex">
<style>{CSS}
.row{{display:block;padding:.8rem .2rem;border-bottom:1px solid var(--rule);border:0}}
.row .t{{display:block;font:400 1.15rem/1.3 var(--serif);color:var(--ink)}}
.row .s{{display:block;font:400 .72rem/1.5 var(--mono);color:var(--mute)}}
.row:hover .t{{color:var(--gold)}}
</style></head><body><main class="sheet">
<div class="chrome"><b>boards</b><span class="dot">·</span>plans, research and sketches, open for comment
<span class="dot">·</span>{len(rows)} live</div>
{body}
<div class="foot">comment store: GitHub issues · built {now_iso()}</div>
</main></body></html>"""
    os.makedirs(BOARDS, exist_ok=True)
    open(os.path.join(BOARDS, "index.html"), "w", encoding="utf-8").write(page)
    print(f"built board/index.html ({len(rows)} boards)")


def cmd_inbox(args):
    """Every open comment on every board — the proof that nothing was dropped.
    Also flags comments whose board no longer exists (a per-slug query can't see them)."""
    items = fetch_issues(None)
    opens = [c for c in items if c["state"] == "open"]
    if not opens:
        print(f"inbox clear — 0 open ({len(items)} resolved)")
        return
    by_slug: dict[str, list] = {}
    for c in opens:
        by_slug.setdefault(c["slug"], []).append(c)
    for slug in sorted(by_slug):
        live = os.path.exists(src_path(slug))
        flag = "" if live else "  ← BOARD GONE (no source); answer or close by hand"
        print(f"\n{slug}  ({len(by_slug[slug])} open){flag}")
        for c in sorted(by_slug[slug], key=lambda x: x["number"]):
            age = (datetime.now(timezone.utc) - datetime.fromisoformat(
                c["created"].replace("Z", "+00:00"))).days
            print(f"  #{c['number']:<4} {c['bid']:<5} {age:>3}d  @{c.get('author','?'):<16} "
                  f"{c['text'][:90].replace(chr(10), ' ')}")
    print(f"\n{len(opens)} open across {len(by_slug)} board(s)")


def cmd_status(args):
    if not os.path.isdir(SRC):
        print("no boards yet")
        return
    for fn in sorted(os.listdir(SRC)):
        if not fn.endswith(".md"):
            continue
        slug = fn[:-3]
        meta, _, _ = read_source(slug)
        cache = read_cache(slug)
        open_n = sum(1 for c in cache.get("comments", []) if c["state"] == "open")
        built = os.path.exists(out_path(slug))
        print(f"{slug:24s} r{meta.get('rev','?'):<3s}  {meta.get('status','?'):10s}  "
              f"{open_n} open  {'built' if built else 'NOT BUILT'}  {page_url(slug)}")


def main():
    ap = argparse.ArgumentParser(prog="board.py")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("new"); p.add_argument("slug"); p.add_argument("title")
    p.add_argument("--sub", default=""); p.add_argument("--date", default="")
    p.set_defaults(fn=cmd_new)

    p = sub.add_parser("build"); p.add_argument("slug"); p.set_defaults(fn=lambda a: build(a.slug))

    p = sub.add_parser("comments"); p.add_argument("slug"); p.add_argument("--refresh", action="store_true")
    p.set_defaults(fn=cmd_comments)

    p = sub.add_parser("resolve"); p.add_argument("slug"); p.add_argument("issue", type=int)
    p.add_argument("-n", "--note", default=""); p.set_defaults(fn=cmd_resolve)

    p = sub.add_parser("publish"); p.add_argument("slug")
    p.add_argument("-m", "--message", default=""); p.add_argument("--bump", action="store_true")
    p.set_defaults(fn=cmd_publish)

    p = sub.add_parser("status"); p.set_defaults(fn=cmd_status)
    p = sub.add_parser("index"); p.set_defaults(fn=lambda a: build_index())
    p = sub.add_parser("inbox"); p.set_defaults(fn=cmd_inbox)

    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
