// Operator WebSocket client for the OpenSekai app that runs in the VM.
// Usage: node op.js <method> ['<json params>']
// Methods: appStatus, scenePatch, assetList, and the other operator methods.
// "$REV" and $SCENE in the params become the current revision and scene id.
const fs = require("fs"), path = require("path");
const desc = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA, "com.oshi-connect.opensekai", "operator.json"), "utf8"));
const ws = new WebSocket(desc.wsUrl);
let seq = 1; const pending = new Map();
const rpc = (method, params) => new Promise(resolve => {
  const requestId = "qa_" + (seq++); pending.set(requestId, resolve);
  ws.send(JSON.stringify({kind: "call", requestId, method, params}));
});
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.kind === "reply" && pending.has(msg.requestId)) { pending.get(msg.requestId)(msg.result); pending.delete(msg.requestId); }
  else if (msg.kind === "authOk" || msg.kind === "authReply") run().then(() => process.exit(0), e => { console.error("ERR", e); process.exit(1); });
};
ws.onopen = () => ws.send(JSON.stringify({kind: "auth", role: desc.role, token: desc.token, schemaVersion: 1, outputId: desc.outputId}));
async function run() {
  const st = await rpc("appStatus", {});
  const [method, raw] = process.argv.slice(2);
  if (method === "appStatus") { console.log(JSON.stringify(st)); return; }
  const params = JSON.parse((raw || "{}").replaceAll('"$REV"', String(st.data.revision)).replaceAll("$SCENE", st.data.sceneId));
  console.log(JSON.stringify(await rpc(method, params)));
}
