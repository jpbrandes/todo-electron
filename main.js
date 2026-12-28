const { app, BrowserWindow, Notification } = require('electron');
const fs = require('fs');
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

const NOTIFICATION_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const NOTIFIED_STATE_FILE = 'notified-tasks.json';
let notificationTimer = null;

function getNotifiedStatePath() {
  return path.join(app.getPath('userData'), NOTIFIED_STATE_FILE);
}

function loadNotifiedState() {
  try {
    return JSON.parse(fs.readFileSync(getNotifiedStatePath(), 'utf8'));
  } catch {
    return {};
  }
}

function saveNotifiedState(state) {
  fs.writeFileSync(getNotifiedStatePath(), JSON.stringify(state, null, 2), 'utf8');
}

function formatLocalDate(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function showTaskNotification(title, body) {
  if (!Notification.isSupported()) return;
  new Notification({ title, body }).show();
}

async function checkDueTaskNotifications() {
  if (typeof fetch !== 'function') return;

  try {
    const response = await fetch('http://127.0.0.1:8000/tasks');
    if (!response.ok) return;

    const tasks = await response.json();
    const today = new Date();
    const todayIso = formatLocalDate(today);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const tomorrowIso = formatLocalDate(tomorrow);

    const notifiedState = loadNotifiedState();
    let changed = false;

    for (const task of tasks) {
      if (task.completed || !task.due_date) continue;

      let stage = null;
      let title = '';
      if (task.due_date === tomorrowIso) {
        stage = 'tomorrow';
        title = 'Task due tomorrow';
      } else if (task.due_date === todayIso) {
        stage = 'today';
        title = 'Task due today';
      }

      if (!stage) continue;

      const key = `${task.id}:${task.due_date}:${stage}`;
      if (notifiedState[key]) continue;

      const priorityLabel = String(task.priority || 'medium').toUpperCase();
      showTaskNotification(title, `${task.title} [${priorityLabel}]`);
      notifiedState[key] = Date.now();
      changed = true;
    }

    if (changed) {
      saveNotifiedState(notifiedState);
    }
  } catch {
    // Backend may still be starting up
  }
}

function startNotificationScheduler() {
  if (notificationTimer) return;
  setTimeout(checkDueTaskNotifications, 3000);
  notificationTimer = setInterval(checkDueTaskNotifications, NOTIFICATION_CHECK_INTERVAL_MS);
}

function stopNotificationScheduler() {
  if (!notificationTimer) return;
  clearInterval(notificationTimer);
  notificationTimer = null;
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
  startNotificationScheduler();
});

app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  stopNotificationScheduler();
  stopBackend();
});