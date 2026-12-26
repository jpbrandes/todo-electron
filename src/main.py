from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
from typing import Literal

# These two lines will create a root directory, and the database.db file will be created in that root directory so it's located alongside the backend.
BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "database.db"


app = FastAPI()


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def connect_db():  # Creates the file if it is missing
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

    conn.commit()
    return conn


def init_db():
    connect_db().close()


init_db()

Priority = Literal["low", "medium", "high"]


class Task(BaseModel):
    title: str
    completed: bool = False
    priority: Priority = "medium"


class TaskRestore(BaseModel):
    id: int
    title: str
    completed: bool = False
    priority: Priority = "medium"
    notes: str = ""


class TaskNotes(BaseModel):
    notes: str


@app.post("/tasks")
def create_task(task: Task):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO tasks (title, completed, priority) VALUES (?, ?, ?)",
        (task.title, task.completed, task.priority),
    )
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()
    return {"id": new_id, "title": task.title, "completed": task.completed, "priority": task.priority}


@app.post("/tasks/restore")
def restore_task(task: TaskRestore):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT OR REPLACE INTO tasks (id, title, completed, notes, priority)
        VALUES (?, ?, ?, ?, ?)
        """,
        (task.id, task.title, task.completed, task.notes, task.priority),
    )
    conn.commit()
    conn.close()
    return {"id": task.id, "title": task.title, "completed": task.completed}


@app.post("/tasks/restore-bulk")
def restore_tasks_bulk(tasks: list[TaskRestore]):
    conn = connect_db()
    cursor = conn.cursor()
    for task in tasks:
        cursor.execute(
            """
            INSERT OR REPLACE INTO tasks (id, title, completed, notes, priority)
            VALUES (?, ?, ?, ?, ?)
            """,
            (task.id, task.title, task.completed, task.notes, task.priority),
        )
    conn.commit()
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
        "UPDATE tasks SET title = ?, completed = ?, priority = ? WHERE id = ?",
        (task.title, task.completed, task.priority, task_id),
    )
    conn.commit()
    conn.close()
    return {"message": "Task updated successfully!"}


@app.delete("/tasks/{task_id}")
def delete_task(task_id: int):
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    conn.commit()
    conn.close()
    return {"message": "Task deleted successfully!"}


@app.delete("/tasks")
def delete_all_tasks():
    conn = connect_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM tasks")
    conn.commit()
    conn.close()
    return {"message": "All tasks deleted successfully!"}


@app.put("/tasks/{task_id}/notes")
def update_notes(task_id: int, payload: TaskNotes):
    conn = connect_db()
    conn.execute("UPDATE tasks SET notes = ? WHERE id = ?", (payload.notes, task_id))
    conn.commit()
    conn.close()
    return {"message": "Notes updated successfully!"}