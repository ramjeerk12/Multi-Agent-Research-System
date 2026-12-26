const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const AGENTS = ["search", "reader", "writer", "critic"];
const MESSAGES = {
  search: "Searching the web for recent information…",
  reader: "Reading the most relevant page…",
  writer: "Writing your report…",
  critic: "Checking the report for weak spots…",
};

let run = blank("");
let controller = null;
let timerId = null;
let renderQueued = false;
let history_ = [];

function blank(topic) {
  return { topic, search_results: "", scraped_content: "", report: "", feedback: "", sources: [] };
}

/* ---------- rendering ---------- */
function markdown(el, text, emptyText) {
  if (!text) { el.innerHTML = ""; el.append(Object.assign(document.createElement("p"), { className: "empty", textContent: emptyText })); return; }
  // Agent output includes scraped web text, so it is always sanitised.
  if (window.marked && window.DOMPurify) {
    el.innerHTML = DOMPurify.sanitize(marked.parse(text), { FORBID_TAGS: ["img", "style", "form"] });
    el.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
  } else {
    el.textContent = text;
    el.style.whiteSpace = "pre-wrap";
  }
}

function render() {
  renderQueued = false;
  markdown($("#panel-report"), run.report, "The report appears here as the Writer types it.");
  markdown($("#panel-critic"), run.feedback, "The Critic reviews the report after it is written.");
  markdown($("#panel-search"), run.search_results, "Search notes appear after step 1.");
  markdown($("#panel-reader"), run.scraped_content, "Scraped text appears after step 2.");
  renderSources();

  const words = run.report.trim() ? run.report.trim().split(/\s+/).length : 0;
  $("#words").textContent = words.toLocaleString();
  $("#readTime").textContent = `${Math.ceil(words / 220)} min`;
  $("#srcCount").textContent = run.sources.length;
  ["#copyBtn", "#mdBtn", "#pdfBtn", "#speakBtn"].forEach((id) => ($(id).disabled = !words));

  $("#toc").replaceChildren(...$$("#panel-report h1, #panel-report h2, #panel-report h3").map((h, i) => {
    h.id = `section-${i}`;
    return Object.assign(document.createElement("a"), { href: `#section-${i}`, textContent: h.textContent });
  }));
}

function queueRender() {
  if (!renderQueued) { renderQueued = true; setTimeout(render, 80); }
}

function renderSources() {
  const box = $("#panel-sources");
  if (!run.sources.length) { box.innerHTML = '<p class="empty">No links found yet.</p>'; return; }
  const list = document.createElement("ol");
  list.className = "src";
  for (const url of run.sources) {
    let host;
    try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) continue; host = u.hostname.replace(/^www\./, ""); }
    catch { continue; }
    const li = document.createElement("li");
    li.append(
      Object.assign(document.createElement("b"), { textContent: host }),
      Object.assign(document.createElement("a"), { href: url, textContent: url, target: "_blank", rel: "noopener noreferrer" }),
    );
    list.append(li);
  }
  box.replaceChildren(list);
}

// Reads "Score: 8/10", "8.5 / 10" or "85/100" from the critic's text.
function showScore() {
  const m = run.feedback.match(/(?:score|rating)\D{0,20}?(\d+(?:\.\d+)?)\s*\/\s*(100|10)\b/i)
         || run.feedback.match(/(\d+(?:\.\d+)?)\s*\/\s*(100|10)\b/);
  const ok = m && +m[1] <= +m[2];
  $("#score").hidden = !ok;
  $("#arc").style.strokeDashoffset = 327;
  if (!ok) return;
  $("#scoreText").textContent = `${m[1]}/${m[2]}`;
  setTimeout(() => ($("#arc").style.strokeDashoffset = 327 * (1 - m[1] / m[2])), 60);
}

/* ---------- relay animation ---------- */
function setAgent(name, state, label) {
  const li = $(`li[data-agent=${name}]`);
  li.className = state;
  li.querySelector(".status").textContent = label;
  if (state === "active") {
    const pct = (AGENTS.indexOf(name) / 3) * 100;
    $("#fill").style.width = $("#parcel").style.left = `${pct}%`;
  }
}

function resetStage() {
  AGENTS.forEach((a) => setAgent(a, "", "Waiting"));
  $("#fill").style.width = $("#parcel").style.left = "0%";
  $("#timer").textContent = "00:00";
}

