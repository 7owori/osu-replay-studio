const { app, BrowserWindow } = require("electron");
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
    backend = await startServer({
      isPackaged: app.isPackaged,
      userDataDir: app.getPath("userData"),
      appDir: app.isPackaged ? path.dirname(process.execPath) : __dirname,
      exePath: process.execPath,
      justUpdated,
      port: 47291,
      onQuitForInstall: () => app.quit(),
    });

    mainWindow = new BrowserWindow({
      width: 1380,
      height: 820,
      minWidth: 1020,
      minHeight: 660,
      title: "o!rdr Local Studio",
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
