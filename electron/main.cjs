const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, session, shell, ipcMain } = require('electron');

const APP_NAME = process.env.ATOMIC_APP_NAME || 'Atomic Frontline';
const APP_ENTRY = process.env.ATOMIC_ENTRY || 'play.html';
const APP_TITLE = process.env.ATOMIC_WINDOW_TITLE || 'Atomic Frontline';
app.setName(APP_NAME);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.dat': 'application/octet-stream',
  '.raw': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const ALLOWED_PERMISSIONS = new Set([
  'media',
  'audioCapture',
  'pointerLock',
  'fullscreen',
  'clipboard-read',
  'clipboard-sanitized-write',
  'notifications',
]);

let mainWindow = null;
let desktopServer = null;
let activePort = 0;

function getLanAddresses() {
  const results = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        results.push(info.address);
      }
    }
  }
  return results;
}

function getAppRoot() {
  return app.getAppPath();
}

function resolveUnpackedPath(targetPath) {
  if (targetPath.includes(`${path.sep}app.asar${path.sep}`)) {
    const unpacked = targetPath.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return targetPath;
}

function safeResolveDistFile(distDir, urlPathname) {
  const resolvedDist = path.resolve(distDir);
  let cleanPath = '/';
  try {
    cleanPath = decodeURIComponent(urlPathname || '/');
  } catch {
    cleanPath = '/';
  }
  if (cleanPath === '/' || cleanPath === '') {
    cleanPath = fs.existsSync(path.join(resolvedDist, APP_ENTRY)) ? `/${APP_ENTRY}` : '/index.html';
  }
  const rel = cleanPath.replace(/^\/+/, '');
  const target = path.resolve(resolvedDist, rel);
  if (target !== resolvedDist && !target.startsWith(resolvedDist + path.sep)) {
    return null;
  }
  if (fs.existsSync(target) && fs.statSync(target).isFile()) {
    return resolveUnpackedPath(target);
  }
  // SPA / query route fallback only when no file extension was requested
  if (!path.extname(rel)) {
    const entryFallback = path.join(resolvedDist, APP_ENTRY);
    if (fs.existsSync(entryFallback)) return resolveUnpackedPath(entryFallback);
    const indexFallback = path.join(resolvedDist, 'index.html');
    if (fs.existsSync(indexFallback)) return resolveUnpackedPath(indexFallback);
  }
  return null;
}

function serveStaticFile(req, res, filePath) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const rangeHeader = req.headers.range;

  if (rangeHeader && stat.size > 0) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && start < stat.size) {
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Cache-Control': 'no-cache',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(stat.size),
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

async function startDesktopServer() {
  const appRoot = getAppRoot();
  const distDir = path.join(appRoot, 'dist');
  if (!fs.existsSync(path.join(distDir, APP_ENTRY)) && !fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`Built frontend not found at ${distDir}. Run "npm run build" first.`);
  }

  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  if (!process.env.ATOMIC_PROFILE_STORE) {
    process.env.ATOMIC_PROFILE_STORE = path.join(userDataDir, 'operator-profiles.json');
  }

  const serverCandidates = [
    resolveUnpackedPath(path.join(appRoot, 'electron', 'server-bundle.mjs')),
    path.join(appRoot, 'electron', 'server-bundle.mjs'),
    resolveUnpackedPath(path.join(appRoot, 'server', 'multiplayer.js')),
    path.join(appRoot, 'server', 'multiplayer.js'),
  ];
  const mpEntry = serverCandidates.find((p) => fs.existsSync(p));
  if (!mpEntry) {
    throw new Error('Multiplayer server module not found in desktop bundle.');
  }
  const mpModuleUrl = pathToFileURL(mpEntry).href;
  const serverMod = await import(mpModuleUrl);

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/__desktop_health') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          ok: true,
          port: activePort,
          lanAddresses: getLanAddresses(),
          profileStore: process.env.ATOMIC_PROFILE_STORE,
        }));
        return;
      }

      if ((reqUrl.pathname.startsWith('/api/') || reqUrl.pathname.startsWith('/downloads/')) && typeof serverMod.handleApi === 'function') {
        await serverMod.handleApi(req, res);
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      // Ultra HD texture pack: shipped as an Electron extraResource (not inside app.asar) so the
      // 1.5 GB pack is streamed from disk and the asar stays small.
      if (reqUrl.pathname.startsWith('/ultra-assets/')) {
        const rel = decodeURIComponent(reqUrl.pathname.slice('/ultra-assets/'.length));
        const base = app.isPackaged
          ? path.join(process.resourcesPath, 'ultra-assets')
          : path.join(getAppRoot(), 'ultra-assets');
        const target = path.resolve(base, rel);
        if (target !== base && !target.startsWith(base + path.sep)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
        if (fs.existsSync(target) && fs.statSync(target).isFile()) {
          serveStaticFile(req, res, target);
          return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const filePath = safeResolveDistFile(distDir, reqUrl.pathname);
      if (!filePath) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      serveStaticFile(req, res, filePath);
    } catch (err) {
      console.error('[DesktopServer] Request error:', err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      if (!res.writableEnded) res.end('Internal Server Error');
    }
  });

  if (typeof serverMod.attachMultiplayer === 'function') {
    serverMod.attachMultiplayer(server);
  }

  const isPortReachable = (port) => new Promise((resolve) => {
    const sock = net.createConnection({ port, host: '127.0.0.1' });
    const done = (inUse) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(inUse);
    };
    sock.setTimeout(300, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });

  const listenWithFallback = async (preferredPort) => {
    const portToTry = (preferredPort && !(await isPortReachable(preferredPort))) ? preferredPort : 0;
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        if (err && err.code === 'EADDRINUSE' && portToTry !== 0) {
          server.removeListener('error', onError);
          server.listen({ port: 0, host: '0.0.0.0', exclusive: true }, () => {
            const addr = server.address();
            resolve(typeof addr === 'object' && addr ? addr.port : 0);
          });
          return;
        }
        reject(err);
      };
      server.once('error', onError);
      server.listen({ port: portToTry, host: '0.0.0.0', exclusive: true }, () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : portToTry);
      });
    });
  };

  const requestedPort = Number.parseInt(process.env.ATOMIC_PORT || '45173', 10);
  activePort = await listenWithFallback(Number.isFinite(requestedPort) ? requestedPort : 45173);
  desktopServer = server;
  return activePort;
}

