import { execFileSync, spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import WebSocket from 'ws';

const ROOT = resolve(import.meta.dirname, '../..');
const UNPACKED_EXE = resolve(ROOT, 'dist-electron/win-unpacked/Atomic Frontline.exe');
const SETUP_EXE = resolve(ROOT, 'dist-electron/Atomic Frontline Setup 1.0.0.exe');
const PORTABLE_EXE = resolve(ROOT, 'dist-electron/Atomic Frontline-1.0.0-Portable.exe');
const TEST_PORT = 5193;
const CDP_PORT = 9239;

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function waitForHealth(baseUrl, procExited, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (procExited.done) {
      throw new Error(`Executable exited early with code ${procExited.code}: ${procExited.logs.join('')}`);
    }
    try {
      const res = await fetch(`${baseUrl}/__desktop_health`);
      if (res.ok) return await res.json();
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for desktop health endpoint');
}

async function testWebSocketRelay(wsUrl) {
  return new Promise((resolvePromise, reject) => {
    const ws = new WebSocket(wsUrl);
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('WebSocket handshake/create-room timed out'));
    }, 8000);

    ws.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    ws.on('open', () => {
      ws.send(JSON.stringify({
        type: 'hello',
        name: 'DESKTOP_QA',
        uid: 'qa-desktop-1',
      }));
      ws.send(JSON.stringify({
        type: 'private-create',
        mode: 'br',
        mapKey: 'ashfall',
      }));
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'private-created' && msg.room?.code) {
        clearTimeout(timeout);
        ws.close();
        resolvePromise(msg);
      } else if (msg.type === 'error' || msg.type === 'private-error') {
        clearTimeout(timeout);
        ws.close();
        reject(new Error(`Relay returned error: ${msg.message || JSON.stringify(msg)}`));
      }
    });
  });
}

