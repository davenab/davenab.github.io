#!/usr/bin/env python3
"""Blog engine for davenab.com (standard library only).

Posts are Markdown files in _tools/blog/posts/, named YYYY-MM-DD-slug.md, with a small header:

    ---
    title: ...
    description: ...
    date: 2026-12-08
    category: For Teachers        (exactly "For Teachers" or "For Students")
    pillar: ielts                 (ielts | general-english | eap | academic-literacy)
    ai: true                      (true when the post teaches a practical AI workflow)
    tags: IELTS Writing, AI feedback
    source: dave                  (only on posts Dave wrote himself in /write/; leave it out for the daily agent)
    aihelp: true                  (only with source: dave, when he wants the "drafted with AI help" note)
    ---

Posts with "source: dave" follow lighter rules (OWN_* below): the style and link rules exist to keep the
agent in check, not Dave.

_tools/build.py imports this file and writes /blog/, /blog/<slug>/, /blog/feed.xml and the blog lines of
/sitemap.xml. A post that breaks the rules makes the build fail, so a broken post can never go live.

Command line (from the repo root):
    python3 _tools/blog.py audit   # what was posted, which category and pillar come next
    python3 _tools/blog.py check   # validate every post without building
"""
import os, re, sys, html, json, hashlib, datetime, email.utils

POSTS_DIR = os.path.join("_tools", "blog", "posts")
CATS = {  # exact frontmatter value -> (slug used by the filter, short label)
    "For Teachers": ("teachers", "For teachers"),
    "For Students": ("students", "For students"),
}
PILLARS = {
    "ielts": "IELTS",
    "general-english": "General English",
    "eap": "Academic English",
    "academic-literacy": "Academic literacy",
}
# Rules the build enforces (the agent's SKILL.md explains the reasons)
TITLE_MAX, DESC_MIN, DESC_MAX, WORDS_MIN, WORDS_MAX = 70, 90, 165, 700, 2200
# Dave's own posts. /write/md.js has the same numbers: change both together.
OWN_TITLE_MIN, OWN_TITLE_MAX, OWN_DESC_MIN, OWN_DESC_MAX, OWN_WORDS_MIN, OWN_WORDS_MAX = 10, 90, 50, 165, 100, 5000
BANNED = ["in today's rapidly", "in today’s rapidly", "rapidly evolving", "artificial intelligence is transforming", "delve", "game-changer",
          "game changer", "unlock the power", "ever-evolving", "in conclusion,", "it's important to note", "it’s important to note"]


# A picture is a line of its own: ![description](/assets/img/blog/name-1200x800.webp "optional caption").
# /write/ makes the files (resized, location data removed) and puts the size in the name.
IMG = re.compile(r'^!\[([^\]]*)\]\((/assets/img/blog/[a-z0-9-]+\.(?:webp|jpg))(?:\s+"([^"]*)")?\)\s*$')


class BlogError(Exception):
    pass


def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "section"


# ------------------------------------------------------------------ reading posts
def parse_post(path):
    name = os.path.basename(path)
    m = re.match(r"^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$", name)
    if not m:
        raise BlogError(f"{name}: file name must be YYYY-MM-DD-url-slug.md (lowercase letters, numbers and hyphens)")
    raw = open(path, encoding="utf-8").read().replace("\r\n", "\n")
    fm = re.match(r"^---\n(.*?)\n---\n?(.*)$", raw, re.S)
    if not fm:
        raise BlogError(f"{name}: the file must start with a --- header block")
    meta = {}
    for ln in fm.group(1).split("\n"):
        if not ln.strip() or ln.lstrip().startswith("#"):
            continue
        k, sep, v = ln.partition(":")
        if not sep:
            raise BlogError(f"{name}: header line without a colon: {ln!r}")
        v = v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        meta[k.strip().lower()] = v
    body = fm.group(2).strip("\n")
    return name, m.group(1), m.group(2), meta, body


def no_images(md):
    return "\n".join("" if IMG.match(ln) else ln for ln in md.split("\n"))


