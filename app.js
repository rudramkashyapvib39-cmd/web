/* ============================================================
   GRID — Daily Console
   Vanilla JS, localStorage-backed. No build step.
   ============================================================ */

const STORE_KEYS = {
  subjects: 'grid_subjects',
  slots: 'grid_slots',
  todos: 'grid_todos',
  logs: 'grid_logs',
  habits: 'grid_habits',
  habitEntries: 'grid_habitEntries',
  goals: 'grid_goals',
};

const SUBJECT_COLORS = ['#ffb454','#5fd4c8','#e5675f','#9d8cff','#7ec8e3','#f2a6d6','#c9d96b'];

function load(key){
  try{
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  }catch(e){ return []; }
}
function save(key, val){ localStorage.setItem(key, JSON.stringify(val)); }
function uid(){ return Math.random().toString(36).slice(2,10) + Date.now().toString(36).slice(-4); }
function todayISO(){ const d = new Date(); return d.toISOString().slice(0,10); }
function fmtDateLabel(iso){
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { weekday:'short', day:'2-digit', month:'short' });
}

/* ---------------- state ---------------- */
let subjects = load(STORE_KEYS.subjects);
let slots = load(STORE_KEYS.slots);
let todos = load(STORE_KEYS.todos);
let logs = load(STORE_KEYS.logs); // object keyed by date -> {text}
if (Array.isArray(logs)) logs = {}; // migrate safety
let habits = load(STORE_KEYS.habits);
let habitEntries = load(STORE_KEYS.habitEntries);
let goals = load(STORE_KEYS.goals);

/* ============================================================
   NAVIGATION
   ============================================================ */
const navBtns = document.querySelectorAll('.nav-btn');
navBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    navBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-' + btn.dataset.page).classList.add('active');
    if (btn.dataset.page === 'habits') renderHabitChart();
  });
});

/* clock */
function tickClock(){
  const now = new Date();
  document.getElementById('clockTime').textContent =
    now.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
  document.getElementById('clockDate').textContent =
    now.toLocaleDateString('en-GB', { weekday:'short', day:'2-digit', month:'short' });
}
tickClock();
setInterval(tickClock, 15000);

/* ============================================================
   SUBJECTS
   ============================================================ */
function subjectById(id){ return subjects.find(s => s.id === id); }

function renderSubjectChips(){
  const wrap = document.getElementById('subjectChips');
  document.getElementById('subjectCount').textContent = subjects.length + (subjects.length === 1 ? ' subject' : ' subjects');
  if (!subjects.length){
    wrap.innerHTML = '<span class="empty-note">No subjects yet — add your first one.</span>';
  } else {
    wrap.innerHTML = subjects.map(s => `
      <span class="chip">
        <span class="chip-dot" style="background:${s.color}"></span>
        ${escapeHTML(s.name)}
        <button data-del-subject="${s.id}" title="Remove">✕</button>
      </span>
    `).join('');
  }
  // repopulate selects
  const slotSel = document.getElementById('slotSubject');
  const todoSel = document.getElementById('todoSubject');
  const opts = subjects.map(s => `<option value="${s.id}">${escapeHTML(s.name)}</option>`).join('');
  slotSel.innerHTML = subjects.length ? opts : '<option value="">Add a subject first</option>';
  todoSel.innerHTML = '<option value="">No subject</option>' + opts;
}

function escapeHTML(str){
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

document.getElementById('subjectChips').addEventListener('click', e => {
  const id = e.target.dataset.delSubject;
  if (!id) return;
  if (!confirm('Remove this subject? Existing slots/tasks tagged with it will keep the tag but lose the color.')) return;
  subjects = subjects.filter(s => s.id !== id);
  save(STORE_KEYS.subjects, subjects);
  renderSubjectChips(); renderWeekGrid(); renderTodos();
});

/* subject modal + color picker */
const subjectModal = document.getElementById('subjectModal');
const colorRow = document.getElementById('colorRow');
let pickedColor = SUBJECT_COLORS[0];
function buildColorRow(){
  colorRow.innerHTML = SUBJECT_COLORS.map((c,i) => `
    <div class="color-swatch ${i===0 ? 'selected':''}" style="background:${c}" data-color="${c}"></div>
  `).join('');
}
buildColorRow();
colorRow.addEventListener('click', e => {
  const sw = e.target.closest('.color-swatch');
  if (!sw) return;
  colorRow.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
  sw.classList.add('selected');
  pickedColor = sw.dataset.color;
});
document.getElementById('openSubjectModal').addEventListener('click', () => {
  pickedColor = SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length];
  buildColorRow();
  colorRow.children[subjects.length % SUBJECT_COLORS.length]?.classList.add('selected');
  subjectModal.classList.add('show');
  document.getElementById('subjectName').focus();
});
document.getElementById('closeSubjectModal').addEventListener('click', () => subjectModal.classList.remove('show'));
document.getElementById('subjectForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = document.getElementById('subjectName').value.trim();
  if (!name) return;
  subjects.push({ id: uid(), name, color: pickedColor });
  save(STORE_KEYS.subjects, subjects);
  document.getElementById('subjectName').value = '';
  subjectModal.classList.remove('show');
  renderSubjectChips(); renderWeekGrid(); renderTodos();
});

