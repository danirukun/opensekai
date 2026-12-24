// Shims for the JavaScriptCore shell, which has no web platform globals.
globalThis.console ??= { log: print, warn: print, error: print };
globalThis.performance ??= { now: () => preciseTime() * 1000 };
if (!globalThis.atob) globalThis.atob = text => {
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '', bits = 0, value = 0;
  for (const ch of text.replace(/=+$/, '')) { value = (value << 6) | table.indexOf(ch); bits += 6; if (bits >= 8) { bits -= 8; out += String.fromCharCode((value >> bits) & 255); } }
  return out;
};
if (!globalThis.TextDecoder) globalThis.TextDecoder = class { decode(bytes) { let out = ''; if (bytes) for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]); return out; } };
if (!globalThis.TextEncoder) globalThis.TextEncoder = class {
  encode(text) { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255; return out; }
  encodeInto(text, view) { const n = Math.min(text.length, view.length); for (let i = 0; i < n; i++) view[i] = text.charCodeAt(i) & 255; return { read: n, written: n }; }
};
