#!/usr/bin/env python3
"""Fail-closed static validation of the built public archive. Standard library only."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, unquote

ROOT = Path("dist")
ORIGIN = "https://chestcoafterdark.com"
errors = []

def check(ok, message):
    if not ok:
        errors.append(message)

class Meta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = False
        self.description = False
        self.canonical = []
        self.links = []
        self.icons = []
        self.robots = []
        self.og_urls = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title":
            self.title = True
        if tag == "meta" and a.get("name") == "description" and a.get("content", "").strip():
            self.description = True
        if tag == "meta" and a.get("name") == "robots":
            self.robots.append(a.get("content", ""))
        if tag == "meta" and a.get("property") == "og:url":
            self.og_urls.append(a.get("content", ""))
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical.append(a.get("href"))
        if tag in ("a", "img", "script", "audio", "source"):
            key = "href" if tag == "a" else "src"
            if a.get(key):
                self.links.append(a[key])
        if tag == "link" and "icon" in a.get("rel", ""):
            self.icons.append(a.get("href", ""))

def file_for_url(url):
    u = urlparse(url)
    if u.scheme != "https" or u.netloc != "chestcoafterdark.com" or u.query:
        return None
    p = unquote(u.path)
    if ".." in Path(p).parts or "\\x00" in p or "\\\\" in p:
        return None
    relative = p.lstrip("/")
    target = ROOT / relative
    if p.endswith("/"):
        target = target / "index.html"
    return target

check((ROOT / "index.html").is_file(), "Missing homepage")
check((ROOT / "404.html").is_file(), "Missing branded 404")
check((ROOT / ".nojekyll").is_file(), "Missing .nojekyll")
check((ROOT / "sw.js").is_file(), "Missing service worker")
check((ROOT / "manifest.webmanifest").is_file(), "Missing PWA manifest")
check((ROOT / "app-release.json").is_file(), "Missing app release metadata")
if (ROOT / "app-release.json").is_file():
    release = json.loads((ROOT / "app-release.json").read_text())
    check(bool(re.fullmatch(r"[0-9a-f]{40}", release.get("version", ""))), "App release not linked to the deployed commit")
    check(release.get("iconRevision") == "5", "Unexpected app icon revision")
check((ROOT / "robots.txt").is_file(), "Missing robots.txt")
check((ROOT / "sitemap.xml").is_file(), "Missing sitemap")
if (ROOT / "manifest.webmanifest").is_file():
    manifest = json.loads((ROOT / "manifest.webmanifest").read_text())
    check(manifest.get("display") == "standalone", "PWA must be standalone")
    check(manifest.get("start_url"), "PWA missing start_url")
    check(manifest.get("scope"), "PWA missing scope")
    check(manifest.get("id") == manifest.get("start_url") == manifest.get("scope"), "PWA identity changed")
    check(all("?rev=5" in icon.get("src", "") for icon in manifest.get("icons", [])), "PWA icon URLs not revisioned")
    icons = manifest.get("icons", [])
    for size in ("192x192", "512x512"):
        matches = [i for i in icons if size in i.get("sizes", "")]
        check(bool(matches), "Missing PWA icon " + size)
        for icon in matches:
            target = ROOT / icon.get("src", "").split("?")[0].lstrip("/")
            check(target.is_file(), "Missing PWA icon asset " + str(target))
    check(any("maskable" in i.get("purpose", "") for i in icons), "Missing maskable PWA icon")

urls = []
if (ROOT / "sitemap.xml").is_file():
    try:
        tree = ET.parse(ROOT / "sitemap.xml")
        urls = [node.text for node in tree.findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
        check(len(urls) >= 40, "Sitemap unexpectedly small")
        check(len(urls) == len(set(urls)), "Duplicate sitemap URLs")
        check(all(url and url.startswith(ORIGIN + "/") for url in urls), "Sitemap contains off-domain or invalid URLs")
        check(ORIGIN + "/" in urls, "Sitemap missing homepage")
        check(ORIGIN + "/cases/" in urls, "Sitemap missing case index")
    except ET.ParseError as exc:
        errors.append("Invalid sitemap XML: " + str(exc))
for url in urls:
    target = file_for_url(url or "")
    check(target is not None and target.is_file(), "Missing sitemap target: " + str(url))
    if target is None or not target.is_file():
        continue
    page = Meta()
    page.feed(target.read_text(encoding="utf-8"))
    check(page.title, "Missing title: " + str(url))
    check(page.canonical == [url], "Wrong canonical: " + str(url))
    check(not any("noindex" in rule.lower() for rule in page.robots), "Indexed sitemap page marked noindex: " + str(url))
    if page.og_urls:
        check(page.og_urls == [url], "Open Graph URL does not match canonical: " + str(url))
    # Some archive index pages intentionally omit a description; enforce it for individual case pages.
    if re.search(r"/cases/cada-\d+/$", url):
        check(page.description, "Missing case description: " + str(url))
    for link in page.links:
        parsed = urlparse(link)
        if parsed.scheme or parsed.netloc:
            if parsed.scheme != "https" or parsed.netloc != "chestcoafterdark.com":
                continue  # External links are outside this static build.
        elif not link.startswith("/") or link.startswith("//"):
            continue
        relative = unquote(parsed.path).lstrip("/")
        if not relative:
            continue  # Homepage fragment or root URL.
        if ".." in Path(relative).parts:
            check(False, "Unsafe internal link: " + link + " on " + str(url))
            continue
        local = ROOT / relative
        if parsed.path.endswith("/"):
            local = local / "index.html"
        check(local.is_file(), "Broken internal asset/link: " + link + " on " + str(url))

if (ROOT / "audio/manifest.json").is_file():
    audio = json.loads((ROOT / "audio/manifest.json").read_text())
    cases = audio.get("cases", {})
    check(len(cases) >= 46, "Audio manifest missing case entries")
    for case in cases.values():
        number = case.get("caseNumber", "").lower()
        mp3 = ROOT / "podcast" / (number + ".mp3")
        check(mp3.is_file() and mp3.stat().st_size > 1024 if mp3.is_file() else False,
              "Missing/empty podcast episode: " + number)
    feed = ROOT / "podcast/feed.xml"
    check(feed.is_file(), "Missing podcast RSS")
    if feed.is_file():
        try:
            channel = ET.parse(feed).getroot().find("channel")
            items = channel.findall("item") if channel is not None else []
            check(len(items) == len(cases), "Podcast RSS item count differs from manifest")
            for item in items:
                enclosure = item.find("enclosure")
                u = enclosure.get("url", "") if enclosure is not None else ""
                target = file_for_url(u)
                check(target is not None and target.is_file(), "Missing podcast enclosure: " + u)
                if target is not None and target.is_file() and enclosure is not None:
                    check(str(target.stat().st_size) == enclosure.get("length"), "Wrong enclosure length: " + u)
                    check(enclosure.get("type") == "audio/mpeg", "Wrong enclosure MIME: " + u)
        except ET.ParseError as exc:
            errors.append("Invalid podcast RSS: " + str(exc))

rules = Path("firestore.rules")
if rules.is_file():
    r = rules.read_text()
    check("allow read, write: if false;" in r, "Firestore default deny missing")
    check("function isAdmin()" in r, "Firestore administrator guard missing")
    check("allow write: if false;" in r, "Firestore protected registry missing")
else:
    errors.append("Missing firestore.rules")

report = {"passed": not errors, "sitemap_pages": len(urls), "errors": errors}
Path("production-validation.json").write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
sys.exit(1 if errors else 0)