def images(md):
    """[(alt, path, caption)] in order, ignoring code blocks."""
    t = re.sub(r"```.*?```", " ", md, flags=re.S)
    return [m.groups() for m in map(IMG.match, t.split("\n")) if m]


def image_size(path):
    m = re.search(r"-(\d+)x(\d+)\.\w+$", path)
    return (int(m.group(1)), int(m.group(2))) if m else None


def count_words(md):
    t = re.sub(r"```.*?```", " ", no_images(md), flags=re.S)  # code blocks (prompts) and pictures do not count towards length
    t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
    return len(re.findall(r"[A-Za-z0-9’'-]+", t))


def inner_links(md):
    t = re.sub(r"```.*?```", " ", no_images(md), flags=re.S)
    t = re.sub(r"`[^`]*`", " ", t)
    return re.findall(r"\[[^\]]+\]\(([^)\s]+)\)", t)


def file_version(path):
    """Git's id for the file. /write/ compares it with the live page to know when a post is really online."""
    data = open(path, "rb").read()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def load_posts(roots=(".",)):
    posts, errs = [], []
    d = POSTS_DIR
    files = sorted(f for f in os.listdir(d) if f.endswith(".md")) if os.path.isdir(d) else []
    for f in files:
        try:
            fp = os.path.join(d, f)
            p = _validate(*parse_post(fp))
            p["version"] = file_version(fp)
            posts.append(p)
        except BlogError as e:
            errs.append(str(e))
    slugs = {}
    for p in posts:
        if p["slug"] in slugs:
            errs.append(f"{p['file']}: slug {p['slug']!r} is already used by {slugs[p['slug']]}")
        slugs[p["slug"]] = p["file"]
    titles = {}
    for p in posts:
        k = p["title"].lower()
        if k in titles:
            errs.append(f"{p['file']}: same title as {titles[k]}")
        titles[k] = p["file"]
    for p in posts:  # internal links must point to real pages
        for u in inner_links(p["body"]):
            err = _check_link(u, slugs, roots)
            if err:
                errs.append(f"{p['file']}: {err}")
        for _, src, _ in images(p["body"]):
            if not any(os.path.isfile(os.path.join(r, src.lstrip("/"))) for r in roots):
                errs.append(f"{p['file']}: picture {src} does not exist")
    if errs:
        raise BlogError("\n".join(errs))
    posts.sort(key=lambda p: (p["date"], p["file"]), reverse=True)
    return posts


def _check_link(u, slugs, roots):
    if u.startswith("https://") or u.startswith("mailto:"):
        return None
    if not u.startswith("/"):
        return f"link {u!r} must be a full https:// address or start with / (for a page on this site)"
    path = re.split(r"[?#]", u, maxsplit=1)[0].lstrip("/")
    if path == "" or path == "blog/":
        return None
    m = re.match(r"^blog/([^/]+)/?$", path)
    if m:
        return None if m.group(1) in slugs else f"internal link {u!r}: no blog post with that slug"
    for r in roots:
        if os.path.isfile(os.path.join(r, path)) or os.path.isfile(os.path.join(r, path.rstrip("/"), "index.html")):
            return None
    return f"internal link {u!r} does not match any page on the site"


