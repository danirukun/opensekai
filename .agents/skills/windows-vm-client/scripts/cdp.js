// Evaluates JavaScript in the OpenSekai WebView2 page through remote debugging port 9222.
// Usage: node cdp.js "<expression>"   or   node cdp.js @file.js
// The result is returned by value; promises are awaited.
(async () => {
  const pages = await (await fetch("http://127.0.0.1:9222/json")).json();
  const page = pages.find(p => p.type === "page");
  const arg = process.argv[2];
  const expression = arg.startsWith("@") ? require("fs").readFileSync(arg.slice(1), "utf8") : arg;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onopen = () => ws.send(JSON.stringify({id: 1, method: "Runtime.evaluate", params: {expression, awaitPromise: true, returnByValue: true}}));
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id === 1) { console.log(JSON.stringify(m.result.result.value ?? m.result)); process.exit(0); } };
})().catch(e => { console.error(e); process.exit(1); });
