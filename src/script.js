const MAX_HISTORY = 50;
let selectedDate = '';

// Local date as YYYY-MM-DD (toISOString would use UTC)
function toISODate(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

function setDueDate(isoDate) {
    selectedDate = isoDate;

    const chip = document.getElementById('due-chip');
    chip.hidden = !isoDate;
    chip.textContent = `Due: ${isoDate} (remove)`;

    document.querySelectorAll('.calendar-day').forEach(button => {
        button.classList.toggle('selected', button.dataset.date === isoDate);
    });
    document.getElementById('newTask').focus();
}
const undoStack = [];
const redoStack = [];
let isApplyingHistory = false;
let latestTasks = [];

function recordAction(action) {
    if (isApplyingHistory) return;
    undoStack.push(action);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0; // New action invalidates redo history
}

async function restoreTaskOnBackend(task) {
    const response = await fetch('http://127.0.0.1:8000/tasks/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id: task.id,
            title: task.title,
            completed: Boolean(task.completed),
            notes: task.notes,
            priority: task.priority,
            due_date: task.due_date
        })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

async function restoreTasksBulkOnBackend(tasks) {
    if (!tasks.length) return;
    const response = await fetch('http://127.0.0.1:8000/tasks/restore-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
            tasks.map(task => ({
                id: task.id,
                title: task.title,
                completed: Boolean(task.completed),
                notes: task.notes,
                priority: task.priority,
                due_date: task.due_date
            }))
        )
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

async function applyHistoryAction(action, direction) {
    isApplyingHistory = true;
    try {
        if (action.type === 'create') {
            if (direction === 'undo') {
                await fetch(`http://127.0.0.1:8000/tasks/${action.task.id}`, { method: 'DELETE' });
            } else {
                await restoreTaskOnBackend(action.task);
            }
        } else if (action.type === 'delete') {
            if (direction === 'undo') {
                await restoreTaskOnBackend(action.task);
            } else {
                await fetch(`http://127.0.0.1:8000/tasks/${action.task.id}`, { method: 'DELETE' });
            }
        } else if (action.type === 'update') {
            const state = direction === 'undo' ? action.before : action.after;
            await fetch(`http://127.0.0.1:8000/tasks/${state.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: state.title, completed: state.completed, priority: state.priority, due_date: state.due_date })
            });
        } else if (action.type === 'clear') {
            if (direction === 'undo') {
                await restoreTasksBulkOnBackend(action.tasks);
            } else {
                await fetch('http://127.0.0.1:8000/tasks', { method: 'DELETE' });
            }
        } else if (action.type === 'import') {
            if (direction === 'undo') {
                for (const task of action.tasks) {
                    await fetch(`http://127.0.0.1:8000/tasks/${task.id}`, { method: 'DELETE' });
                }
            } else {
                await restoreTasksBulkOnBackend(action.tasks);
            }
        } else if (action.type === 'notes') {
            const notes = direction === 'undo' ? action.before : action.after;
            await updateNotesOnBackend(action.id, notes);
        } 
        
        await loadTasks();
    } finally {
        isApplyingHistory = false;
    }
}

async function undo() {
    const action = undoStack.pop();
    if (!action) return;
    await applyHistoryAction(action, 'undo');
    redoStack.push(action);
}

async function redo() {
    const action = redoStack.pop();
    if (!action) return;
    await applyHistoryAction(action, 'redo');
    undoStack.push(action);
}

function captureTaskFocus(list){
    const li = document.activeElement.closest('#taskList li');
    if (!li) return null;

    const column = [...li.querySelectorAll('button')].indexOf(document.activeElement);

    return {
        id: li.dataset.id,
        row: [...list.querySelectorAll('li:not([hidden])')].indexOf(li),
        column: column === -1 ? 1 : column
    };
}

function restoreTaskFocus(list, savedFocus){
    if (!savedFocus) return;

    const items = [...list.querySelectorAll('li:not([hidden])')];
    if (items.length === 0) {
        document.getElementById('newTask').focus();
        return;
    }

    const li = items.find(item => item.dataset.id === savedFocus.id)
        ?? items[Math.min(savedFocus.row, items.length - 1)];

        li.querySelectorAll('button')[savedFocus.column].focus();
}

let previewTaskId = null;

function showNotesPreview(task) {
    previewTaskId = task?.id ?? null;
    document.getElementById('preview-title').textContent = task?.title ?? 'Notes preview';
    document.getElementById('preview-notes').textContent = task
        ? task.notes || 'No notes yet.'
        : 'Hover a task to see its notes.';

    const checklistEl = document.getElementById('preview-checklist');
    checklistEl.innerHTML = '';
    if (!task) {
        checklistEl.hidden = true;
        return;
    }

    const items = getTaskChecklist(task.id);
    if (items.length === 0) {
        checklistEl.hidden = true;
        return;
    }

    checklistEl.hidden = false;
    items.forEach(item => {
        const row = document.createElement('div');
        row.className = `preview-checklist-item${item.done ? ' done' : ''}`;
        row.textContent = `${item.done ? '☑' : '☐'} ${item.text}`;
        checklistEl.appendChild(row);
    });
}

const searchInput = document.getElementById('searchTask');

function normalizeText(text) {
    return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function applySearchFilter() {
    const term = normalizeText(searchInput.value.trim());
    const items = [...document.querySelectorAll('#taskList li')];

    items.forEach(li =>{
        li.hidden = !normalizeText(li.dataset.title).includes(term);
    });

    document.getElementById('noResults').hidden =
        items.length === 0 || items.some(li => !li.hidden);
}

function openSearch() {
    searchInput.hidden = false;
    searchInput.focus();
    searchInput.select();
}

function closeSearch() {
    searchInput.value = '';
    searchInput.hidden = true;
    applySearchFilter();
    document.getElementById('newTask').focus();
}

searchInput.addEventListener('input', applySearchFilter);

document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openSearch();
    } else if (e.key === 'Escape' && !searchInput.hidden && !e.target.matches('#taskList li input, #taskList li select')) {
        closeSearch();
    }
}); 

