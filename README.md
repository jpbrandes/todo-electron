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

- `from pathlib import Path`: Handles file and folder paths in a portable manner across operating systems (e.g., setting the path to the SQLite .db file).
- `from fastapi import FastAPI, HTTPException, Response`: FastAPI creates the application and routes; HTTPException triggers standard HTTP errors (e.g., 404, 400); Response allows you to control the status, headers, and raw body (useful for returning files).
- `from fastapi.middleware.cors import CORSMiddleware`: Configure CORS to allow a front-end running on a different domain or port (e.g., React/Vite on localhost:5173) to make requests to the API in the browser.
- `from pydantic import BaseModel, Field`: Defines the API input and output contracts/schemas with automatic validation; Field adds rules (min/max, default, description, alias).
- `import sqlite3`: Python's standard library for connecting to, executing SQL, and persisting data in a local SQLite database.
- `from typing import Literal, get_args`: A literal restricts a field to exact values (e.g., Literal[“pending”, “paid”]); get_args retrieves these values at runtime (e.g., to validate or set up filters).
- `import csv`: Reads and writes data in CSV format (e.g., generates spreadsheets/reports from database rows).
- `import io`: Creates buffers in memory (like io.StringIO), often used in conjunction with csv and Response to generate and download a CSV file without saving a temporary file to disk.
- `from datetime import date`: Represents dates (year-month-day, without a time), which is useful for due date/posting fields, period filters, and validation in Pydantic.
- `import shutil`: High-level operations for file handling. 
- `import threading`: Allows run multiple tasks within a single process.



### Project Structure

- `src`: It contains the application's source code (`index.html` for the front end and `main.py` for the FastAPI + SQLite back end). It also includes the `shortcuts.html` file, which lists the program's shortcuts. 
- `main.js`: Electron main process that manages the desktop window and starts/stops the backend server.
- `package-lock.json` and `package.json` describes de application.