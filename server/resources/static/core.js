'use strict';

/* 智慧自习室预约与管理系统：课程 Demo 前端。
   设计原则：无构建步骤、无外部 CDN。需求编号只保留在代码注释里，不在界面展示。 */

/* 需求编号只用于代码维护，不在界面显示：
   FR-01/02 自习室/座位查询；FR-03 预约；FR-04 取消；FR-05/06 签到签退；
   FR-07/08 个人预约/违约；FR-09 评价；FR-10/11 投诉反馈；FR-12/13 资源维护；
   FR-14 实时座位；FR-15 使用记录；FR-16/17 违约；FR-18/19 用户/黑名单；
   FR-20 评价管理；FR-21/22 投诉处理；FR-23/24/25 统计与刷新。
   业务规则 BR-01~12 在 Java 服务层校验，前端只负责展示结果。 */

const $ = (selector, parent = document) => parent.querySelector(selector);

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));

const state = {
  user: null,
  csrf: null,
  view: 'dashboard',
  roomId: null,
  roomData: [],
  seats: [],
  selected: null,
  page: 1,
  status: '',
  date: '',
  start: '',
  end: '',
  power: false,
  quiet: false,
  users: [],
  complaints: [],
  reviews: []
};

const bookingNames = {
  BOOKED: '已预约',
  PENDING: '待核查',
  CHECKED_IN: '已签到',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  VIOLATED: '已违约'
};

const bookingBadge = {
  BOOKED: 'blue',
  PENDING: 'amber',
  CHECKED_IN: 'green',
  COMPLETED: 'green',
  CANCELLED: '',
  VIOLATED: 'red'
};

const complaintNames = {
  PENDING: '待处理',
  PROCESSING: '处理中',
  RESOLVED: '已解决',
  WITHDRAWN: '已撤回'
};

const complaintBadge = {
  PENDING: 'amber',
  PROCESSING: 'blue',
  RESOLVED: 'green',
  WITHDRAWN: ''
};


let modalSubmit = null;
let toastTimer = null;
let refreshTimer = null;

const isAdmin = () => state.user && state.user.role === 'ADMIN';
const prefix = () => isAdmin() ? '/admin' : '';

const stamp = value => value
  ? escapeHtml(String(value).replace('T', ' ').slice(0, 16))
  : '—';

const stampSeconds = value => value
  ? escapeHtml(String(value).replace('T', ' ').slice(0, 19))
  : '—';

const tag = (text, cls = '') => `<span class="tag ${cls}">${escapeHtml(text)}</span>`;

function bookingTag(status) {
  return tag(bookingNames[status] || status, bookingBadge[status] || '');
}

function complaintTag(status) {
  return tag(complaintNames[status] || status, complaintBadge[status] || '');
}

const button = (label, action, id = '', cls = '') =>
  `<button type="button" class="button compact ${cls}" data-action="${action}" data-id="${escapeHtml(id)}">${label}</button>`;

const empty = text => `<div class="empty">${escapeHtml(text)}</div>`;

const field = (label, name, value = '', type = 'text', extra = '') =>
  `<div class="field"><label for="f-${name}">${label}</label>
   <input id="f-${name}" name="${name}" type="${type}" value="${escapeHtml(value)}" ${extra}></div>`;

const area = (label, name, value = '', max = 2000, required = true) =>
  `<div class="field wide"><label for="f-${name}">${label}</label>
   <textarea id="f-${name}" name="${name}" maxlength="${max}" ${required ? 'required' : ''}>${escapeHtml(value)}</textarea></div>`;

const check = (label, name, value) =>
  `<label class="check"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}>${label}</label>`;

