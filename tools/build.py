"""Offline Org export. Only the named evidence files are copied to the public site."""
import csv
import re
import shutil
import subprocess
import sys
import tempfile
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

OUT = Path("public")
REPORTS = sorted(Path("reports").glob("*.org"))
POSTS = ("blog2", "blog")  # Newest first. Keep unpublished drafts out of the build.
PAGES = [Path(f"{p}.org") for p in ("index", *POSTS, "metadata", "access", "trust", "methods", "changes", "CONTRIBUTING")] + REPORTS
SOURCES = [Path(p) for p in ("artifacts.csv", "traffic.csv", "requests.csv", "background.csv", "survey.md", "evidence.md", "opt-outs.md",
                             "desktop-review.md", "experiments/compare.py", "experiments/background.py", "experiments/loopback.sb",
                             "experiments/antigravity.mjs", "experiments/cursor.mjs", "experiments/cursor-fields.cjs",
                             "experiments/targets.py", "experiments/sift.mjs", "codex-controls.csv",
                             "experiments/codex_git.py", "codex-git.csv",
                             "experiments/codex_mcp.py", "codex-mcp.csv",
                             "experiments/gemini_id.py", "gemini-id.csv", "experiments/copilot_headers.py",
                             "experiments/collector.py", "collector.csv", "experiments/mac_ids.mjs",
                             "experiments/codex_context.py",
                             "experiments/vscode_profile.mjs", "experiments/vscode_repo_info.mjs",
                             "experiments/cursor_presence.mjs", "experiments/cursor_edit_history.mjs",
                             "experiments/cursor_privacy.mjs",
                             "experiments/antigravity_workspace.mjs",
                             "experiments/gemini_surface.py",
                             "experiments/pi_bug_report.mjs",
                             "experiments/devin_cli.py",
                             "experiments/devin_desktop.mjs",
                             "experiments/grok_desktop.mjs", "experiments/grok_cli.py", "grok-titles.csv",
                             "screenshots/grok-build-unchecked.png", "screenshots/grok-build-checked.png",
                             "screenshots/cursor-web-sharing.png",
                             "experiments/cursor_browser.mjs",
                             "experiments/chatgpt_chrome.mjs",
                             "experiments/claude_chrome.mjs",
                             "experiments/shiffbot.mjs",
                             "experiments/cursor_history.mjs", "experiments/cursor_process.mjs")]
NAV = {"index": "Reports", "bloglist": "Blog", "metadata": "Compare", "methods": "Methods"}


def require(valid, message):
    if not valid:
        raise SystemExit(message)


def ratings():
    entries = re.findall(r"^\|\s*\[\[file:reports/([\w-]+)\.org\]\[.+?\]\]\s*\|\s*"
                         r"([🔴🟡🟢—]) (.+?)\s*\|", Path("index.org").read_text(), re.M)
    require(sorted(name for name, _, _ in entries) == sorted(p.stem for p in REPORTS),
            "RATE01 Give each report one index row with a rating symbol and scope, such as 🟡 HTTP.")
    return {name: (color, escape(scope)) for name, color, scope in entries}


def rating(symbol, scope):
    return render_dots(f'<a class="rating" href="methods.html#ratings">{symbol} {scope}</a>', labeled=True)


def render_dots(body, *, labeled=False):
    for symbol, level, description in (
        ("🔴", "high", "Persistent tracking after opt-out or invasive default"),
        ("🟡", "optional", "Tracking with an opt-out"),
        ("🟢", "minimal", "Little or no tracking by default"),
    ):
        attrs = f'role="img" aria-label="{description}" title="{description}"' if labeled else 'aria-hidden="true"'
        dot = f'<span class="dot {level}" {attrs}></span>'
        body = body.replace(symbol, dot)
    return body


def wrapper(page, title, body, label, kind):
    section = "bloglist" if page in POSTS else page
    links = " ".join(f'<a href="{key}.html"{" aria-current=true" if key == section else ""}>{text}</a>'
                     for key, text in NAV.items())
    title = escape(title)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><link rel="stylesheet" href="style.css">
