const { app, BrowserWindow } = require('electron')

const createWindow = () => {
  const win = new BrowserWindow({
    width: 800,
    height: 600
  })

const path = require('path');

win.loadFile(path.join(__dirname, 'src', 'index.html'));}

app.whenReady().then(() => {
  createWindow()
})