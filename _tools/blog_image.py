#!/usr/bin/env python3
"""Makes the picture for a daily blog post with Cloudflare's FLUX, through the /photo route of api.davenab.com.

    python3 _tools/blog_image.py _tools/blog/posts/YYYY-MM-DD-slug.md

The agent writes `image_prompt:`, `image_alt:` and (optionally) `image_caption:` in the post's header. This script
makes the picture, saves it as a WebP in assets/img/blog/ and puts the picture line after the opening paragraph.
A picture is a bonus: if anything goes wrong it prints a warning and leaves the post without one (exit 0).

The /photo route only answers devices whose key has a file _tools/write-devices/<SHA-256 of the key>.txt on main.
The key here comes from a repository secret (PHOTO_SECRET, the same token the agent uses), so the first run adds
that file itself, pushes it and waits for GitHub to serve it. Delete the file to switch the agent's pictures off.
Needs Pillow (pip install pillow). Standard library otherwise.
"""
import base64, hashlib, io, json, os, random, re, subprocess, sys, time, urllib.error, urllib.request

API = os.environ.get("PHOTO_API", "https://api.davenab.com/photo")
DEVICES = "_tools/write-devices"
IMG_DIR = "assets/img/blog"


def warn(msg):
    print(f"::warning::Picture skipped: {msg}")
    sys.exit(0)


def header(text):
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    if not m:
        warn("the post has no header block")
    meta = {}
    for ln in m.group(1).split("\n"):
        k, sep, v = ln.partition(":")
        if sep:
            v = v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                v = v[1:-1]
            meta[k.strip().lower()] = v
    return m.group(1), m.group(2), meta


def register(key_hash):
    """Adds the device file for this key on main (once), so the /photo route lets the agent in."""
    path = f"{DEVICES}/{key_hash}.txt"
    if os.path.isfile(path):
        return False
    os.makedirs(DEVICES, exist_ok=True)
    open(path, "w").write("Added by the daily blog agent (blog_image.py). Delete this file to stop it making pictures.\n")
    run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True)
    run("git", "add", path)
    run("git", "commit", "-m", "Let the daily blog agent make post pictures with FLUX")
    for i in range(4):
        try:
            run("git", "pull", "--rebase", "--autostash", "--quiet", "origin", "main")  # the agent's build leaves changed files
            run("git", "push", "--quiet", "origin", "HEAD:main")
            return True
        except subprocess.CalledProcessError as e:
            print("push failed, trying again:", e.stderr.strip()[:200])
            time.sleep(4 * (i + 1))
    warn("could not add the device file to main")


def ask(key, prompt, fresh):
    """Returns the base64 picture, or stops with a warning. A new device file can take a few minutes to be served."""
    for attempt in range(14):
        body = json.dumps({"key": key, "prompt": prompt, "seed": random.randrange(10**9)}).encode()
        req = urllib.request.Request(API, data=body, headers={"Content-Type": "application/json", "User-Agent": "davenab-blog-agent"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                j = json.load(r)
            if j.get("image"):
                return j["image"]
            warn("the photo service sent no picture")
        except urllib.error.HTTPError as e:
            if e.code == 401 and fresh and attempt < 13:
                print("device file not served yet, waiting 30 s")
                time.sleep(30)
                continue
            try:
                why = json.load(e).get("error", "")
            except Exception:
                why = ""
            warn(f"the photo service answered {e.code} {why}".strip())
        except Exception as e:
            warn(f"the photo service could not be reached ({type(e).__name__})")
    warn("the device file was not accepted in time")


def main(post):
    text = open(post, encoding="utf-8").read().replace("\r\n", "\n")
    head, body, meta = header(text)
    prompt, alt = meta.get("image_prompt", ""), meta.get("image_alt", "")
    if not prompt:
        print("No image_prompt in the post header: no picture.")
        return
    if "](/assets/img/blog/" in body:
        print("The post already has a picture.")
        return
    if len(prompt) < 20 or not alt:
        warn("image_prompt must be a full sentence and image_alt is required")
    secret = os.environ.get("PHOTO_SECRET", "")
    if not secret:
        warn("PHOTO_SECRET is not set")
    try:
        from PIL import Image
    except ImportError:
        warn("Pillow is not installed")
    key = hashlib.sha256(("davenab-blog-agent|" + secret).encode()).hexdigest()
    fresh = register(hashlib.sha256(key.encode()).hexdigest())
    img = Image.open(io.BytesIO(base64.b64decode(ask(key, prompt, fresh)))).convert("RGB")
    img.thumbnail((1536, 864))
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=82, method=6)  # a new file has no camera or location data
    data = buf.getvalue()
    slug = re.sub(r"^\d{4}-\d{2}-\d{2}-", "", os.path.basename(post)[:-3])[:50].strip("-")
    name = f"{slug}-{hashlib.sha256(data).hexdigest()[:8]}-{img.width}x{img.height}.webp"
    cap = re.sub(r'["\[\]]', "", meta.get("image_caption", "")).strip() or "Image made with AI."
    alt = re.sub(r'["\[\]]', "", alt).strip()
    line = f'![{alt}](/{IMG_DIR}/{name} "{cap}")'
    paras = re.split(r"\n\s*\n", body.strip("\n"), maxsplit=1)
    new_body = paras[0] + "\n\n" + line + ("\n\n" + paras[1] if len(paras) > 1 else "") + "\n"
    os.makedirs(IMG_DIR, exist_ok=True)
    open(os.path.join(IMG_DIR, name), "wb").write(data)
    open(post, "w", encoding="utf-8").write(f"---\n{head}\n---\n{new_body}")
    print(f"Picture added: {IMG_DIR}/{name} ({len(data) // 1024} KB)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    main(sys.argv[1])
