from pathlib import Path
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import sqlite3
from typing import Literal, get_args
import csv
import io
from datetime import date
import shutil
import threading

# These two lines will create a root directory, and the database.db file will be created in that root directory so it's located alongside the backend.
BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "database.db"
BACKUP_PATH = BASE_DIR / "database.backup.db"
restore_lock = threading.Lock()


app = FastAPI()


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def restore_db_if_missing():
    with restore_lock:
        if not DB_PATH.exists() and BACKUP_PATH.exists():
            temp_path = DB_PATH.with_suffix(".tmp")
            shutil.copyfile(BACKUP_PATH, temp_path)
            temp_path.replace(DB_PATH)


def backup_db(conn):
    backup_conn = sqlite3.connect(BACKUP_PATH)
    try:
        conn.backup(backup_conn)
    finally:
        backup_conn.close()

def commit_and_backup(conn):
    conn.commit()
    backup_db(conn)


def connect_db():  # Creates the file if it is missing
    restore_db_if_missing()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            completed BOOLEAN NOT NULL DEFAULT 0
        )
    """)

    columns = [row["name"] for row in conn.execute("PRAGMA table_info(tasks)")]
    if "notes" not in columns:
        conn.execute("ALTER TABLE tasks ADD COLUMN notes TEXT NOT NULL DEFAULT ''")

    if "priority" not in columns:
        conn.execute("ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'medium'")

    if "due_date" not in columns:
        conn.execute("ALTER TABLE tasks ADD COLUMN due_date TEXT NOT NULL DEFAULT ''")

    conn.commit()

    if not BACKUP_PATH.exists():
        backup_db(conn)

    return conn


def init_db():
    connect_db().close()


init_db()

Priority = Literal["low", "medium", "high"]


DATE_PATTERN = r"^(\d{4}-\d{2}-\d{2})?$"


class Task(BaseModel):
    title: str
    completed: bool = False
    priority: Priority = "medium"
    due_date: str = Field("", pattern=DATE_PATTERN)


class TaskRestore(BaseModel):
    id: int
    title: str
    completed: bool = False
    priority: Priority = "medium"
    due_date: str = Field("", pattern=DATE_PATTERN)
    notes: str = ""


class TaskNotes(BaseModel):
    notes: str


@app.post("/tasks")
def create_task(task: Task):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO tasks (title, completed, priority, due_date) VALUES (?, ?, ?, ?)",
        (task.title, task.completed, task.priority, task.due_date),
    )
    commit_and_backup(conn)
    new_id = cursor.lastrowid
    conn.close()
    return {"id": new_id, "title": task.title, "completed": task.completed, "priority": task.priority, "due_date": task.due_date}


@app.post("/tasks/restore")
def restore_task(task: TaskRestore):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT OR REPLACE INTO tasks (id, title, completed, notes, priority, due_date)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (task.id, task.title, task.completed, task.notes, task.priority, task.due_date),
    )
    commit_and_backup(conn)
    conn.close()
    return {"id": task.id, "title": task.title, "completed": task.completed}


@app.post("/tasks/restore-bulk")
def restore_tasks_bulk(tasks: list[TaskRestore]):
    conn = connect_db()
    cursor = conn.cursor()
    for task in tasks:
        cursor.execute(
            """
            INSERT OR REPLACE INTO tasks (id, title, completed, notes, priority, due_date)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (task.id, task.title, task.completed, task.notes, task.priority, task.due_date),
        )
    commit_and_backup(conn)
    conn.close()
    return {"restored": len(tasks)}


@app.get("/tasks")
def list_tasks():
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM tasks")
    tasks = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return tasks


@app.put("/tasks/{task_id}")
def update_task(task_id: int, task: Task):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE tasks SET title = ?, completed = ?, priority = ?, due_date = ? WHERE id = ?",
        (task.title, task.completed, task.priority, task.due_date, task_id),
    )
    commit_and_backup(conn)
    conn.close()
    return {"message": "Task updated successfully!"}


@app.delete("/tasks/{task_id}")
def delete_task(task_id: int):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    commit_and_backup(conn)
    conn.close()
    return {"message": "Task deleted successfully!"}


@app.delete("/tasks")
def delete_all_tasks():
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM tasks")
    commit_and_backup(conn)
    conn.close()
    return {"message": "All tasks deleted successfully!"}


@app.put("/tasks/{task_id}/notes")
def update_notes(task_id: int, payload: TaskNotes):
    conn = connect_db()
    conn.execute("UPDATE tasks SET notes = ? WHERE id = ?", (payload.notes, task_id))
    commit_and_backup(conn)
    conn.close()
    return {"message": "Notes updated successfully!"}

CSV_FIELDS = ["title", "completed", "priority", "notes", "due_date"]


class CsvPayload(BaseModel):
    content: str


@app.get("/tasks/export")
def export_tasks():
    conn = connect_db()
    rows = conn.execute("SELECT title, completed, priority, notes, due_date FROM tasks").fetchall()
    conn.close()

    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_FIELDS)
    writer.writeheader()
    writer.writerows(dict(row) for row in rows)
    return Response(content=buffer.getvalue(), media_type="text/csv")

@app.post("/tasks/import")
def import_tasks(payload: CsvPayload):
    reader = csv.DictReader(io.StringIO(payload.content.lstrip("\ufeff"), newline=""))
    if not reader.fieldnames or "title" not in reader.fieldnames:
        raise HTTPException(400, "The CSV must have a 'title' column.")

    # Validate the whole file before writing anything

    tasks = []
    for number, row in enumerate(reader, start=1):
        title = (row.get("title") or "").strip()
        priority = (row.get("priority") or "medium").strip().lower()
        if not title or priority not in get_args(Priority):
            raise HTTPException(400, f"Invalid data in record {number}.")

        due_date = (row.get("due_date") or "").strip()
        if due_date:
            try:
                due_date = date.fromisoformat(due_date).isoformat()
            except ValueError:
                raise HTTPException(400, f"Invalid date in record {number}.")

        completed = (row.get("completed") or "").strip().lower() in ("1", "true")
        tasks.append({"title": title, "completed": completed, "priority": priority, "notes": row.get('notes') or "", "due_date": due_date})

    conn = connect_db()
    for task in tasks:
        cursor = conn.execute(
            "INSERT INTO tasks (title, completed, priority, notes, due_date) VALUES (?, ?, ?, ?, ?)",
            (task["title"], task["completed"], task["priority"], task["notes"], task["due_date"]),
        )
        task["id"] = cursor.lastrowid
    commit_and_backup(conn)
    conn.close()
    return tasks