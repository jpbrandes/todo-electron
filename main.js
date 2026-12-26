const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn, execSync } = require('child_process');

let uvicornProcess = null;

function startBackend() {
  uvicornProcess = spawn(
    'uvicorn',
    ['src.main:app', '--host', '127.0.0.1', '--port', '8000', '--reload'],
    {
      cwd: __dirname,
      stdio: 'inherit',
      // On Unix systems (Linux/macOS), `detached: true` creates a process group
      // so we can lock up Uvicorn and his children together
      detached: process.platform !== 'win32',
    }
  );

  uvicornProcess.on('exit', () => {
    uvicornProcess = null;
  });
}

function stopBackend() {
  if (!uvicornProcess || !uvicornProcess.pid) return;

  const pid = uvicornProcess.pid;

  try {
    if (process.platform === 'win32') {
      // On Windows, /T terminates the entire tree (parent process + children from --reload)
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      // On Linux/macOS, a negative sign (-pid) kills the entire group of processes
      process.kill(-pid, 'SIGTERM');
    }
  } catch (err) {
    // If it has already been closed, ignore the error
  } finally {
    uvicornProcess = null;
  }
}

let shortcutsWindow = null;

function openShortcutsWindow(parent) { 
  
  if (shortcutsWindow) {
    shortcutsWindow.focus();
    return;
  }

  shortcutsWindow = new BrowserWindow({
    width: 420,
    height: 700,
    parent,
    autoHideMenuBar: true,
  });

  shortcutsWindow.loadFile(path.join(__dirname, 'src', 'shortcuts.html'));

  shortcutsWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') shortcutsWindow.close();
  });

  shortcutsWindow.on('closed', () => {
    shortcutsWindow = null;
  });
}

const createWindow = () => {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    minWidth: 700,
    minHeight: 500
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  win.webContents.on('before-input-event', (event, input) => {
    const isShortcut = (input.control || input.meta) && !input.shift && input.key.toLowerCase() === 'l';
    if (input.type !== 'keyDown' || !isShortcut) return;

    event.preventDefault();
    openShortcutsWindow(win);
  });
};

app.whenReady().then(() => {
  startBackend();
  createWindow();
});

app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  stopBackend();
});