/* ============================================================
   TIMETABLE — SLOTS
   ============================================================ */
const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

document.getElementById('slotForm').addEventListener('submit', e => {
  e.preventDefault();
  const subjectId = document.getElementById('slotSubject').value;
  if (!subjectId){ alert('Add a subject first.'); return; }
  const day = document.getElementById('slotDay').value;
  const start = document.getElementById('slotStart').value;
  const end = document.getElementById('slotEnd').value;
  if (!start || !end) return;
  slots.push({ id: uid(), subjectId, day, start, end });
  save(STORE_KEYS.slots, slots);
  document.getElementById('slotStart').value = '';
  document.getElementById('slotEnd').value = '';
  renderWeekGrid();
});

function renderWeekGrid(){
  const grid = document.getElementById('weekGrid');
  grid.innerHTML = DAYS.map(day => {
    const daySlots = slots
      .filter(s => s.day === day)
      .sort((a,b) => a.start.localeCompare(b.start));
    const items = daySlots.map(s => {
      const subj = subjectById(s.subjectId);
      const color = subj ? subj.color : '#5c6577';
      const name = subj ? subj.name : '(deleted)';
      return `
        <div class="slot-item" style="background:${color}22; border:1px solid ${color}55; color:${color}">
          <button class="slot-del" data-del-slot="${s.id}" title="Remove">✕</button>
          <span class="slot-time">${s.start}–${s.end}</span>
          ${escapeHTML(name)}
        </div>`;
    }).join('') || '<span class="empty-note" style="font-size:11px">—</span>';
    return `<div class="day-col"><div class="day-col-label">${day}</div>${items}</div>`;
  }).join('');
}
document.getElementById('weekGrid').addEventListener('click', e => {
  const id = e.target.dataset.delSlot;
  if (!id) return;
  slots = slots.filter(s => s.id !== id);
  save(STORE_KEYS.slots, slots);
  renderWeekGrid();
});

/* ============================================================
   TO-DO
   ============================================================ */
document.getElementById('todoDate').value = todayISO();

document.getElementById('todoForm').addEventListener('submit', e => {
  e.preventDefault();
  const title = document.getElementById('todoTitle').value.trim();
  if (!title) return;
  todos.push({
    id: uid(),
    title,
    subjectId: document.getElementById('todoSubject').value || null,
    dueDate: document.getElementById('todoDate').value || todayISO(),
    priority: document.getElementById('todoPriority').value,
    done: false,
  });
  save(STORE_KEYS.todos, todos);
  document.getElementById('todoTitle').value = '';
  renderTodos();
});

let todoFilter = 'all';
document.getElementById('todoFilter').addEventListener('click', e => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  document.querySelectorAll('#todoFilter .seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  todoFilter = btn.dataset.filter;
  renderTodos();
});

function renderTodos(){
  const list = document.getElementById('todoList');
  const today = todayISO();
  let items = [...todos];
  if (todoFilter === 'today') items = items.filter(t => t.dueDate === today && !t.done);
  else if (todoFilter === 'upcoming') items = items.filter(t => t.dueDate > today && !t.done);
  else if (todoFilter === 'done') items = items.filter(t => t.done);
  else items = items.filter(t => !t.done || t.dueDate === today);

  items.sort((a,b) => (a.done - b.done) || a.dueDate.localeCompare(b.dueDate));

  document.getElementById('todoEmpty').hidden = items.length !== 0;
  list.innerHTML = items.map(t => {
    const subj = t.subjectId ? subjectById(t.subjectId) : null;
    return `
      <li class="task-item">
        <button class="task-check ${t.done ? 'done':''}" data-toggle="${t.id}">${t.done ? '✓' : ''}</button>
        <div class="task-body">
          <div class="task-title ${t.done ? 'done':''}">${escapeHTML(t.title)}</div>
          <div class="task-meta">
            ${subj ? `<span style="color:${subj.color}">${escapeHTML(subj.name)}</span> · ` : ''}
            ${t.dueDate}
          </div>
        </div>
        <span class="pill pill-${t.priority}">${t.priority}</span>
        <button class="btn-icon" data-del-todo="${t.id}" title="Delete">✕</button>
      </li>`;
  }).join('');
}
document.getElementById('todoList').addEventListener('click', e => {
  const toggleId = e.target.dataset.toggle;
  const delId = e.target.dataset.delTodo;
  if (toggleId){
    const t = todos.find(x => x.id === toggleId);
    if (t) t.done = !t.done;
    save(STORE_KEYS.todos, todos);
    renderTodos(); renderLogSummary();
  }
  if (delId){
    todos = todos.filter(t => t.id !== delId);
    save(STORE_KEYS.todos, todos);
    renderTodos(); renderLogSummary();
  }
});

