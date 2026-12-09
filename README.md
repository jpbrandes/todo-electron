# Todo-electron
A desktop To-Do List application built with **Electron** for the desktop interface and **Python (FastAPI + SQLite)** for the local backend.

This current repository is a personal project of mine that is linked to two other repositories:

- https://github.com/jpbrandes/todolist-app
- https://github.com/jpbrandes/rea-repository

The goal of this current repository is to refactor the ToDoList again, but this time using Electron technology. The two previous repositories were college projects; this reimplementation is my own work.

My previous projects are in Portuguese because they were college projects; since this is a personal project of mine, it's in English.

## Project Structure

- `src/`: Contains the application source code (`index.html` for the frontend and `main.py` for the FastAPI + SQLite backend).
- `main.js`: Electron main process that manages the desktop window and starts/stops the backend server.

## Dependencies

First, install NPM, which is the package manager for Node.js:

```bash
npm install
```

Next, you must install the dependencies so that the backend can function properly:

```bash
pip install fastapi uvicorn
```

Finally, start the project:

```bash
npm start
```