// Routine to request tasks from the backend and render them in the UI (with startup retries).
async function loadTasks(retries = 10) {
    const list = document.getElementById('taskList');

    try {
        const response = await fetch('http://127.0.0.1:8000/tasks');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const tasks = await response.json();
        latestTasks = tasks;

        renderCalendar();
        window.electronAPI?.checkNotifications?.();

        showNotesPreview(tasks.find(t => t.id === previewTaskId));

        const savedFocus = captureTaskFocus(list);
        list.innerHTML = '';

        if (tasks.length === 0) {
            list.innerHTML = '<p style="text-align: center; color: var(--border-color);">No tasks added yet.</p>';

            applySearchFilter();
            restoreTaskFocus(list, savedFocus);

            return;
        }

        tasks.forEach(task => {
            const li = document.createElement('li');
            li.dataset.id = task.id;

            li.dataset.title = task.title;
            li.addEventListener('mouseenter', () => showNotesPreview(task));
            li.addEventListener('focusin', () => showNotesPreview(task));

            const span = document.createElement('span');
            span.textContent = task.title;
            span.className = 'task-title';

            const badge = document.createElement('span');
            badge.className = `priority priority-${task.priority}`;
            badge.textContent = task.priority.toUpperCase();

            const isCompleted = Boolean(task.completed);
            li.classList.toggle('completed', isCompleted);

            const dueLabel = document.createElement('span');
            dueLabel.className = 'due-date';
            dueLabel.textContent = task.due_date;
            li.classList.toggle('overdue',
                !isCompleted && task.due_date !== '' && task.due_date < toISODate(new Date()));

            const actions = document.createElement('div');
            actions.className = 'actions';

            const btnComplete = document.createElement('button');
            btnComplete.className = 'btn-complete';
            btnComplete.textContent = isCompleted ? 'Reopen' : 'Complete';
            btnComplete.onclick = () => toggleTask(task);

            const btnEdit = document.createElement('button');
            btnEdit.className = 'btn-edit';
            btnEdit.textContent = 'Edit';
            btnEdit.onclick = () => startEditing(span, btnEdit, task);

            const btnNotes = document.createElement('button');
            btnNotes.className = 'btn-notes';
            btnNotes.textContent = 'Notes';
            btnNotes.onclick = () => openNotes(task);

            const btnDelete = document.createElement('button');
            btnDelete.className = 'btn-delete';
            btnDelete.textContent = 'Delete';
            btnDelete.onclick = () => deleteTask(task.id);

            actions.appendChild(btnComplete);
            actions.appendChild(btnEdit);
            actions.appendChild(btnNotes);
            actions.appendChild(btnDelete);

            li.appendChild(span);
            li.appendChild(badge);
            li.appendChild(dueLabel);
            li.appendChild(actions);
            list.appendChild(li);
        });

        applySearchFilter();

        restoreTaskFocus(list, savedFocus);

    } catch (error) {
        if (retries > 0) {
            setTimeout(() => loadTasks(retries - 1), 300);
        } else {
            list.innerHTML = '<p style="text-align: center; color: var(--danger-color);">Could not connect to backend.</p>';
        }
    }
}

