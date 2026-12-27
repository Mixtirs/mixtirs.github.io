/* A small terminal for the home page. It reads its content from the page
   itself, so it stays current when the page is edited. No libraries, no globals.
   Everything is built from DOM nodes: typed text is never treated as HTML. */
(function () {
  "use strict";

  const root = document.getElementById("terminal");
  if (!root) return;

  const HOME = "/home/nawaf";
  const CHIPS = ["help", "projects", "skills", "contact"];
  const MAX_BLOCKS = 150; // oldest output is dropped after this many entries

  // ---------- small DOM helpers ----------
  function el(tag, cls, ...kids) {
    const node = document.createElement(tag);
    if (cls) node.className = "trm-" + cls;
    node.append(...kids.filter(k => k !== null && k !== undefined && k !== ""));
    return node;
  }
  const line = (...kids) => el("p", "p", ...kids);
  const muted = text => el("span", "muted", text);
  const strong = text => el("strong", "strong", text);

  function link(href, text) {
    const a = el("a", "link", text);
    a.href = href;
    if (/^https?:/i.test(href)) { a.target = "_blank"; a.rel = "noopener"; }
    return a;
  }
  // Looks like a link, runs a command
  function runButton(command, text) {
    const b = el("button", "run", text);
    b.type = "button";
    b.addEventListener("click", () => run(command));
    return b;
  }
  // Two columns: short label, longer value
  function pairs(list, cls) {
    const dl = el("dl", "pairs" + (cls ? " trm-" + cls : ""));
    for (const [key, value] of list) dl.append(el("div", "pair", el("dt", "key", key), el("dd", "val", value)));
    return dl;
  }

  // ---------- reading the page ----------
  const clean = node => (node ? node.textContent.replace(/\s+/g, " ").trim() : "");
  const pageText = selector => clean(document.querySelector(selector));

  function readRows(sectionId) {
    return [...document.querySelectorAll("#" + sectionId + " .row")].map(row => {
      const links = [...row.querySelectorAll("a[href]")].filter(a => /^https?:$/.test(a.protocol));
      const linkText = links.map(clean).join(" ");
      return {
        label: clean(row.querySelector(".k")),
        title: clean(row.querySelector("h3")),
        text: [...row.querySelectorAll("p")].map(clean).filter(t => t && t !== linkText),
        tags: [...row.querySelectorAll(".tags span")].map(clean).filter(Boolean),
        links: links.map(a => ({ href: a.href, text: clean(a) || a.getAttribute("aria-label") || a.hostname }))
      };
    });
  }
  const projects = () => readRows("projects").filter(p => p.title);
  const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const ownerName = () => pageText(".site .me") || "Nawaf Alsarraf";

  // ---------- asking the page to do things ----------
  function navigate(id) {
    const a = document.createElement("a");
    a.href = "#" + id;
    a.hidden = true;
    document.body.append(a);
    input.blur();
    a.click();
    a.remove();
  }
  const tell = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

  // ---------- printing ----------
  const missing = what => print(line("Sorry, there's no " + what + " section on the page right now."));

  function printRow(row) {
    const block = el("div", "entry");
    if (row.title) block.append(line(strong(row.title)));
    if (row.label) block.append(line(muted(row.label)));
    row.text.forEach(t => block.append(line(t)));
    if (row.tags.length) block.append(line(muted(row.tags.join(", "))));
    row.links.forEach(l => block.append(line(link(l.href, l.text))));
    print(block);
  }
  function printSection(id, what) {
    const rows = readRows(id);
    if (!rows.length) return missing(what);
    rows.forEach(printRow);
  }

  function printProject(query) {
    const all = projects();
    if (!all.length) return missing("projects");
    const q = slug(query.replace(/\.txt$/i, ""));
    if (!q) return print(line("Which one? Try ", runButton("open 1", "open 1"), ", or ", runButton("projects", "projects"), " for the list."));
    const found = (/^\d+$/.test(q) && all[q - 1])
      || all.find(p => slug(p.title) === q)
      || all.find(p => slug(p.title).includes(q));
    if (!found) return print(line("No project called \u201c" + query + "\u201d. Type ", runButton("projects", "projects"), " for the list."));
    printRow(found);
  }

  // ---------- files ----------
  // Each file simply shows the output of the command with the same name.
  const FILES = ["about", "now", "experience", "education", "skills", "achievements", "log", "contact"];
  let cwd = ""; // "" is home, "projects" is the one folder

  // Turns "~/projects/x.txt", "../about.txt" and so on into { dir, file }, or null
  function resolve(path) {
    let p = path.trim();
    let parts = cwd ? [cwd] : [];
    if (p === "~" || p.startsWith("~/")) { parts = []; p = p.slice(1); }
    else if (p === HOME || p.startsWith(HOME + "/")) { parts = []; p = p.slice(HOME.length); }
    else if (p.startsWith("/")) return null;
    for (const part of p.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") { if (!parts.length) return null; parts.pop(); }
      else parts.push(part.toLowerCase());
    }
    if (parts[0] === "projects" && parts.length <= 2) return { dir: "projects", file: parts[1] || "" };
    if (parts.length <= 1) return { dir: "", file: parts[0] || "" };
    return null;
  }
  const filesIn = dir => dir === "projects"
    ? projects().map(p => slug(p.title) + ".txt")
    : FILES.map(f => f + ".txt").concat("projects/");
  const noFile = (cmd, path) => print(line(cmd + ": " + path + ": no such file or folder"));

  // ---------- commands ----------
  const commands = new Map();
  const aliases = new Map();
  // Only commands with help text are listed by "help"
  function command(names, help, action) {
    const [name, ...others] = names.split(" ");
    commands.set(name, { help, action });
    others.forEach(o => aliases.set(o, name));
  }

  command("help ?", "show this list", () => {
    print(pairs([...commands].filter(([, c]) => c.help).map(([name, c]) => [name, c.help]), "help"));
    print(line(muted("Tab completes, the up and down arrows recall, Escape leaves. A few commands aren't listed.")));
  });
  command("about", "who Nawaf is", () => {
    const parts = [pageText(".h-hero .role"), pageText(".h-hero .intro")].filter(Boolean);
    if (!parts.length) return missing("introduction");
    print(line(strong(ownerName())));
    parts.forEach(t => print(line(t)));
  });
  command("now", "current focus", () => printSection("now", "\u201cnow\u201d"));
  command("projects", "things Nawaf has built", () => {
    const all = projects();
    if (!all.length) return missing("projects");
    const list = el("ol", "list");
    all.forEach((p, i) => list.append(el("li", "item",
      el("span", "num", String(i + 1)),
      el("span", "val", runButton("open " + (i + 1), p.title), p.label ? muted("  " + p.label) : ""))));
    print(list);
    print(line(muted("Type open and a name or number for details.")));
  });
  command("open", "one project, by name or number", arg => printProject(arg));
  command("experience work", "work history", () => printSection("experience", "experience"));
  command("education", "schools and degrees", () => printSection("education", "education"));
  command("skills", "tools and languages", () => {
    const rows = readRows("skills");
    if (!rows.length) return missing("skills");
    print(pairs(rows.map(r => [r.label, r.tags.join(", ") || r.text.join(" ")])));
  });
  command("achievements", "competition results", () => printSection("achievements", "achievements"));
  command("log", "the learning log", () => printSection("log", "learning log"));
  command("contact", "how to get in touch", () => {
    const links = [...document.querySelectorAll("footer nav[aria-label=Contact] a")];
    if (!links.length) return missing("contact");
    print(pairs(links.map(a => {
      const href = a.getAttribute("href") || "";
      // Email stays plain text: mail links don't open everywhere this page is shown
      if (/^mailto:/i.test(href)) return ["Email", href.slice(7).split("?")[0]];
      return [clean(a), link(a.href, a.href.replace(/^https?:\/\/(www\.)?|\/$/g, ""))];
    })));
  });
  command("briefing", "today's Morning Briefing", () => {
    print(line("Opening the Morning Briefing."));
    navigate("today");
  });
  command("sudoku", "go and play one", () => {
    if (!document.getElementById("offclock")) return missing("\u201coff the clock\u201d");
    print(line("Off to the puzzles."));
    navigate("offclock");
  });
  command("theme", "dark, light, or switch", arg => {
    const want = arg.toLowerCase() || "toggle";
    if (!["dark", "light", "toggle"].includes(want)) return print(line("Try theme dark or theme light."));
    tell("site:theme", want);
    const mode = want === "toggle" ? document.documentElement.dataset.mode : want;
    print(line(mode ? "The page is now " + mode + ". This window stays dark." : "Switched the page's theme."));
  });
  command("whoami", "a fair question", () => {
    print(line("A visitor, and a welcome one."));
    print(line("This is " + ownerName() + "'s site. Type ", runButton("about", "about"), " to meet the owner."));
  });
  command("neofetch", "the home server at a glance", () => {
    const server = projects().find(p => /server/i.test(p.title));
    const serverText = server ? server.text.join(" ") : "";
    const job = readRows("experience")[0];
    const since = /since (\w+ \d{4})/i.exec(serverText);
    const car = /\d{4} Nissan 370Z/i.exec(pageText("#offclock"));
    const system = ["Ubuntu Server", "CasaOS"].filter(s => serverText.includes(s)).join(" + ");
    const info = [
      ["Owner", ownerName()],
      ["Work", job && job.title],
      ["Host", server && server.title],
      ["System", system],
      ["Up since", since && since[1]],
      ...readRows("skills").filter(r => r.tags.length).map(r => [r.label, r.tags.join(", ")]),
      ["Garage", car && car[0]]
    ].filter(([, value]) => value);
    const art = el("pre", "art", "|\\    |\n| \\   |\n|  \\  |\n|   \\ |\n|    \\|");
    art.setAttribute("aria-hidden", "true");
    print(el("div", "fetch", art, pairs(info)));
  });

  command("ls dir", "list files; try ls projects/", arg => {
    const path = arg.split(/\s+/).filter(a => !a.startsWith("-")).join(" ");
    const at = resolve(path);
    const isFolder = at && !at.file;
    if (!isFolder) return at && filesIn(at.dir).includes(at.file) ? print(line(at.file)) : noFile("ls", path);
    const names = filesIn(at.dir);
    if (!names.length) return print(line(muted("This folder is empty.")));
    const list = el("ul", "files");
    names.forEach(n => list.append(el("li", "", runButton(
      n.endsWith("/") ? "ls ~/" + n : "cat ~/" + (at.dir ? at.dir + "/" : "") + n, n))));
    print(list);
  });
  command("cat less more", "read a file, like cat about.txt", arg => {
    if (!arg) return print(line("Which file? Type ", runButton("ls", "ls"), " to see them."));
    const at = resolve(arg);
    if (at && !at.file) return print(line("cat: " + arg + ": that's a folder. Try ls " + arg));
    const file = at && [at.file, at.file + ".txt"].find(f => filesIn(at.dir).includes(f));
    if (!file) return noFile("cat", arg);
    if (at.dir) printProject(file);
    else commands.get(file.slice(0, -4)).action("");
  });
  command("cd", "change folder", arg => {
    const at = resolve(arg || "~");
    if (!at) return print(line("cd: " + arg + ": that's as far as this little disk goes"));
    if (at.file) return noFile("cd", arg);
    cwd = at.dir;
    title.textContent = "nawaf@home-server: " + shortPath();
    promptPath.textContent = shortPath();
  });
  command("pwd", "where you are", () => print(line(HOME + (cwd ? "/" + cwd : ""))));
  command("date", "the time where you are", () =>
    print(line(new Date().toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" }))));
  command("echo", "say it back", arg => print(line(arg || "\u00a0")));
  command("history", "what you've typed", () => {
    const list = el("ol", "list");
    past.forEach((h, i) => list.append(el("li", "item", el("span", "num", String(i + 1)), el("span", "val", h))));
    print(list);
  });
  command("clear cls", "empty this window (Ctrl+L)", () => out.replaceChildren());

  // Not listed in help
  command("exit quit logout", "", () => {
    print(line("Nothing to close here. The rest of the page is all yours."));
    input.blur();
  });
  command("sudo", "", arg => print(line(
    !arg ? "sudo what?"
      : /^make me a sandwich$/i.test(arg) ? "Fine. One sandwich, with root privileges."
      : "Visitors aren't in the sudoers file. Your secret is safe, though.")));
  command("make", "", arg => print(line(
    /^me a sandwich$/i.test(arg) ? "The kitchen needs more authority than that." : "make: nothing to be done")));
  command("rm", "", arg => print(line(
    /^-\w*(rf|fr)\w*\s+(--no-preserve-root\s+)?[/~*]/i.test(arg)
      ? "Nice try. Everything is still here."
      : "rm: this site is read-only")));
  command("370z", "", () => {
    const car = readRows("offclock").find(r => /370z/i.test(r.text.join(" ")));
    if (!car) return print(line("The garage is empty right now."));
    car.text.forEach(t => print(line(t)));
    print(line(muted("This terminal has fewer horses, but it starts every morning.")));
  });

  // ---------- nearest match for typos ----------
  // Edit distance, counting two swapped letters as one mistake
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  function suggest(word) {
    if (word.length > 20) return null;
    const names = [...commands].filter(([, c]) => c.help).map(([name]) => name);
    const prefix = word.length > 1 && names.find(n => n.startsWith(word));
    if (prefix) return prefix;
    const best = names.map(n => [distance(word, n), n]).sort((x, y) => x[0] - y[0])[0];
    return best[0] <= (word.length < 4 ? 1 : 2) ? best[1] : null;
  }

  // ---------- window ----------
  const shortPath = () => (cwd ? "~/" + cwd : "~");
  const title = el("p", "title", "nawaf@home-server: ~");
  const out = el("div", "out");
  const promptPath = el("span", "path", "~");
  const input = el("input", "input");
  const label = el("label", "label", "Terminal command");
  const inputLine = el("div", "line", el("span", "prompt", promptPath, " $"), label, input);
  const chips = el("div", "chips");

  out.setAttribute("role", "log");
  out.setAttribute("aria-live", "polite");
  out.setAttribute("aria-label", "Terminal output");
  out.tabIndex = 0; // so the keyboard can scroll it
  input.type = "text";
  input.id = "trm-input";
  label.htmlFor = input.id;
  input.maxLength = 300;
  input.spellcheck = false;
  input.autocomplete = "off";
  input.setAttribute("autocapitalize", "none");
  input.setAttribute("autocorrect", "off");
  input.setAttribute("enterkeyhint", "go");
  inputLine.querySelector(".trm-prompt").setAttribute("aria-hidden", "true");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "Commands to try");
  CHIPS.forEach(name => {
    const chip = el("button", "chip", name);
    chip.type = "button";
    chip.addEventListener("click", () => run(name));
    chips.append(chip);
  });

  function print(node) { out.append(node); }

  // ---------- running a command ----------
  const past = [];
  let pastIndex = 0; // equals past.length while typing something new
  let draft = "";

  function run(text) {
    const typed = text.trim();
    const echo = el("p", "cmd", el("span", "prompt", shortPath() + " $ "), typed);
    print(echo);
    if (typed) {
      if (past[past.length - 1] !== typed) past.push(typed);
      const [, word, arg] = /^(\S+)\s*([\s\S]*)$/.exec(typed);
      const name = word.toLowerCase();
      const found = commands.get(name) || commands.get(aliases.get(name));
      if (found) found.action(arg);
      else {
        const near = suggest(name);
        print(near
          ? line(word + ": command not found. Did you mean ", runButton(near, near), "?")
          : line(word + ": command not found. Type ", runButton("help", "help"), " for the list."));
      }
    }
    pastIndex = past.length;
    draft = "";
    while (out.children.length > MAX_BLOCKS) out.firstChild.remove();
    showFrom(echo);
  }

  // Scrolls only this box: to the end, or to the command itself if its answer is taller than the box
  function showFrom(node) {
    out.scrollTop = out.scrollHeight;
    if (!node.isConnected) return;
    const hidden = out.getBoundingClientRect().top + 8 - node.getBoundingClientRect().top;
    if (hidden > 0) out.scrollTop -= hidden;
  }

  // ---------- Tab completion ----------
  function options(value) {
    const space = value.indexOf(" ");
    if (space < 0) {
      const names = [...commands].filter(([, c]) => c.help).map(([name]) => name);
      return { head: "", part: value, all: names };
    }
    const name = value.slice(0, space).toLowerCase();
    const part = value.slice(space + 1).trimStart();
    let all = [];
    if (name === "open") all = projects().map(p => p.title);
    else if (name === "theme") all = ["dark", "light"];
    else if (name === "cd") all = cwd ? [".."] : ["projects/"];
    else if (name === "cat" || name === "ls") {
      const folder = /^(~\/)?projects\//i.exec(part);
      all = folder ? filesIn("projects").map(f => folder[0] + f) : filesIn(cwd);
    }
    return { head: value.slice(0, space) + " ", part, all };
  }

  let listedFor = null; // the text whose options were just listed

  // Returns true if it did something; if not, Tab moves focus as usual
  function complete() {
    const value = input.value;
    if (!value.trim()) return false;
    const { head, part, all } = options(value);
    const low = part.toLowerCase();
    const hits = all.filter(a => a.toLowerCase().startsWith(low));
    if (!hits.length) return false;
    let common = hits[0];
    while (!hits.every(h => h.toLowerCase().startsWith(common.toLowerCase()))) common = common.slice(0, -1);
    if (common.length > part.length) {
      input.value = head + common;
      return true;
    }
    if (hits.length === 1 || listedFor === value) return false;
    const list = line(muted(hits.join("   ")));
    print(list);
    showFrom(list);
    listedFor = value;
    return true;
  }

  // ---------- keyboard ----------
  function recall(step) {
    if (!past.length) return;
    if (pastIndex === past.length) draft = input.value;
    pastIndex = Math.max(0, Math.min(past.length, pastIndex + step));
    input.value = pastIndex === past.length ? draft : past[pastIndex];
    input.setSelectionRange(input.value.length, input.value.length);
  }

  input.addEventListener("keydown", e => {
    e.stopPropagation(); // the page has single-key shortcuts
    if (e.isComposing) return;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    let handled = true;
    if (e.key === "Enter") { const text = input.value; input.value = ""; run(text); }
    else if (e.key === "Tab" && plain && !e.shiftKey) handled = complete();
    else if (e.key === "ArrowUp" && plain) recall(-1);
    else if (e.key === "ArrowDown" && plain) recall(1);
    else if (e.key === "PageUp") out.scrollTop -= out.clientHeight * 0.8;
    else if (e.key === "PageDown") out.scrollTop += out.clientHeight * 0.8;
    else if (e.key.toLowerCase() === "l" && e.ctrlKey && !e.metaKey && !e.altKey) out.replaceChildren();
    else if (e.key === "Escape") input.blur();
    else handled = false;
    if (handled) e.preventDefault();
    if (e.key !== "Tab") listedFor = null;
  });

  // With a mouse, clicking empty space in the output puts the cursor in the input.
  // Not on touch, where it would open the keyboard, and not while selecting text.
  out.addEventListener("click", e => {
    if (e.target.closest("a, button") || !matchMedia("(pointer: fine)").matches) return;
    if (String(getSelection())) return;
    input.focus({ preventScroll: true });
  });

  // The page asks for the terminal
  document.addEventListener("site:terminal", () => {
    if (!root.getClientRects().length) navigate("home"); // the home page is hidden
    input.focus({ preventScroll: true });
    root.scrollIntoView({ block: "center" });
  });

  // ---------- start ----------
  const welcome = line("Hello, and welcome to " + ownerName() + "'s corner of the internet.");
  out.append(welcome, line("Type help, or pick a command below."));
  root.replaceChildren(el("div", "win", title, out, inputLine, chips));
})();
