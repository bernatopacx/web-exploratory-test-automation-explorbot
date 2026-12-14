/**
 * Saves a signed-in browser session for one app so GitHub Actions can run
 * authenticated tests without a password.
 *
 * Usage (on your own computer, with a visible browser):
 *   APP_BASE_URL=https://<dev-host> npm run auth:save -- chatbotapp
 *   (add --trim-existing to shrink an already saved session without signing in again)
 *
 * 1. A Chromium window opens on the app. Sign in with the test account yourself.
 * 2. When the app shows you signed in, come back to the terminal and press Enter.
 * 3. The session (cookies, localStorage and IndexedDB, where Firebase keeps it)
 *    is written to artifacts/auth/<app>.json (git-ignored), and its base64 form
 *    to artifacts/auth/<app>.b64. On macOS the base64 is also copied to the clipboard.
 * 4. Paste it into the repository secret AUTH_STORAGE_STATE_B64_<envKey>, then
 *    delete the .b64 file. The values are never printed.
 */
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { loadAppConfig, resolveFromRoot } from "../src/config/loader.js";

const args = process.argv.slice(2);
const trimOnly = args.includes("--trim-existing");
const appId = args.find((a) => !a.startsWith("--")) ?? process.env.APP_ID ?? "chatbotapp";
// GitHub secrets are limited to 48 KB. Large app caches (for example redux-persist's
// "persist:root" in localStorage) are not needed to stay signed in, so they are dropped.
const SECRET_LIMIT = 48 * 1024;
const MAX_LOCAL_STORAGE_VALUE = 20 * 1024;
const app = await loadAppConfig(appId); // refuses production hosts unless explicitly allowed
const envKey = (app as { envKey?: string }).envKey ?? appId.toUpperCase().replace(/[^A-Z0-9]/g, "_");
const target = resolveFromRoot(app.auth?.storageState ?? `artifacts/auth/${appId}.json`);

if (!trimOnly) {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(app.baseUrl);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(`\nSign in to ${app.baseUrl} in the opened window, then press Enter here... `);
  rl.close();

  const hasFirebaseSession = await page
    .evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const req = indexedDB.open("firebaseLocalStorageDb");
          req.onerror = () => resolve(false);
          req.onsuccess = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains("firebaseLocalStorage")) return resolve(false);
            const all = db.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAllKeys();
            all.onsuccess = () => resolve(all.result.some((k) => String(k).startsWith("firebase:authUser:")));
            all.onerror = () => resolve(false);
          };
        })
    )
    .catch(() => false);

  if (!hasFirebaseSession) {
    console.error("No signed-in Firebase session found in this window. Sign in first, then run the script again.");
    await browser.close();
    process.exit(1);
  }

  await fs.mkdir(path.dirname(target), { recursive: true });
  await context.storageState({ path: target, indexedDB: true });
  await browser.close();
}

type StorageState = {
  cookies: unknown[];
  origins: { origin: string; localStorage?: { name: string; value: string }[]; indexedDB?: unknown[] }[];
};
const state = JSON.parse(await fs.readFile(target, "utf8")) as StorageState;
const dropped: string[] = [];
for (const origin of state.origins) {
  origin.localStorage = (origin.localStorage ?? []).filter((item) => {
    const keep = item.value.length <= MAX_LOCAL_STORAGE_VALUE;
    if (!keep) dropped.push(`${item.name} (${Math.round(item.value.length / 1024)} KB)`);
    return keep;
  });
}
await fs.writeFile(target, JSON.stringify(state), { mode: 0o600 });
if (dropped.length) console.log(`Dropped large localStorage entries not needed for sign-in: ${dropped.join(", ")}`);

const b64 = Buffer.from(await fs.readFile(target)).toString("base64");
if (b64.length > SECRET_LIMIT) {
  console.error(`Session is still ${Math.round(b64.length / 1024)} KB in base64; GitHub secrets allow 48 KB. Nothing was copied.`);
  process.exit(1);
}
const b64File = target.replace(/\.json$/, ".b64");
await fs.writeFile(b64File, b64, { mode: 0o600 });

let copied = false;
if (process.platform === "darwin") {
  try {
    execFileSync("pbcopy", { input: b64 });
    copied = true;
  } catch {
    copied = false;
  }
}

console.log(`\nSaved session for "${appId}" to ${path.relative(process.cwd(), target)} (git-ignored).`);
console.log(`Base64 (${b64.length} chars) written to ${path.relative(process.cwd(), b64File)}${copied ? " and copied to the clipboard" : ""}.`);
console.log(`Paste it into the GitHub secret AUTH_STORAGE_STATE_B64_${envKey}, then delete the .b64 file.`);
