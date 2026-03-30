// Detect if we're running locally or on Vercel deployment
const IS_LOCAL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
// Change the Render URL below when you deploy your backend!
const RENDER_API_URL = 'https://cloudtasker-backend-demo.onrender.com/api';
const API_URL = IS_LOCAL ? 'http://localhost:3000/api' : RENDER_API_URL;

// State
let state = {
    token: localStorage.getItem('saas_token'),
    user: JSON.parse(localStorage.getItem('saas_user') || 'null'),
    tasks: [],
    stats: null
};

// ==========================================
// Initialization & View Routing
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    if (state.token && state.user) {
        showView('dashboard');
        loadDashboardData();
    } else {
        showView('auth');
    }
});

function showView(viewName) {
    document.getElementById('auth-view').classList.add('hidden');
    document.getElementById('dashboard-view').classList.add('hidden');
    document.getElementById(`${viewName}-view`).classList.remove('hidden');
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    toast.innerHTML = type === 'success' 
        ? `<i class="ph-fill ph-check-circle"></i> ${message}`
        : `<i class="ph-fill ph-warning-circle"></i> ${message}`;
    
    toast.className = `toast show ${type}`;
    setTimeout(() => { toast.classList.remove('show'); }, 3000);
}

// ==========================================
// Auth Module
// ==========================================
function switchAuthTab(tab) {
    document.querySelectorAll('.auth-tabs .tab').forEach(t => t.classList.remove('active'));
    document.getElementById(`tab-${tab}`).classList.add('active');
    
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.add('hidden');
    
    document.getElementById(`${tab}-form`).classList.remove('hidden');
}

