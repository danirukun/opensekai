// Logs Tauri IPC calls of the OpenSekai WebView2 page as JSON lines, through the CDP Network domain.
// Usage: node ipc-watch.js <out.jsonl> [command,command,...]
// With no command list it logs every ipc.localhost call. A command that repeats is logged at most once per second;
// each line has the request body, the response body (both cut to 2000 chars) and the count since the last line.
// Run it as a background vmpal_exec job; it stops when the page closes.
const fs = require("fs");
const [out, list] = process.argv.slice(2);
const only = list ? new Set(list.split(",")) : null;
(async () => {
  const pages = await (await fetch("http://127.0.0.1:9222/json")).json();
  const page = pages.find(p => p.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 10; const waits = new Map(), reqs = new Map(), last = new Map(), counts = new Map();
  const call = (method, params) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({id: i, method, params})); });
  const log = o => fs.appendFileSync(out, JSON.stringify({at: Date.now(), ...o}) + "\n");
  ws.onopen = async () => { await call("Network.enable", {maxPostDataSize: 65536}); log({event: "watching"}); };
  ws.onclose = () => { log({event: "closed"}); process.exit(0); };
  ws.onmessage = async ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waits.has(m.id)) { waits.get(m.id)(m.result || m.error); waits.delete(m.id); return; }
    if (m.method === "Network.requestWillBeSent") {
      const url = m.params.request.url;
      if (!url.startsWith("http://ipc.localhost/") || m.params.request.method === "OPTIONS") return;
      const command = url.slice("http://ipc.localhost/".length).split("?")[0];
      if (!only || only.has(command)) reqs.set(m.params.requestId, {command, post: m.params.request.postData || ""});
    }
    if (m.method === "Network.loadingFinished" && reqs.has(m.params.requestId)) {
      const r = reqs.get(m.params.requestId); reqs.delete(m.params.requestId);
      const key = r.command + r.post.slice(0, 40);
      counts.set(key, (counts.get(key) || 0) + 1);
      if (Date.now() - (last.get(key) || 0) < 1000) return;
      last.set(key, Date.now());
      const body = await call("Network.getResponseBody", {requestId: m.params.requestId});
      log({event: "ipc", command: r.command, count: counts.get(key), post: r.post.slice(0, 2000), body: (body && body.body || "").slice(0, 2000)});
      counts.set(key, 0);
    }
  };
})().catch(e => { console.error(e); process.exit(1); });
