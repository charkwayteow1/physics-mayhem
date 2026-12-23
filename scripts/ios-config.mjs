// Copies the version and AdMob app id from app.config.json into the Xcode project.
// Runs as part of `npm run ios:sync`; the ad unit ids are read by the game itself (src/native.js).
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const TEST_APP_ID = 'ca-app-pub-3940256099942544~1458002511'; // Google's public test app

const { version, admob } = JSON.parse(await readFile(new URL('app.config.json', root), 'utf8'));
const ids = [admob.appId, admob.interstitial, admob.rewarded];
const filled = ids.filter(Boolean).length;
const fail = msg => { console.error(`app.config.json: ${msg}`); process.exit(1); };

if (!/^\d+\.\d+(\.\d+)?$/.test(version)) fail(`version "${version}" should look like 1.0.0`);
if (filled && filled < 3) fail('fill in all three AdMob ids, or leave all three empty to use test ads');
if (filled && !/^ca-app-pub-\d+~\d+$/.test(admob.appId)) fail('admob.appId should look like ca-app-pub-123~456 (with a ~)');
if (filled && !ids.slice(1).every(id => /^ca-app-pub-\d+\/\d+$/.test(id))) fail('the two ad unit ids should look like ca-app-pub-123/456 (with a /)');

async function edit(path, pattern, replacement) {
  const url = new URL(path, root);
  const before = await readFile(url, 'utf8');
  if (!pattern.test(before)) fail(`could not find ${pattern} in ${path}`);
  await writeFile(url, before.replace(pattern, replacement));
}

await edit('ios/App/App/Info.plist', /(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]*/, `$1${admob.appId || TEST_APP_ID}`);
await edit('ios/App/App.xcodeproj/project.pbxproj', /MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`);
console.log(`iOS version ${version}, ${filled ? 'live AdMob ids' : 'Google TEST ads (no earnings) until app.config.json has your AdMob ids'}`);