const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function selectTab(name) {
  $$("[role=tab]").forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === name));
  $$(".panel").forEach((p) => (p.hidden = p.id !== `panel-${name}`));
}

/* ---------- running the pipeline ---------- */
function setRunning(on) {
  $("#runBtn").hidden = on;
  $("#stopBtn").hidden = !on;
  $("#topic").disabled = on;
  $("#historyBtn").disabled = on;
  $$("#chips button").forEach((b) => (b.disabled = on));
  $(".stage").classList.toggle("running", on);
  if (!on) { clearInterval(timerId); controller = null; $("#panel-report").classList.remove("writing"); }
}

async function start(topic) {
  speechSynthesis?.cancel();
  run = blank(topic);
  controller = new AbortController();
  resetStage();
  setRunning(true);
  $("#results").hidden = false;
  $("#score").hidden = true;
  selectTab("report");
  render();
  $(".stage").scrollIntoView({ behavior: "smooth" });

  const t0 = Date.now();
  timerId = setInterval(() => ($("#timer").textContent = clock((Date.now() - t0) / 1000)), 500);
  let finished = false;

  try {
    const res = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(typeof body.detail === "string" ? body.detail : `Server returned ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop();
      for (const chunk of chunks) {
        if (!chunk.startsWith("data: ")) continue;
        const event = JSON.parse(chunk.slice(6));
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "complete") finished = true;
        handle(event);
      }
    }
    if (!finished) throw new Error("The connection closed before the run finished. Check the server terminal.");
  } catch (err) {
    const stopped = err.name === "AbortError";
    $$(".agents li.active").forEach((li) => setAgent(li.dataset.agent, "failed", stopped ? "Stopped" : "Failed"));
    $("#stageMsg").textContent = stopped ? "Research stopped." : `Run failed: ${err.message}`;
  } finally {
    setRunning(false);
    render();
    loadHistory();
  }
}

const KEYS = { search: "search_results", reader: "scraped_content", writer: "report", critic: "feedback" };

function handle(e) {
  if (e.type === "start") {
    setAgent(e.agent, "active", "Working");
    $("#stageMsg").textContent = MESSAGES[e.agent];
    $("#panel-report").classList.toggle("writing", e.agent === "writer");
  } else if (e.type === "token") {
    run[KEYS[e.agent]] += e.text;
    queueRender();
  } else if (e.type === "done") {
    run[KEYS[e.agent]] = e.output;
    if (e.sources) run.sources = e.sources;
    setAgent(e.agent, "done", e.skipped ? "Skipped" : "Done");
    $("#panel-report").classList.remove("writing");
    render();
    if (e.agent === "critic") showScore();
  } else if (e.type === "complete") {
    $("#stageMsg").textContent = "Report ready and saved to history.";
    toast("Report ready");
  }
}

/* ---------- history ---------- */
async function loadHistory() {
  try { history_ = await (await fetch("/api/history")).json(); renderHistory(); } catch { /* server down */ }
}

function renderHistory() {
  const q = $("#filter").value.toLowerCase();
  const items = history_.filter((r) => r.topic.toLowerCase().includes(q)).map((r) => {
    const li = document.createElement("li");
    const open = Object.assign(document.createElement("button"), { className: "open-run", textContent: r.topic });
    open.append(Object.assign(document.createElement("small"), {
      textContent: `${new Date(r.created * 1000).toLocaleString()}, took ${clock(r.duration)}`,
    }));
    open.onclick = () => openRun(r.id);
    const del = Object.assign(document.createElement("button"), { className: "btn quiet", textContent: "Delete" });
    del.onclick = async () => {
      if (!confirm(`Delete "${r.topic}"?`)) return;
      await fetch(`/api/history/${r.id}`, { method: "DELETE" });
      toast("Deleted");
      loadHistory();
    };
    li.append(open, del);
    return li;
  });
  if (!items.length) items.push(Object.assign(document.createElement("li"), {
    textContent: q ? "No topics match that search." : "Finished reports are saved here. Start your first research.",
  }));
  $("#historyList").replaceChildren(...items);
}

async function openRun(id) {
  const res = await fetch(`/api/history/${id}`);
  if (!res.ok) return toast("Could not open that report");
  const saved = await res.json();
  speechSynthesis?.cancel();
  run = { ...blank(saved.topic), ...saved.data };
  $("#topic").value = saved.topic;
  resetStage();
  AGENTS.forEach((a) => setAgent(a, "done", "Done"));
  $("#fill").style.width = "100%";
  $("#timer").textContent = clock(saved.duration);
  $("#stageMsg").textContent = "Opened from history.";
  $("#results").hidden = false;
  selectTab("report");
  render();
  showScore();
  toggleDrawer(false);
  $("#results").scrollIntoView({ behavior: "smooth" });
}

function toggleDrawer(open) {
  $("#drawer").classList.toggle("open", open);
  $("#drawer").inert = !open;
  (open ? $("#filter") : $("#historyBtn")).focus({ preventScroll: true });
}

/* ---------- small features ---------- */
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.id);
  toast.id = setTimeout(() => t.classList.remove("show"), 2200);
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("#themeBtn").textContent = theme === "dark" ? "Light mode" : "Dark mode";
  try { localStorage.setItem("relay-light-theme", theme); } catch {}
}

const fullMarkdown = () => [
  run.report,
  run.feedback && `\n\n---\n\n## Critic review\n\n${run.feedback}`,
  run.sources.length && `\n\n## Sources\n\n${run.sources.map((u) => `- ${u}`).join("\n")}`,
].filter(Boolean).join("");

$("#copyBtn").onclick = async () => {
  try { await navigator.clipboard.writeText(run.report); toast("Report copied"); }
  catch { toast("Your browser blocked copying"); }
};
$("#mdBtn").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([fullMarkdown()], { type: "text/markdown" }));
  a.download = `${run.topic.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60) || "report"}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("#pdfBtn").onclick = () => { selectTab("report"); window.print(); };
$("#speakBtn").onclick = () => {
  if (!window.speechSynthesis) return toast("Read aloud is not supported in this browser");
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); $("#speakBtn").textContent = "Read aloud"; return; }
  // Short chunks, because some browsers cut off long utterances.
  const parts = $("#panel-report").innerText.match(/[^.!?\n]+[.!?]*/g) || [];
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (i === parts.length - 1) u.onend = () => ($("#speakBtn").textContent = "Read aloud");
    speechSynthesis.speak(u);
  });
  $("#speakBtn").textContent = "Stop reading";
};

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  $("#micBtn").hidden = false;
  $("#micBtn").onclick = () => {
    if (controller) return;
    const rec = new Recognition();
    rec.lang = "en-IN";
    rec.onstart = () => ($("#micBtn").textContent = "Listening…");
    rec.onend = () => ($("#micBtn").textContent = "Speak");
    rec.onerror = () => toast("Could not hear you. Check microphone permission.");
    rec.onresult = (e) => { $("#topic").value = e.results[0][0].transcript; grow(); };
    rec.start();
  };
}

/* ---------- wiring ---------- */
const grow = () => { const t = $("#topic"); t.style.height = "auto"; t.style.height = `${t.scrollHeight}px`; };
$("#topic").addEventListener("input", grow);
$("#topic").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#form").requestSubmit(); }
});
$("#form").onsubmit = (e) => {
  e.preventDefault();
  const topic = $("#topic").value.trim();
  if (controller) return;
  if (topic.length < 3) { toast("Type a topic of at least 3 characters"); return $("#topic").focus(); }
  start(topic);
};
$("#stopBtn").onclick = () => controller?.abort();
$$("#chips button").forEach((b) => (b.onclick = () => { $("#topic").value = b.textContent; grow(); $("#topic").focus(); }));
$$("[role=tab]").forEach((t) => (t.onclick = () => selectTab(t.dataset.tab)));
$("#historyBtn").onclick = () => { loadHistory(); toggleDrawer(true); };
$("#closeBtn").onclick = () => toggleDrawer(false);
$("#filter").oninput = renderHistory;
$("#themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#drawer").classList.contains("open")) toggleDrawer(false);
  if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $("#topic").focus(); }
});

let saved;
try { saved = localStorage.getItem("relay-light-theme"); } catch {}
setTheme(saved || "light");

fetch("/api/health").then((r) => r.json()).then((h) => {
  if (h.demo) { $("#banner").hidden = false; $("#banner").textContent = "Demo mode: sample text only. Run python run.py to use your own agents."; }
  if (h.ok) return;
  $("#banner").hidden = false;
  $("#banner").textContent = `Your agents could not be loaded. Fix this and restart the server:\n${h.error}`;
  $("#runBtn").disabled = true;
}).catch(() => {});
loadHistory();