def _validate(name, date_s, slug, meta, body):
    e = lambda msg: BlogError(f"{name}: {msg}")
    for k in ("title", "description", "date", "category", "pillar"):
        if not meta.get(k):
            raise e(f"missing header field '{k}'")
    try:
        date = datetime.date.fromisoformat(meta["date"])
    except ValueError:
        raise e("date must look like 2026-12-08")
    if meta["date"] != date_s:
        raise e(f"header date {meta['date']} does not match the file name date {date_s}")
    if date > datetime.date.today() + datetime.timedelta(days=1):
        raise e("date is in the future")
    if meta["category"] not in CATS:
        raise e(f"category must be exactly 'For Teachers' or 'For Students' (got {meta['category']!r})")
    if meta["pillar"] not in PILLARS:
        raise e(f"pillar must be one of: {', '.join(PILLARS)}")
    ai = meta.get("ai", "false").lower()
    if ai not in ("true", "false"):
        raise e("ai must be true or false")
    title, desc = meta["title"], meta["description"]
    own = meta.get("source", "").lower() == "dave"
    if own:
        if not OWN_TITLE_MIN <= len(title) <= OWN_TITLE_MAX:
            raise e(f"title is {len(title)} characters; keep it between {OWN_TITLE_MIN} and {OWN_TITLE_MAX}")
        if not OWN_DESC_MIN <= len(desc) <= OWN_DESC_MAX:
            raise e(f"description is {len(desc)} characters; keep it between {OWN_DESC_MIN} and {OWN_DESC_MAX}")
    elif not 25 <= len(title) <= TITLE_MAX:
        raise e(f"title is {len(title)} characters; keep it between 25 and {TITLE_MAX} (aim for 50-60)")
    if not own and not DESC_MIN <= len(desc) <= DESC_MAX:
        raise e(f"description is {len(desc)} characters; keep it between {DESC_MIN} and {DESC_MAX} (aim for 140-155)")
    if re.search(r"^# ", body, re.M):
        raise e("do not use a '# ' heading in the body: the page title comes from the header. Start sections with '## '")
    if "![" in re.sub(r"```.*?```", " ", no_images(body), flags=re.S):
        raise e('a picture must be on its own line, like ![description](/assets/img/blog/name.webp "optional caption")')
    if any(not alt.strip() for alt, _, _ in images(body)):
        raise e("every picture needs a description between ![ and ]")
    if not own and re.search(r"<[a-zA-Z/!]", re.sub(r"```.*?```", "", body, flags=re.S)):
        raise e("raw HTML is not allowed in posts; use Markdown")
    low = (title + " " + desc + " " + body).lower()
    for b in ([] if own else BANNED):
        if b in low:
            raise e(f"avoid the stock phrase {b!r}")
    if not own and "—" in title + desc + body:
        raise e("no em dashes (—); use a full stop, comma or colon instead")
    n = count_words(body)
    if own and not OWN_WORDS_MIN <= n <= OWN_WORDS_MAX:
        raise e(f"body is {n} words; it must be {OWN_WORDS_MIN}-{OWN_WORDS_MAX}")
    if not own and not WORDS_MIN <= n <= WORDS_MAX:
        raise e(f"body is {n} words; it must be {WORDS_MIN}-{WORDS_MAX} (aim for 900-1500)")
    links = inner_links(body)
    if not own and sum(1 for u in links if u.startswith("/")) < 2:
        raise e("add at least 2 internal links to pages on this site, written like [text](/apps/)")
    if not own and not any(u.startswith("https://") for u in links):
        raise e("add at least 1 link to an official or research source (https://...)")
    if not own and not re.search(r"^## ", body, re.M):
        raise e("use '## ' subheadings so readers can scan the post")
    cs, cl = CATS[meta["category"]]
    return {
        "file": name, "slug": slug, "date": date, "title": title, "desc": desc, "category": meta["category"], "cslug": cs, "clabel": cl,
        "own": own, "aihelp": not own or meta.get("aihelp", "false").lower() == "true",
        "pillar": meta["pillar"], "plabel": PILLARS[meta["pillar"]], "ai": ai == "true", "body": body, "words": n,
        "minutes": max(1, round(n / 200)), "tags": [t.strip() for t in meta.get("tags", "").split(",") if t.strip()],
    }


# ------------------------------------------------------------------ Markdown -> HTML
def inline(text, rel):
    codes = []

    def keep(m):
        codes.append(html.escape(m.group(1), quote=False))
        return f"\x00{len(codes) - 1}\x00"

    t = re.sub(r"`([^`]+)`", keep, text)
    t = html.escape(t, quote=False)

    def link(m):
        label, url = m.group(1), html.unescape(m.group(2))
        if url.startswith("/"):
            return f'<a href="{html.escape(rel(url), quote=True)}">{label}</a>'
        if url.startswith("https://") or url.startswith("mailto:"):
            ext = ' target="_blank" rel="noopener"' if url.startswith("https://") else ""
            return f'<a href="{html.escape(url, quote=True)}"{ext}>{label}</a>'
        return label

    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    t = re.sub(r"(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)", r"<em>\1</em>", t)
    return re.sub(r"\x00(\d+)\x00", lambda m: f"<code>{codes[int(m.group(1))]}</code>", t)


