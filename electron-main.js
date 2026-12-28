const { app, BrowserWindow } = require("electron");
const path = require("path");
const { startServer } = require("./server");

let mainWindow = null;
let backend = null;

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
      port: 47291,
      onQuitForInstall: () => app.quit(),
    });

    mainWindow = new BrowserWindow({
      width: 1460,
      height: 890,
      minWidth: 1120,
      minHeight: 700,
      title: "o!rdr Local Studio",
      backgroundColor: "#0c0d14",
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
      try { backend.renderManager.cancel(); } catch {}
      try { backend.server.close(); } catch {}
    }
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
