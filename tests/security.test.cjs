const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const integrity = 'sha384-p2WzfM2NW1JYnm3bFTXjUZyzgPx3NMnP4qIJN5M+PqItIAWRvwKyM7f/ZdFLFUad';
const scriptUrl = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3.5.0/dist/hanzi-writer.min.js';

async function installWorker(fetchImpl) {
  const handlers = new Map();
  const saved = new Map();
  let assets;
  let cacheName;
  const cache = {
    async addAll(urls) { assets = Array.from(urls); },
    async put(url, response) { saved.set(url, response); },
  };
  const context = vm.createContext({
    self: {
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: async () => {},
    },
    caches: { async open(name) { cacheName = name; return cache; } },
    fetch: fetchImpl,
  });
  vm.runInContext(readFileSync(path.join(root, 'sw.js'), 'utf8'), context);
  let completed;
  handlers.get('install')({ waitUntil(promise) { completed = promise; } });
  await completed;
  return { saved, assets, cacheName };
}

test('precache requests the pinned script with the same integrity as the page', async () => {
  let request;
  const result = await installWorker(async (url, options) => {
    request = { url, options };
    return { ok: true };
  });
  assert.equal(request.url, scriptUrl);
  assert.equal(request.options.integrity, integrity);
  assert.equal(request.options.mode, 'cors');
  assert.equal(request.options.credentials, 'omit');
  assert.equal(request.options.referrerPolicy, 'no-referrer');
  assert.ok(result.saved.has(scriptUrl));
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  const tag = html.match(/<script\b[^>]*\bhanzi-writer[^>]*>/)[0];
  assert.ok(tag.includes(`src="${scriptUrl}"`));
  assert.ok(tag.includes(`integrity="${integrity}"`));
  assert.ok(tag.includes('crossorigin="anonymous"'));
});

test('a rejected CDN script does not prevent installation of the offline app', async () => {
  const result = await installWorker(async () => { throw new TypeError('integrity mismatch'); });
  assert.equal(result.saved.size, 0);
  assert.ok(result.assets.includes('index.html'));
  assert.ok(result.assets.includes('app.js'));
  assert.ok(result.assets.includes('store.js'));
});

test('HTTP errors from the CDN never enter the precache', async () => {
  const result = await installWorker(async () => ({ ok: false }));
  assert.equal(result.saved.size, 0);
});

test('the offline cache version changes when the protected HTML changes', async () => {
  const result = await installWorker(async () => ({ ok: true }));
  assert.notEqual(result.cacheName, 'nihao-v9');
});

test('updating the shell preserves downloaded character data but not old scripts', async () => {
  const charUrl = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/%E4%BD%A0.json';
  const oldScript = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3.5/dist/hanzi-writer.min.js';
  const entries = new Map([
    ['nihao-v9', new Map([[charUrl, new Response('{"strokes":[],"medians":[]}')], [oldScript, new Response('old-script')]])],
    ['another-app', new Map([['https://local.example/index.html', new Response('other-app')]])],
  ]);
  const handlers = new Map();
  const cacheStorage = {
    async keys() { return Array.from(entries.keys()); },
    async delete(name) { return entries.delete(name); },
    async open(name) {
      if (!entries.has(name)) entries.set(name, new Map());
      const store = entries.get(name);
      return {
        async keys() { return Array.from(store.keys()).map(url => new Request(url)); },
        async match(request) { return store.get(typeof request === 'string' ? request : request.url); },
        async put(request, response) { store.set(typeof request === 'string' ? request : request.url, response); },
      };
    },
  };
  const context = vm.createContext({
    URL,
    caches: cacheStorage,
    self: { addEventListener: (name, handler) => handlers.set(name, handler), clients: { claim: async () => {} } },
  });
  const swSource = readFileSync(path.join(root, 'sw.js'), 'utf8');
  const currentCache = swSource.match(/const CACHE = '([^']+)'/)[1];
  vm.runInContext(swSource, context);
  let completed;
  handlers.get('activate')({ waitUntil(promise) { completed = promise; } });
  await completed;
  const current = await cacheStorage.open(currentCache);
  assert.ok(await current.match(charUrl), 'previously downloaded character disappeared');
  assert.equal(await current.match(oldScript), undefined, 'unverified old script was migrated');
  assert.ok(!entries.has('nihao-v9'));
  assert.ok(entries.has('another-app'));
});

test('the deployment permits the microphone needed for pronunciation', () => {
  const config = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const headers = config.headers.find(rule => rule.source === '/(.*)').headers;
  const policy = headers.find(header => header.key === 'Permissions-Policy').value;
  assert.match(policy, /\bmicrophone=\(self\)/);
  assert.match(policy, /\bcamera=\(\)/);
  assert.match(policy, /\bgeolocation=\(\)/);
});

test('git can include the dependency lock but not local secrets', () => {
  const output = execFileSync('git', ['check-ignore', '--no-index', '--stdin'], {
    cwd: root,
    input: 'package-lock.json\n.env\n.env.local\n.env.example\nnode_modules/example.js\n',
    encoding: 'utf8',
  });
  const ignored = output.trim().split(/\r?\n/);
  assert.ok(!ignored.includes('package-lock.json'));
  assert.ok(ignored.includes('.env'));
  assert.ok(ignored.includes('.env.local'));
  assert.ok(!ignored.includes('.env.example'));
  assert.ok(ignored.includes('node_modules/example.js'));
});