function configurePermissions() {
  const ses = session.defaultSession;
  if (!ses) return;

  ses.setPermissionCheckHandler((_webContents, permission) => ALLOWED_PERMISSIONS.has(permission));
  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission));
  });
}

function isOAuthPopupUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === 'accounts.google.com' ||
      parsed.hostname.endsWith('.firebaseapp.com') ||
      parsed.hostname.endsWith('.web.app') ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost'
    );
  } catch {
    return false;
  }
}

function createMainWindow(port) {
  const appRoot = getAppRoot();
  const icoPath = path.join(appRoot, 'build', 'icon.ico');
  const pngPath = path.join(appRoot, 'build', 'icon.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : (fs.existsSync(pngPath) ? pngPath : undefined);

  const isSmoke = process.env.ATOMIC_SMOKE === '1';

  const win = new BrowserWindow({
    title: APP_TITLE,
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    fullscreen: !isSmoke,
    fullscreenable: true,
    backgroundColor: '#080b0e',
    autoHideMenuBar: true,
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  Menu.setApplicationMenu(null);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isOAuthPopupUrl(url)) {
      return { action: 'allow' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (input.key === 'F12' && process.env.ATOMIC_DEVTOOLS === '1') {
      event.preventDefault();
      win.webContents.toggleDevTools();
    }
  });

  win.once('ready-to-show', () => {
    if (!isSmoke) {
      win.setFullScreen(true);
      win.show();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  const targetUrl = `http://127.0.0.1:${port}/${APP_ENTRY}`;
  console.log(`ATOMIC_DESKTOP_READY ${targetUrl}`);
  win.loadURL(targetUrl);
  mainWindow = win;
  return win;
}

const allowMultiple = process.argv.includes('--multi') || process.env.ATOMIC_ALLOW_MULTI === '1';
if (!allowMultiple && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(process.env.ATOMIC_APP_ID || 'com.atomicfrontline.game');
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('force_high_performance_gpu');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  ipcMain.handle('atomic:get-server-info', () => ({
    port: activePort,
    url: `http://127.0.0.1:${activePort}`,
    lanUrls: getLanAddresses().map((ip) => `http://${ip}:${activePort}`),
  }));

  ipcMain.handle('atomic:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('atomic:quit', () => {
    app.quit();
  });

  app.whenReady().then(async () => {
    try {
      configurePermissions();
      const port = await startDesktopServer();
      createMainWindow(port);
    } catch (err) {
      console.error('[AtomicDesktop] Failed to start:', err);
      app.exit(1);
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('will-quit', () => {
    if (desktopServer) {
      try {
        desktopServer.close();
      } catch {
        // Ignore shutdown errors
      }
      desktopServer = null;
    }
  });
}
