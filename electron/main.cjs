const { app, BrowserWindow, net, protocol, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const APP_SCHEME = 'app';
const APP_HOST = 'localhost';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const OVERLEAF_EXPORT_URL = 'https://www.overleaf.com/docs';

const ELECTRON_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  'form-action https://www.overleaf.com',
].join('; ');

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function registerAppProtocol() {
  protocol.handle(APP_SCHEME, async (request) => {
    const requestUrl = new URL(request.url);
    const decodedPath = decodeURIComponent(requestUrl.pathname);
    const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const resolvedPath = path.resolve(DIST_DIR, relativePath);

    // Prevent directory traversal outside the bundled dist/ directory
    if (resolvedPath !== DIST_DIR && !resolvedPath.startsWith(DIST_DIR + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }

    if (!fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).isDirectory()) {
      return new Response('Not Found', { status: 404 });
    }

    return net.fetch(pathToFileURL(resolvedPath).toString());
  });
}

function isAllowedPermissionOrigin(webContents, requestingOrigin, details, devServerUrl) {
  const candidates = [
    requestingOrigin,
    details?.securityOrigin,
    details?.requestingUrl,
    webContents?.getURL?.(),
  ];
  return candidates.some((candidate) => isAllowedOrigin(candidate, devServerUrl));
}

function configureSessionSecurity(devServerUrl) {
  // Deny unneeded Chromium permissions, allowing only clipboard-sanitized-write for the app's own origin ("Copy TikZ")
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const allowed =
      permission === 'clipboard-sanitized-write' &&
      isAllowedPermissionOrigin(webContents, details?.requestingUrl, details, devServerUrl);
    callback(allowed);
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    return (
      permission === 'clipboard-sanitized-write' &&
      isAllowedPermissionOrigin(webContents, requestingOrigin, details, devServerUrl)
    );
  });

  // Inject strict CSP and security headers for bundled app:// responses
  if (!devServerUrl) {
    session.defaultSession.webRequest.onHeadersReceived(
      { urls: [`${APP_ORIGIN}/*`] },
      (details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [ELECTRON_CSP],
            'X-Content-Type-Options': ['nosniff'],
          },
        });
      },
    );
  }
}

function isAllowedOrigin(targetUrl, devServerUrl) {
  if (!targetUrl) return false;
  try {
    const parsed = new URL(targetUrl);
    if (devServerUrl) {
      const dev = new URL(devServerUrl);
      return parsed.protocol === dev.protocol && parsed.host === dev.host;
    }
    return parsed.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST;
  } catch {
    return false;
  }
}

function createWindow(devServerUrl) {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'TikZ Viewer',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Prevent top-level navigation away from the local app (e.g., via drag-and-drop)
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedOrigin(navigationUrl, devServerUrl)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    let parsed;
    try {
      parsed = new URL(details.url);
    } catch {
      return { action: 'deny' };
    }

    // Allow form POST submissions strictly to Overleaf's documented export endpoint
    if (details.postBody && parsed.origin + parsed.pathname === OVERLEAF_EXPORT_URL) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1200,
          height: 800,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    // Only allow HTTPS links to open in the user's external browser
    if (parsed.protocol === 'https:') {
      void shell.openExternal(parsed.toString());
    }
    return { action: 'deny' };
  });

  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadURL(`${APP_ORIGIN}/`);
  }
}

app.whenReady().then(() => {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  configureSessionSecurity(devServerUrl);
  registerAppProtocol();
  createWindow(devServerUrl);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(devServerUrl);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