async function main() {
  for (const [label, filePath] of [
    ['unpacked exe', UNPACKED_EXE],
    ['installer exe', SETUP_EXE],
    ['portable exe', PORTABLE_EXE],
  ]) {
    assert(existsSync(filePath), `Missing ${label} at ${filePath}`);
    assert(statSync(filePath).size > 10_000_000, `${label} is unexpectedly tiny`);
  }

  const procExited = { done: false, code: null, logs: [] };
  const child = spawn(
    UNPACKED_EXE,
    [`--remote-debugging-port=${CDP_PORT}`, '--multi'],
    {
      cwd: resolve(ROOT, 'dist-electron/win-unpacked'),
      env: {
        ...process.env,
        ATOMIC_PORT: String(TEST_PORT),
        ATOMIC_ALLOW_MULTI: '1',
        ATOMIC_SMOKE: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  child.stdout.on('data', (chunk) => procExited.logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => procExited.logs.push(String(chunk)));
  child.on('exit', (code) => {
    procExited.done = true;
    procExited.code = code;
  });

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;
  try {
    const health = await waitForHealth(baseUrl, procExited);
    assert(health.ok === true, 'Health endpoint did not report ok:true');
    assert(health.port === TEST_PORT, `Expected port ${TEST_PORT}, got ${health.port}`);
    assert(
      typeof health.profileStore === 'string' && !health.profileStore.includes('win-unpacked'),
      `Profile store should be in userData, got ${health.profileStore}`,
    );

    // Check critical static assets served by embedded HTTP server
    const htmlRes = await fetch(`${baseUrl}/`);
    assert(htmlRes.ok, `GET / failed with ${htmlRes.status}`);
    const html = await htmlRes.text();
    assert(html.includes('Atomic Frontline'), 'HTML missing title');

    const imgRes = await fetch(`${baseUrl}/assets/loading-squad.jpg`);
    assert(imgRes.ok, `loading-squad.jpg failed with ${imgRes.status}`);

    const apiCfgRes = await fetch(`${baseUrl}/api/config`);
    assert(apiCfgRes.ok, `/api/config failed with ${apiCfgRes.status}`);

    const rangeRes = await fetch(`${baseUrl}/assets/atomic-frontline-loading.mp4`, {
      headers: { Range: 'bytes=0-1023' },
    });
    assert(rangeRes.status === 206, `Expected 206 Partial Content for mp4 Range, got ${rangeRes.status}`);

    // Test embedded multiplayer WebSocket relay
    const roomMsg = await testWebSocketRelay(`ws://127.0.0.1:${TEST_PORT}/multiplayer`);
    const code = roomMsg.code || roomMsg.roomCode || roomMsg.room?.code;
    assert(/^\d{6}$/.test(String(code || '')), `Expected 6-digit numeric room code, got ${JSON.stringify(roomMsg)}`);

    // Attach to the real Electron Chromium BrowserWindow via CDP
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    try {
      const contexts = browser.contexts();
      assert(contexts.length > 0, 'No Electron browser context found via CDP');
      const pages = contexts[0].pages();
      assert(pages.length > 0, 'No Electron page found via CDP');
      const page = pages[0];

      const consoleErrors = [];
      const pageErrors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await page.waitForFunction(
        () => Boolean(window.atomicDesktop?.isDesktop) && document.readyState === 'complete',
        { timeout: 15000 },
      );

      // Wait for full 3D/WASM boot to reach interactive lobby and live multiplayer WS
      await page.waitForFunction(
        () => Boolean(
          window.__game?.menu?.isOpen &&
          window.__game?.multiplayer?.id &&
          window.__game?.multiplayer?.ws?.readyState === 1 &&
          /^\d{6}$/.test(window.__game?.multiplayer?.currentPrivateRoom?.code || '') &&
          !document.querySelector('#loading')
        ),
        null,
        { timeout: 90000 },
      );
      const desktopInfo = await page.evaluate(async () => ({
        isDesktop: Boolean(window.atomicDesktop?.isDesktop),
        platform: window.atomicDesktop?.platform,
        serverInfo: await window.atomicDesktop?.getServerInfo(),
        title: document.title,
        lobbyOpen: Boolean(window.__game?.menu?.isOpen),
        menuPage: window.__game?.menu?.page,
        wsState: window.__game?.multiplayer?.ws?.readyState,
        pregeneratedRoomCode: window.__game?.multiplayer?.currentPrivateRoom?.code,
        gpuInfo: document.getElementById('loaderTechInfo')?.textContent || null,
      }));

      assert(desktopInfo.isDesktop === true, 'Preload bridge atomicDesktop.isDesktop missing');
      assert(desktopInfo.serverInfo?.port === TEST_PORT, 'IPC getServerInfo port mismatch');
      assert(consoleErrors.length === 0, `Renderer console errors: ${consoleErrors.join('; ')}`);
      assert(pageErrors.length === 0, `Renderer page errors: ${pageErrors.join('; ')}`);

      console.log(JSON.stringify({
        ok: true,
        health,
        roomCodeCreated: code,
        desktopInfo,
        artifacts: {
          unpackedBytes: statSync(UNPACKED_EXE).size,
          setupBytes: statSync(SETUP_EXE).size,
          portableBytes: statSync(PORTABLE_EXE).size,
        },
      }, null, 2));
    } finally {
      await browser.close();
    }
  } finally {
    if (!procExited.done) {
      child.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 800));
      if (!procExited.done) {
        try { child.kill('SIGKILL'); } catch {}
      }
    }
  }
  const p2Exit = { done: false, code: null, logs: [] };
  const portableT0 = Date.now();
  const portablePort = TEST_PORT + 1;
  const portableProc = spawn(PORTABLE_EXE, ['--multi'], {
    cwd: resolve(ROOT, 'dist-electron'),
    env: {
      ...process.env,
      ATOMIC_PORT: String(portablePort),
      ATOMIC_ALLOW_MULTI: '1',
      ATOMIC_SMOKE: '1',
    },
    stdio: 'ignore',
  });
  portableProc.on('exit', (code) => {
    p2Exit.done = true;
    p2Exit.code = code;
  });
  let portableBootMs = 0;
  try {
    const pHealth = await waitForHealth(`http://127.0.0.1:${portablePort}`, p2Exit, 60000);
    portableBootMs = Date.now() - portableT0;
    assert(pHealth.ok === true, 'Portable health failed');
    const pIndex = await fetch(`http://127.0.0.1:${portablePort}/`);
    assert(pIndex.ok, `Portable GET / failed with ${pIndex.status}`);
    const pRoom = await testWebSocketRelay(`ws://127.0.0.1:${portablePort}/multiplayer`);
    assert(/^\d{6}$/.test(String(pRoom.room?.code || '')), 'Portable WS create room failed');
    console.log(JSON.stringify({ portableOk: true, portableBootMs, portableRoom: pRoom.room.code }));
  } finally {
    try {
      execFileSync('taskkill', ['/PID', String(portableProc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
