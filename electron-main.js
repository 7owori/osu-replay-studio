const { app, BrowserWindow, Tray, Menu, nativeImage, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { startServer } = require("./server");

let mainWindow = null;
let tray = null;
let backend = null;
let isQuitting = false;

const justUpdated = process.argv.includes("--updated");
const gotLock = app.requestSingleInstanceLock();

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  if (tray) return;
  const icoPath = path.join(__dirname, "build", "icon.ico");
  const img = fs.existsSync(icoPath) ? nativeImage.createFromPath(icoPath) : nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip("osu! Studio");
  const menu = Menu.buildFromTemplate([
    { label: "Открыть osu! Studio", click: () => showMainWindow() },
    { type: "separator" },
    {
      label: "Выйти",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on("click", () => {
    if (mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      mainWindow.focus();
    } else {
      showMainWindow();
    }
  });
  tray.on("double-click", () => showMainWindow());
}

if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    const appDir = app.isPackaged ? path.dirname(process.execPath) : __dirname;
    const rendersDir = path.join(appDir, "Videos");
    fs.mkdirSync(rendersDir, { recursive: true });

    backend = await startServer({
      isPackaged: app.isPackaged,
      userDataDir: app.getPath("userData"),
      appDir,
      rendersDir,
      exePath: process.execPath,
      justUpdated,
      port: 47291,
      onQuitForInstall: () => {
        isQuitting = true;
        try { if (tray) { tray.destroy(); tray = null; } } catch {}
        try { if (backend) backend.updater.dispose(); } catch {}
        try { if (backend) backend.renderManager.cancel(); } catch {}
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy(); } catch {}
        app.exit(0);
      },
      onShowInFolder: (targetPath) => {
        const norm = path.resolve(targetPath);
        if (fs.existsSync(norm)) {
          if (fs.statSync(norm).isDirectory()) {
            shell.openPath(norm);
          } else {
            shell.showItemInFolder(norm);
          }
        } else {
          fs.mkdirSync(rendersDir, { recursive: true });
          shell.openPath(rendersDir);
        }
      },
      onOpenFile: (targetPath) => {
        const norm = path.resolve(targetPath);
        if (fs.existsSync(norm)) shell.openPath(norm);
      },
    });

    createTray();

    mainWindow = new BrowserWindow({
      width: 1380,
      height: 820,
      minWidth: 1020,
      minHeight: 660,
      title: "osu! Studio",
      backgroundColor: "#141414",
      icon: path.join(__dirname, "build", "icon.ico"),
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    mainWindow.setMenuBarVisibility(false);
    await mainWindow.loadURL(`http://127.0.0.1:${backend.port}`);

    // Minimize to Tray on Close instead of quitting (no Windows autostart!)
    mainWindow.on("close", (e) => {
      if (!isQuitting) {
        e.preventDefault();
        mainWindow.hide();
      }
    });

    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    try { if (tray) { tray.destroy(); tray = null; } } catch {}
    if (backend) {
      try { backend.updater.dispose(); } catch {}
      try { backend.renderManager.cancel(); } catch {}
      try { backend.server.close(); } catch {}
    }
  });

  app.on("window-all-closed", () => {
    if (isQuitting) app.quit();
  });
}