_LI = re.compile(r"^(\s*)([-*]|\d+[.)])\s+(.*)$")
_HR = re.compile(r"^(-{3,}|\*{3,})\s*$")
_TSEP = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$")


def _cells(ln):
    ln = ln.strip()
    if ln.startswith("|"): ln = ln[1:]
    if ln.endswith("|"): ln = ln[:-1]
    return [c.strip() for c in ln.split("|")]


def _starts_block(lines, i):
    ln = lines[i]
    return (ln.startswith("```") or re.match(r"^#{1,6}\s", ln) or ln.startswith(">") or _LI.match(ln) or _HR.match(ln) or IMG.match(ln)
            or ("|" in ln and i + 1 < len(lines) and _TSEP.match(lines[i + 1])))


def render(md, rel, ids=None):
    ids = ids if ids is not None else {}
    lines = md.split("\n")
    out, i = [], 0
    while i < len(lines):
        ln = lines[i]
        if not ln.strip():
            i += 1
            continue
        m = re.match(r"^```\s*(\w*)\s*$", ln)
        if m:
            j = i + 1
            while j < len(lines) and not re.match(r"^```\s*$", lines[j]):
                j += 1
            code = html.escape("\n".join(lines[i + 1:j]), quote=False)
            if m.group(1) == "prompt":
                out.append('<div class="pcode"><div class="pcode-bar"><span>Copy-and-paste prompt</span><button type="button" class="pcopy">Copy</button></div>'
                           f'<pre><code>{code}</code></pre></div>')
            else:
                out.append(f"<pre><code>{code}</code></pre>")
            i = j + 1
            continue
        m = re.match(r"^(#{2,4})\s+(.*?)\s*#*\s*$", ln)
        if m:
            lvl, txt = len(m.group(1)), m.group(2)
            base = slugify(re.sub(r"[`*_\[\]()]", "", txt))
            ids[base] = ids.get(base, 0) + 1
            hid = base if ids[base] == 1 else f"{base}-{ids[base]}"
            out.append(f'<h{lvl} id="{hid}">{inline(txt, rel)}</h{lvl}>')
            i += 1
            continue
        if _HR.match(ln):
            out.append("<hr>")
            i += 1
            continue
        m = IMG.match(ln)
        if m:
            alt, src, cap = m.groups()
            size = image_size(src)
            wh = f' width="{size[0]}" height="{size[1]}"' if size else ""
            out.append(f'<figure><img src="{html.escape(rel(src), quote=True)}" alt="{html.escape(alt, quote=True)}"{wh} loading="lazy">'
                       + (f"<figcaption>{inline(cap, rel)}</figcaption>" if cap else "") + "</figure>")
            i += 1
            continue
        if ln.startswith(">"):
            j, inner = i, []
            while j < len(lines) and lines[j].startswith(">"):
                inner.append(re.sub(r"^>\s?", "", lines[j]))
                j += 1
            out.append(f"<blockquote>{render(chr(10).join(inner), rel, ids)}</blockquote>")
            i = j
            continue
        if "|" in ln and i + 1 < len(lines) and _TSEP.match(lines[i + 1]):
            head = _cells(ln)
            j, rows = i + 2, []
            while j < len(lines) and "|" in lines[j] and lines[j].strip():
                rows.append(_cells(lines[j]))
                j += 1
            th = "".join(f"<th>{inline(c, rel)}</th>" for c in head)
            tr = "".join("<tr>" + "".join(f"<td>{inline(c, rel)}</td>" for c in r) + "</tr>" for r in rows)
            out.append(f'<div class="tbl"><table><thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table></div>')
            i = j
            continue
        first = _LI.match(ln)
        if first:
            j, block = i, []
            while j < len(lines):
                if lines[j].strip() == "":
                    k = j + 1
                    while k < len(lines) and not lines[k].strip(): k += 1
                    if k < len(lines) and (_LI.match(lines[k]) or lines[k].startswith("  ")):
                        j = k
                        continue
                    break
                lm = _LI.match(lines[j])
                if lm and len(lm.group(1)) <= len(first.group(1)) and _kind(lm.group(2)) != _kind(first.group(2)):
                    break  # a bullet list followed by a numbered list (or the reverse) is two lists
                if lm or lines[j].startswith(" "):
                    block.append(lines[j])
                    j += 1
                else:
                    break
            out.append(_list(block, rel))
            i = j
            continue
        j, para = i, []
        while j < len(lines) and lines[j].strip() and (j == i or not _starts_block(lines, j)):
            para.append(lines[j].strip())
            j += 1
        out.append(f"<p>{inline(' '.join(para), rel)}</p>")
        i = j
    return "\n".join(out)