const select = (label, name, items, value = '') =>
  `<div class="field"><label for="f-${name}">${label}</label><select name="${name}" id="f-${name}">
    ${items.map(([id, text]) => `<option value="${escapeHtml(id)}" ${String(id) === String(value) ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}
   </select></div>`;

const number = (label, name, value, min, max) =>
  field(label, name, value, 'number', `required min="${min}" max="${max}"`);

function campusNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
}

function localDateTimeValue(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function notify(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3000);
}

async function api(path, method = 'GET', body) {
  if (!state.csrf) {
    const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
    if (!csrfResponse.ok) throw new Error('无法连接服务，请确认后端已启动');
    state.csrf = await csrfResponse.json();
  }
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers[state.csrf.headerName] = state.csrf.token;

  const response = await fetch('/api' + path, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({ message: '服务器返回异常' }));
  if (!response.ok) {
    if (response.status === 401 && state.user) {
      state.user = null;
      showLogin();
    }
    throw new Error(data.message || '请求失败');
  }
  return data;
}

/* ---------------- 登录与框架 ---------------- */

function showLogin() {
  document.body.classList.remove('sidebar-expanded');
  clearInterval(refreshTimer);
  refreshTimer = null;
  state.user = null;
  state.csrf = null;
  $('#app').innerHTML = `
    <main class="auth">
      <section class="auth-card">
        <h1>智慧自习室预约与管理系统</h1>
        <p class="muted">软件工程课程 Demo</p>
        <form id="auth-form">
          ${field('账号', 'username', '', 'text', 'required autocomplete="username" autofocus')}
          ${field('密码', 'password', '', 'password', 'required autocomplete="current-password"')}
          <label class="check auth-show-password"><input type="checkbox" id="show-password"> 显示密码</label>
          <p class="error" id="auth-error" role="alert"></p>
          <button class="button primary" type="submit">登录</button>
        </form>
        <div class="auth-note">
          演示账号：<br>
          管理员 admin / Admin123!<br>
          学生 student / Student123!、student2 / Student123!<br>
          账号由管理员创建，不开放学生自助注册。
        </div>
      </section>
    </main>`;

  $('#show-password').onchange = event => {
    $('#f-password').type = event.target.checked ? 'text' : 'password';
  };
  $('#f-username').focus();

  $('#auth-form').onsubmit = async event => {
    event.preventDefault();
    const submit = $('button[type=submit]', event.target);
    submit.disabled = true;
    $('#auth-error').textContent = '';
    try {
      const form = Object.fromEntries(new FormData(event.target));
      state.user = await api('/auth/login', 'POST', form);
      state.csrf = null;
      state.view = 'dashboard';
      state.roomId = null;
      state.selected = null;
      state.page = 1;
      state.status = '';
      state.date = '';
      state.start = '';
      state.end = '';
      shell();
      await navigate('dashboard');
    } catch (error) {
      $('#auth-error').textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
}

function menus() {
  const common = [
    ['dashboard', '◷', '数据概览'],
    ['seats', '▦', isAdmin() ? '实时座位' : '预约座位'],
    ['bookings', '▤', isAdmin() ? '预约管理' : '我的预约'],
    ['violations', '⚑', isAdmin() ? '违约处理' : '我的违约'],
    ['complaints', '☷', '投诉反馈'],
    ['reviews', '☆', isAdmin() ? '评价管理' : '空间评价'],
    ['rules', '⚙', '规则说明']
  ];
  const adminOnly = [
    ['resources', '▧', '自习室与座位'],
    ['users', '♙', '用户与黑名单'],
    ['audits', '≡', '操作日志']
  ];
  return isAdmin()
    ? [common[0], common[1], common[2], common[3], ...adminOnly, common[4], common[5], common[6]]
    : common;
}

function updateSidebarToggle() {
  const toggle = document.querySelector('.sidebar-toggle');
  if (!toggle) return;
  const expanded = document.body.classList.contains('sidebar-expanded');
  toggle.textContent = expanded ? '‹' : '›';
  toggle.title = expanded ? '收起导航' : '展开导航';
  toggle.setAttribute('aria-label', toggle.title);
}

function shell() {
  $('#app').innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">自</span>
          <div class="brand-full">
            <strong>智慧自习室</strong>
            <small>预约与管理系统 · 课程 Demo</small>
          </div>
        </div>
        <nav class="nav" aria-label="主导航">
          ${menus().map(([view, icon, label]) => `<button type="button" data-view="${view}" title="${label}" aria-label="${label}">
            <span class="nav-icon" aria-hidden="true">${icon}</span><span class="nav-label">${label}</span>
          </button>`).join('')}
        </nav>
        <div class="sidebar-foot">
          <p>角色：${isAdmin() ? '管理员' : '学生'}</p>
          <p>版本：课程演示</p>
        </div>
        <button type="button" class="sidebar-toggle" data-action="toggle-sidebar"
          title="展开导航" aria-label="展开导航">›</button>
      </aside>
      <div class="main">
        <header class="topbar">
          <span class="topbar-status"><i aria-hidden="true"></i>${new Intl.DateTimeFormat('zh-CN', {
            timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
          }).format(new Date())}</span>
          <div class="user">
            <span class="avatar">${escapeHtml((state.user.display_name || '?').slice(0, 1))}</span>
            <strong>${escapeHtml(state.user.display_name)}</strong>
            ${tag(isAdmin() ? '管理员' : '学生')}
            <button class="button compact" data-action="logout">退出</button>
          </div>
        </header>
        <main class="content" id="content"></main>
      </div>
    </div>`;
  updateSidebarToggle();
}