function startEditing(span, btnEdit, task) {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = task.title;
    input.style.flex = '1';
    input.style.marginRight = '10px';

    const prioritySelect = document.createElement('select');
    prioritySelect.setAttribute('aria-label', "Priority");
    ['low', 'medium', 'high'].forEach(level => {
        prioritySelect.add(new Option(level.toUpperCase(), level));
    });
    prioritySelect.value = task.priority;

    const dueInput = document.createElement('input');
    dueInput.type = 'date';
    dueInput.setAttribute('aria-label', 'Due date');
    dueInput.value = task.due_date;

    const btnSave = document.createElement('button');
    btnSave.className = 'btn-complete';
    btnSave.textContent = 'Save';

    const saveChanges = async () => {
        const newTitle = input.value.trim();
        if (!newTitle) return;

        const before = { id: task.id, title: task.title, completed: Boolean(task.completed), priority: task.priority, due_date: task.due_date };
        const after = { id: task.id, title: newTitle, completed: Boolean(task.completed), priority: prioritySelect.value, due_date: dueInput.value };

        await fetch(`http://127.0.0.1:8000/tasks/${task.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: after.title,
                completed: after.completed,
                priority: after.priority,
                due_date: after.due_date
            })
        });

        recordAction({ type: 'update', before, after });
        loadTasks();
    };

    btnSave.onclick = saveChanges;

    const handleEditKeys = (e) => {
        if (e.key === 'Enter' && !e.repeat) {
            e.preventDefault();
            saveChanges();
        }

        if (e.key === 'Escape') loadTasks();
    };

    [input, prioritySelect, dueInput].forEach(control => control.onkeydown = handleEditKeys);

    const li = btnEdit.closest('li');
    li.classList.add('editing');
    li.querySelector('.priority').replaceWith(prioritySelect);
    li.querySelector('.due-date').replaceWith(dueInput);
    span.replaceWith(input);

    btnEdit.replaceWith(btnSave);
    input.focus();
}

async function addTask() {
    const input = document.getElementById('newTask');
    const title = input.value.trim();
    if (!title) return;
    const priority = document.getElementById('newPriority').value;

    const response = await fetch('http://127.0.0.1:8000/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, completed: false, priority, due_date: selectedDate })
    });

    if (!response.ok) return;
    const created = await response.json();

    recordAction({
        type: 'create',
        task: { id: created.id, title: created.title, completed: Boolean(created.completed), priority: created.priority, due_date: created.due_date }
    });

    input.value = '';
    setDueDate('');
    input.blur();
    await loadTasks();
}

async function toggleTask(task) {
    const before = { id: task.id, title: task.title, completed: Boolean(task.completed), priority: task.priority, due_date: task.due_date };
    const after = { id: task.id, title: task.title, completed: !task.completed, priority: task.priority, due_date: task.due_date };

    try {
        const response = await fetch(`http://127.0.0.1:8000/tasks/${task.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: after.title,
                completed: after.completed,
                priority: after.priority,
                due_date: after.due_date
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        recordAction({ type: 'update', before, after });
    } catch (error) {
        console.error('Failed to update task:', error);
        alert("Could not update the task.");
    }

    loadTasks();
}

async function deleteTask(id) {
    const existing = latestTasks.find(t => t.id === id);

    const response = await fetch(`http://127.0.0.1:8000/tasks/${id}`, {
        method: 'DELETE'
    });

    if (response.ok && existing) {
        recordAction({
            type: 'delete',
            task: { id: existing.id, title: existing.title, completed: Boolean(existing.completed), notes: existing.notes, priority: existing.priority, due_date: existing.due_date }
        });
    }

    loadTasks();
}

async function deleteAllTasks() {
    if (latestTasks.length === 0) return;

    if (confirm("Are you sure you want to delete ALL tasks?")) {
        const snapshot = latestTasks.map(t => ({
            id: t.id,
            title: t.title,
            completed: Boolean(t.completed),
            notes: t.notes,
            priority: t.priority,
            due_date: t.due_date
        }));

        const response = await fetch('http://127.0.0.1:8000/tasks', {
            method: 'DELETE'
        });

        if (response.ok && snapshot.length > 0) {
            recordAction({ type: 'clear', tasks: snapshot });
        }

        loadTasks();
    }
}

function toggleTheme() {
    document.body.classList.toggle('dark-mode');
    const button = document.getElementById('theme-toggle-btn');

    if (document.body.classList.contains('dark-mode')) {
        localStorage.setItem('theme', 'dark');
        button.innerHTML = 'Light Mode';
    } else {
        localStorage.setItem('theme', 'light');
        button.innerHTML = 'Dark Mode';
    }
}

const notesDialog = document.getElementById('notes-dialog');
const notesText = document.getElementById('notes-text');
let notesTask = null;

function openNotes(task){
    notesTask = task;
    document.getElementById('notes-title').textContent = task.title;
    notesText.value = task.notes;
    draftChecklist = getTaskChecklist(task.id);
    document.getElementById('checklist-input').value = '';
    renderChecklistEditor();
    notesDialog.showModal();
}

async function updateNotesOnBackend(id, notes) {
    const response = await fetch(`http://127.0.0.1:8000/tasks/${id}/notes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json'},
        body: JSON.stringify({notes})
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

async function saveNotes() {
    const {id, notes: before} = notesTask;
    const after = notesText.value;
    const beforeChecklist = getTaskChecklist(id);
    const checklistChanged = JSON.stringify(beforeChecklist) !== JSON.stringify(draftChecklist);

    if (after !== before){
        try {
            await updateNotesOnBackend(id, after);
            recordAction ({type: 'notes', id, before, after});
        } catch (error) {
            console.error('Failed to save notes:', error);
            alert('Could not save the notes.');
            return;
        }
    }

    if (checklistChanged) {
        setTaskChecklist(id, draftChecklist);
    }

    notesDialog.close();
    await loadTasks();
}

notesDialog.addEventListener('keydown', (e) => {
    e.stopPropagation();

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat) {
        e.preventDefault();
        saveNotes();
    }
});

// Undo / Redo shortcuts (Ctrl+Z / Ctrl+Shift+Z)
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return;

    const isTaskEditorInput = e.target.matches('#taskList li input, textarea');
    const isEmptyNewTaskInput = e.target.id === 'newTask' && e.target.value.trim() === '';
    const isTypingInInput = e.target.matches('input, textarea') && !isEmptyNewTaskInput;

    if (isTaskEditorInput || isTypingInInput) return;

    const key = e.key.toLowerCase();
    if (key === 'z' && e.shiftKey) {
        e.preventDefault();
        redo();
    } else if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey) return;

    // Let "/" be typed normally
    if (e.target.matches('input, textarea')) return;

    e.preventDefault();
    document.getElementById('newTask').focus();
});

document.getElementById('newTask').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.repeat) addTask();
});

document.addEventListener('keydown', (e) => {
    const isShortcut = (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd';
    if (!isShortcut || e.repeat) return;

    e.preventDefault();
    deleteAllTasks();
});

// Delete the focused task
document.addEventListener('keydown', (e) => {
    const isShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'd';
    if (!isShortcut || e.repeat) return;

    e.preventDefault();

    // Ignore while typing, to avoid deleting a task during editing
    if (document.activeElement.matches('input, select, textarea')) return;

    const li = document.activeElement.closest('#taskList li');
    if (li) li.querySelector('.btn-delete').click();
});

document.addEventListener('keydown', (e) => {
    const isShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e';
    if (!isShortcut || e.repeat) return;

    e.preventDefault();

    const li = document.activeElement.closest('#taskList li');
    li?.querySelector('.btn-edit')?.click();
});

document.addEventListener('keydown', (e) => {
    const isShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k';
    if (!isShortcut || e.repeat) return;

    e.preventDefault();

    const li = document.activeElement.closest('#taskList li');

    if (!li || li.querySelector('input')) return;

    li.querySelector('.btn-complete').click();
});

document.addEventListener('keydown', (e)=> {
    const isShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'i';
    if (!isShortcut || e.repeat) return;

    e.preventDefault();

    const li = document.activeElement.closest('#taskList li');
    li?.querySelector('.btn-notes')?.click();
});

const importInput = document.getElementById('import-file');

async function exportTasks() {
    try {
        const response = await fetch('http://127.0.0.1:8000/tasks/export');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        // The BOM helps spreadsheet apps detect UTF-8
        const blob = new Blob(['\uFEFF' + await response.text()], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'tasks.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
        console.error('Failed to export tasks:', error);
        alert('Could not export the tasks.');
    }
}

async function importTasks(file) {
    try {
        const response = await fetch('http://127.0.0.1:8000/tasks/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: await file.text() })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail);

        if (data.length) recordAction({ type: 'import', tasks: data });
        await loadTasks();
    } catch (error) {
        console.error('Failed to import tasks:', error);
        alert(`Could not import the file. ${error.message}`);
    }
}

importInput.addEventListener('change', () => {
    const [file] = importInput.files;
    if (file) importTasks(file);
    importInput.value = ''; // Allows picking the same file again
});

// Export / Import shortcuts (Ctrl+Shift+Q / Ctrl+Shift+E)
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.repeat) return;

    // e.code identifies the physical key, regardless of Shift or layout
    if (e.code === 'KeyQ') {
        e.preventDefault();
        exportTasks();
    } else if (e.code === 'KeyE') {
        e.preventDefault();
        importInput.click();
    }
});

let calendarDate = new Date();

function renderCalendar() {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const todayIso = toISODate(new Date());
    const days = document.getElementById('calendar-days');

    const tasksByDate = new Map();
    for (const task of latestTasks) {
        if (!task.due_date) continue;
        if (!tasksByDate.has(task.due_date)) {
            tasksByDate.set(task.due_date, { pending: 0, highPriority: 0, completed: 0 });
        }

        const counts = tasksByDate.get(task.due_date);
        if (task.completed) {
            counts.completed += 1;
        } else {
            counts.pending += 1;
            if (task.priority === 'high') {
                counts.highPriority += 1;
            }
        }
    }

    document.getElementById('calendar-title').textContent = 
        calendarDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    days.innerHTML = '';

    for (let i = 0; i < firstWeekday; i++) {    
        days.appendChild(document.createElement('span'));
    }

    for (let day = 1; day <= totalDays; day++) {
        const cell = document.createElement('button');
        const isoDate = toISODate(new Date(year, month, day));
        const counts = tasksByDate.get(isoDate);

        cell.textContent = day;
        cell.className = 'calendar-day';
        cell.dataset.date = isoDate;
        cell.classList.toggle('today', isoDate === todayIso);
        cell.classList.toggle('selected', isoDate === selectedDate);

        if (counts) {
            const isOverdueDay = counts.pending > 0 && isoDate < todayIso;

            if (isOverdueDay) {
                cell.classList.add('has-overdue');   
            } else if (counts.highPriority > 0) {
                cell.classList.add('has-high-priority');
            } else if (counts.pending > 0) {
                cell.classList.add('has-tasks');
            } else if (counts.completed > 0) {
                cell.classList.add('has-completed-tasks');
            }

            const parts = [];
            if (isOverdueDay) parts.push(`${counts.pending} overdue`);
            else if (counts.pending > 0) parts.push(`${counts.pending} pending`);
            if (counts.highPriority > 0) parts.push(`${counts.highPriority} high priority`);
            if (counts.completed > 0) parts.push(`${counts.completed} completed`);
            cell.title = parts.join(', ');
        }

        cell.onclick = () => setDueDate(cell.dataset.date);
        days.appendChild(cell);
    }
}

function changeMonth(offset) {
    calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + offset, 1);
    renderCalendar();
}

renderCalendar();

// Rows of focusable elements, ordered from top to bottom
function getNavigationRows() {
    const rows = [
        [...document.querySelectorAll('#clear-all-btn, #theme-toggle-btn')],
        [...document.querySelectorAll('.input-group input, .input-group select, .input-group button')]
    ];

    const chip = document.getElementById('due-chip');
    if (!chip.hidden) rows.push([chip]);

    if (!searchInput.hidden) rows.push([searchInput]);

    document.querySelectorAll('#taskList li:not([hidden])').forEach(li => {
        rows.push([...li.querySelectorAll('input, select, button')]);
    });

    rows.push([...document.querySelectorAll('.data-actions button')]);
    rows.push([...document.querySelectorAll('.calendar-header button')]);
    rows.push([document.querySelector('.calendar-day.selected, .calendar-day.today')
        ?? document.querySelector('.calendar-day')]);

    return rows;
}

// Remember the focused position, since re-rendering the list drops focus
let lastPosition = { row: 1, col: 0 };

document.addEventListener('focusin', (e) => {
    const rows = getNavigationRows();
    const row = rows.findIndex(items => items.includes(e.target));
    if (row !== -1) lastPosition = { row, col: rows[row].indexOf(e.target) };
});

// Arrow key navigation
document.addEventListener('keydown', (e) => {
    const moves = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1]
    };

    if (!moves[e.key] || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

    const [rowStep, colStep] = moves[e.key];
    const current = document.activeElement;

    // Date fields need the arrows to change day, month and year
    if (current.matches('input[type="date"]')) return;

    // Inside text fields, only leave when the cursor is already at the edge
    if (current.matches('input[type="text"]') && colStep !== 0) {
        const edge = colStep < 0 ? 0 : current.value.length;
        if (current.selectionStart != edge || current.selectionEnd !== edge) return;
    }

    e.preventDefault();

    // Calendar days move by one day or by one week
    if (current.matches('.calendar-day')) {
        const days = [...document.querySelectorAll('.calendar-day')];
        const step = rowStep * 7 + colStep;
        const target = days[days.indexOf(current) + step];

        if (target) target.focus();
        else if (e.key === 'ArrowUp') document.querySelector('.calendar-header button').focus();
        return;
    }

    const rows = getNavigationRows();
    const clamp = (value, max) => Math.max(0, Math.min(value, max));
    let row = rows.findIndex(items => items.includes(current));
    let col;

    if (row === -1) {
        // Nothing focused: restore the last known position
        row = clamp(lastPosition.row, rows.length - 1);
        col = clamp(lastPosition.col, rows[row].length - 1);
    } else {
        col = rows[row].indexOf(current);
        row = clamp(row + rowStep, rows.length - 1);
        col = clamp(col + colStep, rows[row].length - 1);
    }

    rows[row][col].focus();
});

document.addEventListener('keydown', (e) => {
    const isShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's';
    if (!isShortcut || e.repeat) return;

    e.preventDefault();
    toggleTheme();
});

const CHECKLIST_STORAGE_KEY = 'task_note_checklists_v1';
let draftChecklist = [];

function loadChecklistMap() {
    try {
        return JSON.parse(localStorage.getItem(CHECKLIST_STORAGE_KEY) || '{}');
    } catch {
        return {};
    }
}

function saveChecklistMap(map) {
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(map));
}

function getTaskChecklist(taskId) {
    const map = loadChecklistMap();
    const items = map[String(taskId)];
    return Array.isArray(items) ? items.map(item => ({ ...item })) : [];
}

function setTaskChecklist(taskId, items) {
    const map = loadChecklistMap();
    if (items.length > 0) {
        map[String(taskId)] = items;
    } else {
        delete map[String(taskId)];
    }
    saveChecklistMap(map);
}

function renderChecklistEditor() {
    const container = document.getElementById('checklist-items');
    const progress = document.getElementById('checklist-progress');
    container.innerHTML = '';

    const doneCount = draftChecklist.filter(item => item.done).length;
    progress.textContent = `${doneCount}/${draftChecklist.length}`;

    draftChecklist.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = `checklist-item${item.done ? ' done' : ''}`;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = Boolean(item.done);
        checkbox.onchange = () => {
            draftChecklist[index].done = checkbox.checked;
            renderChecklistEditor();
        };

        const label = document.createElement('span');
        label.textContent = item.text;

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'checklist-remove';
        removeBtn.textContent = 'Remove';
        removeBtn.onclick = () => {
            draftChecklist.splice(index, 1);
            renderChecklistEditor();
        };

        row.appendChild(checkbox);
        row.appendChild(label);
        row.appendChild(removeBtn);
        container.appendChild(row);
    });
}

function addChecklistItem() {
    const input = document.getElementById('checklist-input');
    const text = input.value.trim();
    if (!text) return;
    draftChecklist.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        done: false
    });
    input.value = '';
    renderChecklistEditor();
    input.focus();
}

document.getElementById('checklist-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        addChecklistItem();
    }
});

window.addEventListener('DOMContentLoaded', () => {
    const savedTheme = localStorage.getItem('theme');
    const button = document.getElementById('theme-toggle-btn');

    if (savedTheme === 'dark') {
        document.body.classList.add('dark-mode');
        if (button) button.innerHTML = 'Light Mode';
    }
    loadTasks();
});