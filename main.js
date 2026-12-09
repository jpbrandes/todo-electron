const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let uvicornProcess = null;

function startBackend() {
  uvicornProcess = spawn(
    'uvicorn',
    ['src.main:app', '--host', '127.0.0.1', '--port', '8000', '--reload'],
    {
      cwd: __dirname,
      stdio: 'inherit',
      shell: true,
    }
  );
}

const createWindow = () => {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
};

app.whenReady().then(() => {
  startBackend();
  createWindow();
});

app.on('will-quit', () => {
  if (uvicornProcess) {
    uvicornProcess.kill();
    uvicornProcess = null;
  }
});