/* ============================================================
   DAILY LOG
   ============================================================ */
const logDateInput = document.getElementById('logDate');
logDateInput.value = todayISO();

function currentLogDate(){ return logDateInput.value || todayISO(); }

function renderLogSummary(){
  const date = currentLogDate();
  document.getElementById('logDateLabel').textContent = fmtDateLabel(date);
  const dayTodos = todos.filter(t => t.dueDate === date);
  const doneCt = dayTodos.filter(t => t.done).length;
  document.getElementById('logTaskSummary').textContent =
    dayTodos.length ? `${doneCt}/${dayTodos.length} tasks done` : 'no tasks logged for this date';
  document.getElementById('logText').value = (logs[date] && logs[date].text) || '';
}

logDateInput.addEventListener('change', renderLogSummary);

document.getElementById('saveLog').addEventListener('click', () => {
  const date = currentLogDate();
  logs[date] = { text: document.getElementById('logText').value };
  save(STORE_KEYS.logs, logs);
  const flag = document.getElementById('logSaved');
  flag.classList.add('show');
  setTimeout(() => flag.classList.remove('show'), 1400);
  renderLogHistory();
});

function renderLogHistory(){
  const wrap = document.getElementById('logHistory');
  const dates = Object.keys(logs).filter(d => logs[d].text && logs[d].text.trim()).sort().reverse();
  if (!dates.length){
    wrap.innerHTML = '<p class="empty-state">No entries yet.</p>';
    return;
  }
  wrap.innerHTML = dates.slice(0, 30).map(d => `
    <li data-open-log="${d}">
      <span class="log-hist-date">${d}</span>
      <span class="log-hist-preview">${escapeHTML(logs[d].text.replace(/\n/g,' ').slice(0,90))}</span>
    </li>
  `).join('');
}
document.getElementById('logHistory').addEventListener('click', e => {
  const li = e.target.closest('[data-open-log]');
  if (!li) return;
  logDateInput.value = li.dataset.openLog;
  renderLogSummary();
});

/* ============================================================
   HABITS
   ============================================================ */
const habitModal = document.getElementById('habitModal');
document.getElementById('openHabitModal').addEventListener('click', () => {
  habitModal.classList.add('show');
  document.getElementById('habitName').focus();
});
document.getElementById('closeHabitModal').addEventListener('click', () => habitModal.classList.remove('show'));
document.getElementById('habitForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = document.getElementById('habitName').value.trim();
  if (!name) return;
  habits.push({ id: uid(), name });
  save(STORE_KEYS.habits, habits);
  document.getElementById('habitName').value = '';
  habitModal.classList.remove('show');
  renderHabitTable(); renderHabitChart();
});

function lastNDates(n){
  const arr = [];
  for (let i = n - 1; i >= 0; i--){
    const d = new Date();
    d.setDate(d.getDate() - i);
    arr.push(d.toISOString().slice(0,10));
  }
  return arr;
}

function isHabitDone(habitId, date){
  return habitEntries.some(e => e.habitId === habitId && e.date === date && e.done);
}
function toggleHabitEntry(habitId, date){
  const existing = habitEntries.find(e => e.habitId === habitId && e.date === date);
  if (existing) existing.done = !existing.done;
  else habitEntries.push({ id: uid(), habitId, date, done: true });
  save(STORE_KEYS.habitEntries, habitEntries);
}