async function handleLogin(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    btn.innerHTML = '<i class="ph ph-spinner-gap ph-spin"></i> Authenticating...';

    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;

    try {
        const res = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error);

        // Store JWT
        state.token = data.token;
        state.user = data.user;
        localStorage.setItem('saas_token', state.token);
        localStorage.setItem('saas_user', JSON.stringify(state.user));

        showToast('Welcome back to CloudTasker!');
        showView('dashboard');
        loadDashboardData();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = 'Sign In';
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    btn.innerHTML = '<i class="ph ph-spinner-gap ph-spin"></i> Provisioning Workspace...';

    const tenantName = document.getElementById('reg-tenant').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;

    try {
        const res = await fetch(`${API_URL}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tenantName, email, password })
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error);

        showToast(data.message);
        switchAuthTab('login');
        document.getElementById('login-email').value = email;
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = 'Create Workspace';
    }
}

function logout() {
    localStorage.removeItem('saas_token');
    localStorage.removeItem('saas_user');
    state.token = null;
    state.user = null;
    showView('auth');
    showToast('Logged out successfully');
}

// ==========================================
// Dashboard Module
// ==========================================
function switchDashboardTab(tab) {
    document.querySelectorAll('.nav-links .nav-btn').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');

    document.querySelectorAll('.dash-tab').forEach(t => t.classList.add('hidden'));
    document.getElementById(`tab-${tab}`).classList.remove('hidden');

    if (tab === 'tasks') loadDashboardData();
    if (tab === 'admin') loadAdminData();
}

async function loadDashboardData() {
    // 1. Update UI Elements with User State
    document.getElementById('tenant-badge').textContent = state.user.tenantName;
    document.getElementById('user-email').textContent = state.user.email;
    
    const planBadge = document.getElementById('plan-badge');
    planBadge.textContent = state.user.plan;
    planBadge.className = `plan-badge plan-${state.user.plan}`;

    // Show/Hide Admin Nav
    const adminBtn = document.getElementById('admin-nav-btn');
    if (state.user.role === 'admin') adminBtn.classList.remove('hidden');
    else adminBtn.classList.add('hidden');

    // 2. Fetch Data (Tasks + Stats) concurrently
    try {
        const [tasksRes, statsRes] = await Promise.all([
            fetch(`${API_URL}/tasks`, { headers: { 'Authorization': `Bearer ${state.token}` } }),
            fetch(`${API_URL}/stats`, { headers: { 'Authorization': `Bearer ${state.token}` } })
        ]);

        if (tasksRes.status === 401 || tasksRes.status === 403) {
            logout();
            return;
        }

        state.tasks = await tasksRes.json();
        state.stats = await statsRes.json();

        // Update local user state if plan changed
        if (state.user.plan !== state.stats.plan) {
            state.user.plan = state.stats.plan;
            localStorage.setItem('saas_user', JSON.stringify(state.user));
            planBadge.textContent = state.user.plan;
            planBadge.className = `plan-badge plan-${state.user.plan}`;
        }

        renderTasks();
        renderStats();
        highlightCurrentPlan();
    } catch (err) {
        console.error('Data load error:', err);
        showToast('Failed to load dashboard data', 'error');
    }
}

// ==========================================
// Rendering
// ==========================================
function renderTasks() {
    const list = document.getElementById('task-list');
    list.innerHTML = '';

    if (state.tasks.length === 0) {
        list.innerHTML = `<div class="text-dim mt-6"><i class="ph ph-folder-open" style="font-size: 2rem; margin-bottom: 8px;"></i><br>No tasks yet. Create one!</div>`;
        return;
    }

    state.tasks.forEach(task => {
        const isCompleted = task.status === 'completed';
        const card = document.createElement('div');
        card.className = 'task-card';
        card.innerHTML = `
            <div>
                <div class="task-title" style="${isCompleted ? 'text-decoration: line-through; color: var(--text-dim);' : ''}">
                    ${task.title}
                </div>
                <div class="task-desc">${task.description || ''}</div>
            </div>
            <div class="task-footer">
                <span class="task-status ${isCompleted ? 'status-completed' : 'status-pending'}">
                    ${task.status}
                </span>
                <div class="task-actions">
                    <button onclick="toggleTaskStatus(${task.id}, '${isCompleted ? 'pending' : 'completed'}')" title="Mark ${isCompleted ? 'Pending' : 'Completed'}">
                        ${isCompleted ? '<i class="ph ph-arrow-u-up-left"></i>' : '<i class="ph ph-check"></i>'}
                    </button>
                    <button class="btn-delete" onclick="deleteTask(${task.id})" title="Delete Task">
                        <i class="ph ph-trash"></i>
                    </button>
                </div>
            </div>
        `;
        list.appendChild(card);
    });
}

function renderStats() {
    const { usage, limits } = state.stats;

    document.getElementById('stat-tasks-count').textContent = usage.tasks;
    document.getElementById('stat-tasks-limit').textContent = `/ ${limits.tasks > 1000 ? '∞' : limits.tasks}`;
    
    document.getElementById('stat-users-count').textContent = usage.users;
    document.getElementById('stat-users-limit').textContent = `/ ${limits.users > 1000 ? '∞' : limits.users}`;

    // Quota Progress Bar
    const percent = Math.min(100, Math.round((usage.tasks / limits.tasks) * 100));
    const fill = document.getElementById('quota-fill');
    
    fill.style.width = `${percent}%`;
    document.getElementById('quota-text').textContent = `${percent}%`;

    const warning = document.getElementById('quota-warning');
    if (percent >= 90 && limits.tasks < 1000) {
        fill.classList.add('danger');
        warning.classList.remove('hidden');
    } else {
        fill.classList.remove('danger');
        warning.classList.add('hidden');
    }
}

function highlightCurrentPlan() {
    document.querySelectorAll('.pricing-card').forEach(c => c.classList.remove('highlighted'));
    document.querySelectorAll('.pricing-card button').forEach(b => {
        b.disabled = false;
        b.textContent = `Upgrade to ${b.closest('.pricing-card').querySelector('h3').textContent}`;
    });

    const currentCard = document.getElementById(`card-${state.user.plan}`);
    if(currentCard) {
        currentCard.classList.add('highlighted');
        const btn = currentCard.querySelector('button');
        btn.disabled = true;
        btn.textContent = 'Current Plan';
    }
}

// ==========================================
// Task Operations
// ==========================================
function openNewTaskModal() {
    // Check limits client-side first
    const { usage, limits } = state.stats;
    if (usage.tasks >= limits.tasks) {
        showToast(`Task limit reached for ${state.user.plan} plan. Please upgrade.`, 'error');
        return;
    }

    document.getElementById('modal-new-task').classList.remove('hidden');
    document.getElementById('form-new-task').reset();
    setTimeout(() => document.getElementById('task-title').focus(), 100);
}

function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
}

async function handleCreateTask(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;

    const title = document.getElementById('task-title').value;
    const description = document.getElementById('task-desc').value;

    try {
        const res = await fetch(`${API_URL}/tasks`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({ title, description })
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error);

        showToast('Task created');
        closeModal('modal-new-task');
        loadDashboardData(); // Refresh list and stats
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

async function toggleTaskStatus(id, newStatus) {
    try {
        const res = await fetch(`${API_URL}/tasks/${id}`, {
            method: 'PUT',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({ status: newStatus })
        });
        
        if (!res.ok) throw new Error('Failed to update task');
        loadDashboardData();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function deleteTask(id) {
    if(!confirm('Delete this task?')) return;
    try {
        const res = await fetch(`${API_URL}/tasks/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${state.token}` }
        });
        
        if (!res.ok) throw new Error('Failed to delete task');
        showToast('Task deleted');
        loadDashboardData(); // Refresh list and stats
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ==========================================
// Billing / Subscription
// ==========================================
async function upgradePlan(newPlan) {
    if(!confirm(`Confirm upgrade to ${newPlan.toUpperCase()} plan? (Demo mode: No charge)`)) return;

    try {
        const res = await fetch(`${API_URL}/billing/upgrade`, {
            method: 'PUT',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({ newPlan })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        showToast(data.message);
        loadDashboardData(); // Refresh limits
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ==========================================
// Super Admin View
// ==========================================
async function loadAdminData() {
    try {
        const res = await fetch(`${API_URL}/admin/tenants`); // Warning: Unprotected in demo only!
        const tenants = await res.json();

        const tbody = document.getElementById('admin-table-body');
        tbody.innerHTML = '';

        tenants.forEach(t => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>#${t.id}</td>
                <td style="font-weight: 600;">${t.name}</td>
                <td><span class="plan-badge plan-${t.plan}">${t.plan}</span></td>
                <td>${t.task_count}</td>
                <td>${t.user_count}</td>
                <td class="text-dim">${new Date(t.created_at).toLocaleDateString()}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        showToast('Failed to load admin data', 'error');
    }
}