def _kind(marker):
    return "ol" if marker[0].isdigit() else "ul"


def _list(block, rel):
    base = len(_LI.match(block[0]).group(1))
    tag = "ol" if re.match(r"\d", _LI.match(block[0]).group(2)) else "ul"
    items = []
    for ln in block:
        m = _LI.match(ln)
        if m and len(m.group(1)) <= base:
            items.append({"text": [m.group(3)], "sub": []})
        elif items:
            if m or items[-1]["sub"]:
                items[-1]["sub"].append(ln)          # nested list (and anything after it)
            else:
                items[-1]["text"].append(ln.strip())  # wrapped continuation of the item text
    html_items = []
    for it in items:
        sub = ""
        if it["sub"]:
            sub_lines = [s[base + 2:] if s.startswith(" " * (base + 2)) else s.lstrip() for s in it["sub"]]
            sub = render("\n".join(sub_lines), rel)
        html_items.append(f"<li>{inline(' '.join(it['text']), rel)}{sub}</li>")
    return f"<{tag}>" + "".join(html_items) + f"</{tag}>"


# ------------------------------------------------------------------ feed, sitemap, audit
SITE = "https://davenab.com/"


def fmt_date(d):
    return f"{d.day} {d.strftime('%b %Y')}"


def write_feed(out, posts):
    items = ""
    for p in posts[:30]:
        url = f"{SITE}blog/{p['slug']}/"
        pub = email.utils.format_datetime(datetime.datetime(p["date"].year, p["date"].month, p["date"].day, 9, 0, tzinfo=datetime.timezone.utc))
        items += (f"<item><title>{html.escape(p['title'])}</title><link>{url}</link><guid isPermaLink=\"true\">{url}</guid><pubDate>{pub}</pubDate>"
                  f"<category>{html.escape(p['category'])}</category><description>{html.escape(p['desc'])}</description></item>\n")
    feed = ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Dave Nab: blog</title>'
            f"<link>{SITE}blog/</link><description>Daily posts on IELTS, General English, Academic English, academic literacy and AI in education, for teachers and students.</description>"
            f"<language>en</language>\n{items}</channel></rss>\n")
    os.makedirs(os.path.join(out, "blog"), exist_ok=True)
    open(os.path.join(out, "blog", "feed.xml"), "w", encoding="utf-8").write(feed)


def write_index(out, posts):
    """/blog/posts.json: the list of published posts that the writing app (/write/) shows."""
    rows = [{"file": p["file"], "slug": p["slug"], "title": p["title"], "date": p["date"].isoformat(), "category": p["category"], "own": p["own"]} for p in posts]
    open(os.path.join(out, "blog", "posts.json"), "w", encoding="utf-8").write(json.dumps(rows, ensure_ascii=False, indent=1) + "\n")