function renderHabitTable(){
  const table = document.getElementById('habitTable');
  document.getElementById('habitEmpty').hidden = habits.length !== 0;
  if (!habits.length){ table.innerHTML = ''; return; }
  const week = lastNDates(7);
  const head = `<tr><th>Habit</th>${week.map(d => `<th>${d.slice(8,10)}/${d.slice(5,7)}</th>`).join('')}</tr>`;
  const rows = habits.map(h => `
    <tr>
      <td>${escapeHTML(h.name)}<button class="habit-del" data-del-habit="${h.id}" title="Delete">✕</button></td>
      ${week.map(d => `<td><button class="habit-box ${isHabitDone(h.id,d) ? 'done':''}" data-toggle-habit="${h.id}" data-date="${d}"></button></td>`).join('')}
    </tr>
  `).join('');
  table.innerHTML = head + rows;
}
document.getElementById('habitTable').addEventListener('click', e => {
  const toggleBtn = e.target.closest('[data-toggle-habit]');
  const delBtn = e.target.closest('[data-del-habit]');
  if (toggleBtn){
    toggleHabitEntry(toggleBtn.dataset.toggleHabit, toggleBtn.dataset.date);
    renderHabitTable(); renderHabitChart();
  }
  if (delBtn){
    const id = delBtn.dataset.delHabit;
    habits = habits.filter(h => h.id !== id);
    habitEntries = habitEntries.filter(e => e.habitId !== id);
    save(STORE_KEYS.habits, habits);
    save(STORE_KEYS.habitEntries, habitEntries);
    renderHabitTable(); renderHabitChart();
  }
});

let habitChart = null;
function renderHabitChart(){
  const canvas = document.getElementById('habitChart');
  const days = lastNDates(14);
  const data = days.map(d => {
    if (!habits.length) return 0;
    const doneCt = habits.filter(h => isHabitDone(h.id, d)).length;
    return Math.round((doneCt / habits.length) * 100);
  });
  const avg = data.length ? Math.round(data.reduce((a,b) => a+b, 0) / data.length) : 0;
  document.getElementById('habitAvg').textContent = avg + '% avg';

  const labels = days.map(d => d.slice(8,10) + '/' + d.slice(5,7));

  if (habitChart){ habitChart.destroy(); }
  const ctx = canvas.getContext('2d');
  habitChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: data.map(v => v >= 70 ? '#ffb454' : v >= 40 ? '#ffb45499' : '#ffb45444'),
        borderRadius: 3,
        maxBarThickness: 26,
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display:false }, tooltip: {
        callbacks: { label: (ctx) => ctx.parsed.y + '% complete' }
      }},
      scales: {
        y: { min:0, max:100, grid: { color: '#2a3140' }, ticks: { color: '#5c6577', font:{ family:'JetBrains Mono', size:10 }, callback: v => v + '%' } },
        x: { grid: { display:false }, ticks: { color: '#5c6577', font:{ family:'JetBrains Mono', size:10 } } }
      }
    }
  });
}

/* ============================================================
   GOALS
   ============================================================ */
document.querySelectorAll('.goal-form').forEach(form => {
  form.addEventListener('submit', e => {
    e.preventDefault();
    const input = form.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    goals.push({ id: uid(), type: form.dataset.type, text, done:false, date: todayISO() });
    save(STORE_KEYS.goals, goals);
    input.value = '';
    renderGoals();
  });
});

function renderGoals(){
  document.querySelectorAll('.goal-list').forEach(ul => {
    const type = ul.dataset.type;
    const items = goals.filter(g => g.type === type).sort((a,b) => a.done - b.done);
    ul.innerHTML = items.map(g => `
      <li>
        <button class="task-check ${g.done ? 'done':''}" data-toggle-goal="${g.id}">${g.done ? '✓' : ''}</button>
        <span class="goal-text ${g.done ? 'done':''}" style="flex:1">${escapeHTML(g.text)}</span>
        <button class="btn-icon" data-del-goal="${g.id}">✕</button>
      </li>
    `).join('') || '<li class="empty-state" style="border:none">No aims set.</li>';
  });
}
document.querySelector('.goal-columns').addEventListener('click', e => {
  const toggleId = e.target.dataset.toggleGoal;
  const delId = e.target.dataset.delGoal;
  if (toggleId){
    const g = goals.find(x => x.id === toggleId);
    if (g) g.done = !g.done;
    save(STORE_KEYS.goals, goals);
    renderGoals();
  }
  if (delId){
    goals = goals.filter(g => g.id !== delId);
    save(STORE_KEYS.goals, goals);
    renderGoals();
  }
});

/* ============================================================
   INIT
   ============================================================ */
function init(){
  renderSubjectChips();
  renderWeekGrid();
  renderTodos();
  renderLogSummary();
  renderLogHistory();
  renderHabitTable();
  renderGoals();
}
init();