function heading(title, description, extra = '') {
  return `<div class="page-heading">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(description)}</p>
    </div>
    ${extra}
  </div>`;
}

function statistic(label, value, note) {
  return `<div class="stat"><span class="stat-label">${escapeHtml(label)}</span>
    <strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></div>`;
}

async function navigate(view) {
  state.view = view;
  clearInterval(refreshTimer);
  refreshTimer = null;
  document.querySelectorAll('[data-view]').forEach(el => el.classList.toggle('active', el.dataset.view === view));
  $('#content').innerHTML = '<div class="loading">正在读取数据……</div>';
  try {
    await render(view);
    if (view === 'dashboard' || view === 'seats') {
      refreshTimer = setInterval(() => refreshLive().catch(error => notify(error.message)), 10000);
    }
  } catch (error) {
    if ($('#content')) {
      $('#content').innerHTML = heading('读取失败', error.message, button('重试', 'refresh'));
    }
  }
}

async function render(view) {
  switch (view) {
    case 'dashboard': return dashboard();
    case 'seats': return seatPage();
    case 'bookings': return bookingPage();
    case 'violations': return violationPage();
    case 'complaints': return complaintPage();
    case 'reviews': return reviewPage();
    case 'resources': return resourcePage();
    case 'users': return userPage();
    case 'rules': return rulesPage();
    case 'audits': return auditPage();
  }
}

async function refreshLive() {
  if (state.view === 'dashboard') await dashboard();
  else if (state.view === 'seats' && !$('#modal').open) await loadSeats();
}

/* ---------------- 弹窗与事件 ---------------- */

function openModal(title, body, onSubmit = async () => {}, submitLabel = '保存') {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = body;
  $('#modal-error').textContent = '';
  const submit = $('#modal-form button[type=submit]');
  submit.textContent = submitLabel;
  submit.style.display = onSubmit ? '' : 'none';
  modalSubmit = onSubmit;
  $('#modal').showModal();
}

async function runBusy(buttonEl, task) {
  if (buttonEl) buttonEl.disabled = true;
  try {
    await task();
  } catch (error) {
    notify(error.message);
  } finally {
    if (buttonEl) buttonEl.disabled = false;
  }
}

$('#modal-form').onsubmit = async event => {
  event.preventDefault();
  const submit = event.submitter;
  submit.disabled = true;
  $('#modal-error').textContent = '';
  try {
    if (!modalSubmit) {
      $('#modal').close();
      return;
    }
    await modalSubmit(new FormData(event.target));
    $('#modal').close();
    notify('操作成功');
  } catch (error) {
    $('#modal-error').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
};

/* 动作注册表：四个业务模块通过 registerActions 注册自己的 data-action。
   这样 core.js 不需要知道每个业务动作的实现，新增/修改页面逻辑只改对应模块。 */
const actionHandlers = Object.create(null);

function registerActions(map) {
  Object.assign(actionHandlers, map);
}

registerActions({
  logout: async () => {
    await api('/auth/logout', 'POST');
    showLogin();
  },
  'toggle-sidebar': async () => {
    document.body.classList.toggle('sidebar-expanded');
    updateSidebarToggle();
  },
  refresh: async () => {
    await navigate(state.view);
  },
  'go-seats': async () => {
    await navigate('seats');
  },
  'go-bookings': async () => {
    state.page = 1;
    await navigate('bookings');
  }
});

document.addEventListener('click', async event => {
  const close = event.target.closest('[data-close]');
  if (close) {
    $('#modal').close();
    return;
  }

  const nav = event.target.closest('[data-view]');
  if (nav) {
    if (nav.dataset.view === 'bookings') {
      state.page = 1;
      state.status = '';
      state.date = '';
    }
    await navigate(nav.dataset.view);
    return;
  }

  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;
  const id = trigger.dataset.id;
  const handler = actionHandlers[action];
  if (!handler) {
    console.warn('[ui] 未注册的动作:', action);
    return;
  }

  await runBusy(trigger, () => handler({ action, id, trigger }));
});

window.addEventListener('resize', () => {
  if (state.view === 'dashboard' && isAdmin()) {
    clearTimeout(window.chartResize);
    window.chartResize = setTimeout(() => dashboard().catch(() => {}), 200);
  }
});

// 所有模块都是 defer 脚本；等它们全部执行完再启动，避免 core 先调用尚未定义的页面函数。
window.addEventListener('DOMContentLoaded', async () => {
  try {
    state.user = await api('/auth/me');
    shell();
    await navigate('dashboard');
  } catch {
    showLogin();
  }
});