def write_pages(out):
    """/blog/pages.json: every page in the sitemap except blog posts, with its title and description, so that
    Claude in /write/ links to the right one (the paid Vocabulary course is not the free Vocabulary Hub)."""
    rows = []
    for path in re.findall(r"<loc>https://davenab\.com(/[^<]*)", open(os.path.join(out, "sitemap.xml"), encoding="utf-8").read()):
        fp = os.path.join(out, path.strip("/"), "index.html")
        if path.startswith("/blog/") or not os.path.isfile(fp):
            continue
        src = open(fp, encoding="utf-8").read()
        t = re.search(r"<title>([^<]*)", src)
        d = re.search(r'<meta name="description" content="([^"]*)"', src)
        rows.append({"path": path, "title": html.unescape(t.group(1)).strip() if t else "", "description": html.unescape(d.group(1)).strip() if d else ""})
    open(os.path.join(out, "blog", "pages.json"), "w", encoding="utf-8").write(json.dumps(rows, ensure_ascii=False, indent=1) + "\n")


def update_sitemap(out, posts):
    fp = os.path.join(out, "sitemap.xml")
    if not os.path.isfile(fp):
        return
    s = open(fp, encoding="utf-8").read()
    lines = f"  <url><loc>{SITE}blog/</loc></url>\n" + "".join(
        f"  <url><loc>{SITE}blog/{p['slug']}/</loc><lastmod>{p['date'].isoformat()}</lastmod></url>\n" for p in posts)
    block = f"  <!-- blog:start -->\n{lines}  <!-- blog:end -->\n"
    if "<!-- blog:start -->" in s:
        s = re.sub(r"  <!-- blog:start -->.*?<!-- blog:end -->\n", lambda m: block, s, flags=re.S)
    else:
        s = s.replace("</urlset>", block + "</urlset>")
    open(fp, "w", encoding="utf-8").write(s)


def audit(posts):
    today = datetime.date.today()
    print(f"Today (server date): {today.isoformat()}   Posts so far: {len(posts)}")
    auto = [p for p in posts if not p["own"]]  # Dave's own posts do not change the agent's rotation
    if auto:
        last = auto[0]
        nxt = "For Students" if last["category"] == "For Teachers" else "For Teachers"
        print(f"Most recent automatic post: {last['date']} [{last['category']}] {last['slug']}")
        print(f"==> TODAY'S CATEGORY (opposite of the most recent automatic post): {nxt}")
    else:
        print("==> TODAY'S CATEGORY: For Students (no posts yet; start here)")
    recent = auto[:8]
    counts = {k: sum(1 for p in recent if p["pillar"] == k) for k in PILLARS}
    order = list(PILLARS)
    pick = min(order, key=lambda k: (counts[k], order.index(k)))
    print("Pillar use in the last 8 posts: " + ", ".join(f"{k}={v}" for k, v in counts.items()))
    print(f"==> SUGGESTED PILLAR (least used recently): {pick}")
    last10 = auto[:10]
    if last10:
        share = sum(1 for p in last10 if p["ai"]) / len(last10)
        print(f"AI-in-education share of the last {len(last10)} posts: {share:.0%} (target 70% or more)" + ("  ==> include an AI workflow today" if share < 0.7 else ""))
    else:
        print("AI-in-education share: no posts yet (target 70% or more)  ==> include an AI workflow today")
    print("\nAll posts (date | category | pillar | ai | slug | title). Do not repeat these angles:")
    for p in posts:
        print(f"  {p['date']} | {p['category']} | {p['pillar']} | {'ai' if p['ai'] else '--'} | {p['slug']} | {p['title']}")
    if os.path.isfile("sitemap.xml"):
        urls = re.findall(r"<loc>https://davenab\.com/([^<]*)</loc>", open("sitemap.xml", encoding="utf-8").read())
        print("\nSite pages you can link to with /path/ links (non-blog):")
        print("  " + "  ".join("/" + u for u in urls if u and not u.startswith("blog/")))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "audit"
    try:
        P = load_posts()
    except BlogError as err:
        print("BLOG ERRORS:\n" + str(err))
        sys.exit(1)
    if cmd == "audit":
        audit(P)
    elif cmd == "check":
        print(f"OK: {len(P)} post(s) valid")
    else:
        print(__doc__)
        sys.exit(2)
