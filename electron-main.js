const { app, BrowserWindow, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { startServer } = require("./server");

let mainWindow = null;
let backend = null;

const justUpdated = process.argv.includes("--updated");
const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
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

    mainWindow = new BrowserWindow({
      width: 1380,
      height: 820,
      minWidth: 1020,
      minHeight: 660,
      title: "osu! Studio",
      backgroundColor: "#161616",
      icon: path.join(__dirname, "build", "icon.ico"),
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    mainWindow.setMenuBarVisibility(false);
    await mainWindow.loadURL(`http://127.0.0.1:${backend.port}`);

    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  });

  app.on("before-quit", () => {
    if (backend) {
      try { backend.updater.dispose(); } catch {}
      try { backend.renderManager.cancel(); } catch {}
      try { backend.server.close(); } catch {}
    }
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