<title>{title} · Awful AI Tools</title></head>
<body class="{kind}">
<header><a class="brand" href="index.html"><em>Awful</em> AI Tools</a><nav>{links}</nav></header>
<main><div class="label">{label}</div><h1>{title}</h1>{body}</main>
<footer><a href="mailto:austin@awfulaitools.com">Austin Theriault · austin@awfulaitools.com</a>
<a href="https://github.com/ajbt200128/awful-ai-tools">GitHub</a>
<a href="contributing.html">Submit evidence</a></footer>
</body></html>"""


def blog_entry(page, meta, body):
    summary = re.match(r"\s*(<p>\s*<b>TL;DR</b>.*?</p>)", body, re.S)
    require(summary and meta.get("author"),
            "BLOG01 Give each published post a #+author and start the first paragraph with *TL;DR*.")
    return (f'<article><h2><a href="{page}.html">{escape(meta["title"])}</a></h2>'
            f'<div class="label">{escape(meta["date"])} · {escape(meta["author"])}</div>'
            f'{summary[1]}</article>')


def ledger(pins, records):
    entries = []
    for pin in pins:
        require(pin in records, "PIN01 Unknown release. Check #+pins against artifacts.csv.")
        row = records[pin]
        entries.append(f'<li id="{pin}"><a href="{escape(row["url"])}">{escape(row["release"])}</a>'
                       f' · <a href="artifacts.csv.html#L{row["line"]}">ledger</a>'
                       f'<code>SHA-256 {row["sha256"]}</code></li>')
    return '<h2 id="releases"><a href="#releases">Pinned releases</a></h2><ul class="pins">' + "".join(entries) + "</ul>"


def metadata_cell(label, client, page, mark, legend):
    require(re.fullmatch("·|–|(?:◇[◆↓]?|[◆↓●])†?", mark),
            "GRID05 Check the symbols in metadata.org against the legend.")
    meaning = escape(", ".join(legend[s] for s in mark))
    if mark == "·":
        return f'<td aria-label="{meaning}">·</td>'
    title = f"{escape(client)} · {escape(label)} · {meaning}"
    return f'<td><a href="{page}" title="{title}" aria-label="{title}">{mark}</a></td>'


def metadata_table(body):
    table = re.fullmatch(r"(.*?)<table>(.*?)<tbody>(.*?)</tbody>\s*</table>(.*)", body, re.S)
    require(table, "GRID06 Restore the Org table and header divider in metadata.org.")
    intro, header, rows, notes = table.groups()
    legend = dict(re.findall(r"<li>(\S) ([^<]+)</li>", intro))
    clients = re.findall(r'<a href="([\w-]+\.html)">([^<]+)</a>', header)
    require(sorted(page for page, _ in clients) == sorted(p.stem + ".html" for p in REPORTS),
            "GRID01 Link each client report once in the metadata.org header.")
    require(legend.keys() == set("◆↓●◇–·†"), "GRID02 Restore the seven metadata.org legend entries.")
    out = [intro, '<div class="grid" role="region" aria-label="Metadata by client" tabindex="0"><table>',
           header, "<tbody>"]
    for row in re.findall(r"<tr>(.*?)</tr>", rows, re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row)
        require(len(cells) == len(clients) + 1, "GRID03 Supply one mark per client in each metadata.org row.")
        label, *marks = cells
        if label.startswith("<b>"):
            require(set(marks) == {"&nbsp;"}, "GRID04 Leave cells beside metadata section headings empty.")
            out.append(f'<tr class="group"><th colspan="{len(clients) + 1}">{label}</th></tr>')
            continue
        key = re.sub("[^a-z0-9]+", "-", label.lower()).strip("-")
        out.append(f'<tr id="{key}"><th scope="row"><a href="#{key}">{label}</a></th>')
        out.extend(metadata_cell(label, client, page, mark, legend) for (page, client), mark in zip(clients, marks))
        out.append("</tr>")
    return "".join(out) + "</tbody></table></div>" + notes


def request_page(path):
    body = ['<p><a href="background.csv.html">Background requests and handshakes</a> · This table covers prompt POSTs. A match means the ID equaled the value in that '
            'test profile. A dash means the field does not apply. <a href="methods.html">Field guide</a></p>',
            '<table class="requests"><thead><tr id="L1"><th>#</th><th>Request</th><th>Control</th>'
            '<th>Primary ID</th><th>Turn body</th><th>Turn header</th><th>Path</th></tr></thead><tbody>']
    with path.open() as stream:
        for n, row in enumerate(csv.DictReader(stream), 2):
            key = escape(row["request"])
            cells = "".join(f'<td>{escape(row[k])}</td>' for k in
                            ("control", "primary_id", "turn_body", "turn_header", "cwd"))
            body.append(f'<tr id="L{n}"><td><a href="#L{n}">{n}</a></td>'
                        f'<td><a id="{key}" href="#{key}">{key}</a></td>{cells}</tr>')
    return wrapper(path.name, "Request records", "".join(body) + "</tbody></table>",
                   'Evidence &nbsp; / &nbsp; <a href="requests.csv">Raw CSV</a>', "source")


def background_page(path, reports):
    body = ['<p>One row per result within a run. ID and prompt show literal matches. A dash means no comparison. '
            'Count includes retries. <a href="methods.html#background-requests">Test details</a> · '
            '<a href="requests.csv.html">Prompt comparison</a></p>',
            '<table class="background"><thead><tr id="L1"><th>#</th><th>Client</th><th>Destination</th>'
            '<th>ID</th><th>Prompt</th><th>Events</th><th>Count</th></tr></thead><tbody>']
    with path.open() as stream:
        for n, row in enumerate(csv.DictReader(stream), 2):
            client = escape(row["pin"])
            body.append(f'<tr id="L{n}"><td><a href="#L{n}">{n}</a></td>'
                        f'<td><a href="{reports[client]}.html#{client}">{client}</a> · {escape(row["control"])}</td>'
                        f'<td>{escape(row["host"])}<br><code>{escape(row["route"])}</code></td>')
            for key, label in (("profile_id", "ID"), ("prompt_marker", "Prompt"), ("events", "Events"), ("requests", "Count")):
                body.append(f'<td data-label="{label}">{escape(row[key])}</td>')
            body.append("</tr>")
    return wrapper(path.name, "Background requests and handshakes", "".join(body) + "</tbody></table>",
                   'Evidence &nbsp; / &nbsp; <a href="background.csv">Raw CSV</a>', "source")


def source_page(path, reports):
    if path.name == "background.csv":
        return background_page(path, reports)
    if path.name == "requests.csv":
        return request_page(path)
    lines = []
    for number, line in enumerate(path.read_text().splitlines(), 1):
        anchor = f"L{number}"
        lines.append(f'<div id="{anchor}"><a href="#{anchor}">{number}</a><code>{escape(line)}</code></div>')
    body = '<section class="lines">' + "\n".join(lines) + "</section>"
    return wrapper(path.name, str(path), body, f'Evidence &nbsp; / &nbsp; <a href="{path.name}">Raw file</a>', "source")


class Links(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = set()
        self.links = set()
        self.feed(path.read_text())

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if "id" in fields:
            require(fields["id"] not in self.ids, "LINK01 Duplicate anchor. Give repeated headings distinct CUSTOM_IDs.")
            self.ids.add(fields["id"])
        if "href" in fields:
            self.links.add(fields["href"])
        if tag == "img":
            self.links.add(fields["src"])


def check_site(folder):
    pages = {p.name: Links(p) for p in folder.glob("*.html")}
    for page, doc in pages.items():
        for link in doc.links:
            url = urlsplit(link)
            if url.scheme == "https" or link == "mailto:austin@awfulaitools.com":
                continue
            target = url.path or page
            require(not url.scheme and not url.netloc and target == Path(target).name and (folder / target).is_file(),
                    f"LINK02 Check the local file reference in {page}.")
            if url.fragment:
                require(target in pages and url.fragment in pages[target].ids,
                        f"LINK03 Check the anchor or line reference in {page}.")
    require(all(p.stem + ".html" in pages["index.html"].links for p in REPORTS),
            "LINK04 Add every report to the index.org table.")
    require(all(p.stem + ".html" in pages["trust.html"].links for p in REPORTS),
            "LINK05 Link each report to its vendor disclosure in trust.org.")


def build(folder):
    with open("artifacts.csv") as manifest:
        rows = list(csv.DictReader(manifest))
    records = {row["pin"]: dict(row, line=i) for i, row in enumerate(rows, 2)}
    require(len(records) == len(rows) and all(re.fullmatch("[0-9a-f]{64}", r["sha256"]) and
            r["url"].startswith("https://") and re.fullmatch("[a-z0-9-]+", r["pin"]) and
            (not r["revision"] or re.fullmatch("[0-9a-f]{40}", r["revision"])) for r in rows),
            "PIN02 Check release keys, HTTPS addresses, SHA-256 and source revisions.")
    for source in PAGES:
        require(not re.search(r"^\s*#\+(?:include|setupfile|call|bind|begin_export|html):?|@@html:|\{\{\{eval",
                              source.read_text(), re.I | re.M),
                f"ORG01 Remove external includes, evaluation and raw HTML directives from {source.name}.")
    subprocess.run(["emacs", "-Q", "--batch", "-l", "tools/export.el", str(folder), *PAGES],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    grades = ratings()
    reports = {}
    posts = []
    for source in PAGES:
        meta = dict(re.findall(r"^#\+([a-z]+): (.+)$", source.read_text(), re.M))
        require("title" in meta and "date" in meta, f"ORG02 Supply #+title and #+date in {source.name}.")
        page = source.stem.lower()
        export = folder / source.name
        body = export.read_text()
        export.unlink()
        kind = {"index": "front", "trust": "trust", "access": "access"}.get(page, "article")
        label = "U.S. only &nbsp; / &nbsp; " + escape(meta["date"])
        if "author" in meta:
            label = escape(meta["author"]) + " &nbsp; / &nbsp; " + label
        if page in POSTS:
            posts.append(blog_entry(page, meta, body))
        if page == "metadata":
            body = metadata_table(body)
            kind = "comparison"
        if page == "index":
            for color, scope in set(grades.values()):
                cell = f">{color} {scope}</td>"
                require(cell in body, "RATE02 Use plain text for each rating scope in index.org.")
                body = body.replace(cell, f">{rating(color, scope)}</td>")
        if source in REPORTS:
            pins = meta.get("pins", "").split()
            require(pins, f"PIN03 Add #+pins to {source.name}.")
            body += ledger(pins, records)
            reports.update(dict.fromkeys(pins, page))
            label = f'<span class="grade">{rating(*grades[page])}</span>{label}'
        content = wrapper(page, meta.get("headline", meta["title"]), render_dots(body), label, kind)
        (folder / f"{page}.html").write_text(content)
    (folder / "bloglist.html").write_text(wrapper("bloglist", "Blog", "".join(posts), "U.S. only", "article bloglist"))
    require(reports.keys() == records.keys(), "PIN04 Reference every pinned release on a report page.")
    for source in SOURCES:
        shutil.copyfile(source, folder / source.name)
        if source.suffix != ".png":
            (folder / f"{source.name}.html").write_text(source_page(source, reports))
    shutil.copyfile("tools/style.css", folder / "style.css")
    check_site(folder)


def main():
    with tempfile.TemporaryDirectory() as directory:
        build(Path(directory))
        OUT.mkdir(exist_ok=True)
        shutil.copytree(directory, OUT, dirs_exist_ok=True)
        if "--package" in sys.argv:
            # Exclude stale files and local additions in the preview directory.
            shutil.make_archive("awful-ai-tools", "zip", directory)
    print(f"Verified {len(REPORTS)} reports and all local references in public/.")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError:
        sys.exit("SITE01 Org export stopped. Check Emacs, Org and the last edited document.")
    except OSError:
        sys.exit("SITE02 Cannot read, run or write build files. Check Emacs, inputs and output permissions.")
    except (KeyError, csv.Error, UnicodeError):
        sys.exit("SITE03 Cannot read a source record. Check CSV headings and UTF-8 encoding.")
    except Exception:
        sys.exit("SITE04 Build incomplete for an unknown reason. Check the tool versions and last source change.")
