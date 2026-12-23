// Evidence tool: opens the output renderer page of the running app in headless Chrome and takes screenshots on request.
// This is the page that an OBS browser source loads. It is not OBS: use it only when OBS cannot run, and say so in the evidence.
// The page is a renderer client of the output, so do not run it together with `frame-tap.mjs` or an OBS source on the same output.
// Usage, from the repository root, with the app running and Google Chrome installed:
//   node docs/evaluation/rigid-body-physics/output-page.mjs <renderer descriptor json>
// Commands, one for each line on standard input:
//   shot <file.png>                          one screenshot, 1920 x 1080, with a transparent background
//   burst <count> <interval ms> <prefix>     <prefix>-00.png, <prefix>-01.png, ...
//   quit
// It prints one JSON line for each screenshot, with the times of the request and of the result.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

const [descriptorPath] = process.argv.slice(2);
if (!descriptorPath) { console.error('Usage: output-page.mjs <renderer descriptor json>'); process.exit(2); }
const renderer = JSON.parse(readFileSync(descriptorPath, 'utf8'));
if (renderer.role !== 'renderer' || !renderer.outputId) { console.error(`${descriptorPath} is not a renderer descriptor.`); process.exit(2); }
const url = `${new URL(renderer.httpOrigin).origin}/renderer/#${encodeURIComponent(JSON.stringify(renderer))}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', error => console.log(JSON.stringify({ pageError: String(error).slice(0, 300) })));
await page.goto(url);
console.log(JSON.stringify({ opened: Date.now(), browser: browser.version() }));
const shot = async file => {
  const asked = Date.now();
  await page.screenshot({ path: file, omitBackground: true });
  console.log(JSON.stringify({ file, asked, got: Date.now() }));
};
for await (const line of createInterface({ input: process.stdin })) {
  const [command, ...rest] = line.trim().split(' ');
  if (command === 'shot') await shot(rest[0]);
  else if (command === 'burst') {
    const [count, interval, prefix] = rest;
    const start = Date.now();
    for (let index = 0; index < Number(count); index++) {
      const due = start + index * Number(interval);
      if (Date.now() < due) await new Promise(resolve => setTimeout(resolve, due - Date.now()));
      await shot(`${prefix}-${String(index).padStart(2, '0')}.png`);
    }
  } else if (command === 'quit') break;
}
await browser.close();
process.exit(0);
