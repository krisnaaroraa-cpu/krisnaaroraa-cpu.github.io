// Where Chrome is. CHROME_PATH wins, then the usual names, then the Playwright download.
// A missing browser has to say so here, with everything it tried, instead of failing later
// inside a page that never opened. (2 Jan)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1260/chrome-linux64/chrome'),
].filter(Boolean);

const found = CANDIDATES.find((p) => fs.existsSync(p));
if (!found) {
  throw new Error(`no Chrome found. Set CHROME_PATH to a Chrome or Chromium binary. Tried:\n  ${CANDIDATES.join('\n  ')}`);
}

export const CHROME = found;
