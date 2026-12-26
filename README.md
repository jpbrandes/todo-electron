# Todo-electron
A desktop To-Do List application built with **Electron** for the desktop interface and **Python (FastAPI + SQLite)** for the local backend.

This current repository is a personal project of mine that is linked to two other repositories:

- ORIGINAL - https://github.com/jpbrandes/rea-repository
- FIRST REFACTORING - https://github.com/jpbrandes/todolist-app

The goal of this current repository is to refactor the ToDoList again, but this time using Electron technology. The two previous repositories were college projects; this reimplementation is my own work.

My previous projects are in Portuguese because they were college projects; since this is a personal project of mine, it's in English.

## Dependencies

Make sure you have **Node.js** (which includes `npm`) and **Python 3** installed.

First, install the Node.js / Electron dependencies:

```bash
npm install
```

Next, install the Python backend dependencies:

```bash
pip install fastapi uvicorn
```

Finally, start the application:

```bash
npm start
```

### Additional modules used in the backend

- `pathlib`: Used to manipulate and read system directory paths.
- `fastAPI`: Frameworks used in conjunction with the backend
- `CORSMiddleware`: Control CORS(Cross-Origin Resource Sharing), allowing or blocking frontends on others domains/ports.
- `BaseModel/Pydantic`: Base class for defining the expected format of inputs and outputs (JSON). It automatically validates types and converts data before it reaches the route.
- `sqlite3`: database.

### Project Structure

- `src`: It contains the application's source code (`index.html` for the front end and `main.py` for the FastAPI + SQLite back end). It also includes the `shortcuts.html` file, which lists the program's shortcuts. 
- `main.js`: Electron main process that manages the desktop window and starts/stops the backend server.
- `package-lock.json` and `package.json` describes de application.