/* ---------------- 违约 ---------------- */

// FR-08/16/17：个人违约、待核查确认、手动违约与撤销。
async function violationPage() {
  const rows = await api(prefix() + '/violations');
  if (state.view !== 'violations') return;

  $('#content').innerHTML = heading(
    isAdmin() ? '违约处理' : '我的违约',
    isAdmin()
      ? '自动来源只表示“系统标记后经管理员确认”；手动登记同样写入审计日志。'
      : '展示本人违约记录；如有异议，可通过投诉说明预约号。',
    isAdmin() ? '' : button('提交投诉', 'complaint')
  ) + `<section class="panel">
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>预约</th>${isAdmin() ? '<th>学生</th>' : ''}<th>来源</th><th>原因 / 时间</th>
        <th>状态</th>${isAdmin() ? '<th>操作</th>' : ''}</tr></thead>
      <tbody>${rows.map(row => `<tr>
        <td>#${row.reservation_id}</td>
        ${isAdmin() ? `<td>${escapeHtml(row.display_name)}<span class="secondary">${escapeHtml(row.username)}</span></td>` : ''}
        <td>${row.source === 'AUTO' ? '系统待核查确认' : '管理员登记'}</td>
        <td>${escapeHtml(row.reason)}<span class="secondary">${stamp(row.created_at)}</span>
          ${row.revoke_reason ? `<span class="secondary">撤销：${escapeHtml(row.revoke_reason)}</span>` : ''}</td>
        <td>${row.revoked ? tag('已撤销') : tag('有效', 'red')}</td>
        ${isAdmin() ? `<td>${row.revoked ? '—' : button('撤销', 'revoke', row.id)}</td>` : ''}
      </tr>`).join('')}</tbody></table></div>` : empty('暂无违约记录。')}
    <p class="notice" style="margin-top:12px">
      黑名单规则：未撤销违约累计达到阈值（当前 ${escapeHtml('2')} 次）自动限制；撤销违约不会自动解除已有黑名单，需在“用户与黑名单”中单独处理。
    </p>
  </section>`;
}

/* ---------------- 用户与黑名单 ---------------- */

async function userPage(query = '') {
  const users = await api('/admin/users?query=' + encodeURIComponent(query));
  if (state.view !== 'users') return;
  state.users = users;

  $('#content').innerHTML = heading(
    '用户与黑名单',
    '维护学生账号、启停状态和预约限制；黑名单记录保留原因和解除痕迹。',
    button('新增学生', 'user-add', '', 'primary')
  ) + `<section class="panel">
    <div class="toolbar">
      ${field('搜索账号 / 姓名', 'query', query, 'search')}
      <button class="button" data-action="search-users">搜索</button>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>账号</th><th>姓名</th><th>角色 / 状态</th><th>黑名单截止</th><th>操作</th></tr></thead>
      <tbody>${users.map(user => `<tr>
        <td>${escapeHtml(user.username)}</td>
        <td>${escapeHtml(user.display_name)}</td>
        <td>${user.role === 'ADMIN' ? '管理员' : '学生'} ${user.enabled ? tag('正常', 'green') : tag('停用', 'red')}</td>
        <td>${stamp(user.blacklist_until)}</td>
        <td><div class="actions">
          ${button('编辑', 'user-edit', user.id)}
          ${button('加入黑名单', 'blacklist', user.id, 'danger')}
          ${button('解除限制', 'release-blacklist', user.id)}
          ${button('记录', 'blacklist-history', user.id)}
        </div></td>
      </tr>`).join('')}</tbody></table></div>
  </section>`;
}

function userAddModal() {
  openModal('新增学生账号', `
      ${field('账号', 'username', '', 'text', 'required pattern="[a-zA-Z0-9_]{4,32}" maxlength="32"')}
      ${field('姓名 / 昵称', 'displayName', '', 'text', 'required maxlength="40"')}
      ${field('初始密码', 'password', '', 'password', 'required minlength="8" maxlength="72"')}
      <p class="notice">新账号固定为学生角色；账号和密码由管理员创建。</p>`,
    async form => {
      await api('/admin/users', 'POST', {
        username: form.get('username'), displayName: form.get('displayName'), password: form.get('password')
      });
      await userPage();
    });
}

function userEditModal(user) {
  openModal('编辑用户 · ' + user.username, `
      ${field('姓名 / 昵称', 'displayName', user.display_name, 'text', 'required maxlength="40"')}
      ${check('账号启用', 'enabled', user.enabled)}
      <p class="notice">停用账号会立即限制登录和业务接口；已有预约仍需在预约管理中处理。</p>`,
    async form => {
      await api('/admin/users/' + user.id, 'PUT', {
        displayName: form.get('displayName'), enabled: form.has('enabled')
      });
      await userPage();
    });
}

function blacklistModal(user) {
  openModal('加入黑名单 · ' + user.username, `
      ${number('限制天数', 'days', 7, 1, 365)}
      ${area('限制原因', 'reason')}
      <p class="notice">写入 blacklist_records 表；到期自动失效，也可在用户列表手动解除。</p>`,
    async form => {
      await api('/admin/users/' + user.id + '/blacklist', 'POST', {
        days: Number(form.get('days')), reason: form.get('reason')
      });
      await userPage();
    });
}

function releaseBlacklistModal(user) {
  openModal('解除预约限制 · ' + user.username, `${area('解除原因', 'reason')}`,
    async form => {
      await api('/admin/users/' + user.id + '/blacklist/release', 'POST', { reason: form.get('reason') });
      await userPage();
    });
}

async function blacklistHistoryModal(user) {
  const rows = await api('/admin/users/' + user.id + '/blacklist');
  const body = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>原因</th><th>起止</th><th>状态</th><th>解除</th></tr></thead>
      <tbody>${rows.map(row => `<tr>
        <td>${escapeHtml(row.reason)}</td>
        <td>${stamp(row.start_at)}<span class="secondary">至 ${stamp(row.end_at)}</span></td>
        <td>${row.active ? tag('有效', 'red') : tag('已解除')}</td>
        <td>${row.release_reason ? escapeHtml(row.release_reason) : '—'}</td>
      </tr>`).join('')}</tbody></table></div>` : empty('暂无黑名单记录。');
  openModal('黑名单记录 · ' + user.username, body, null);
}

/* 信用与治理域动作：违约登记/撤销、用户维护、黑名单。 */
registerActions({
  violation: async ({ id }) => {
    openModal('手动登记违约 #' + id, `${area('违约原因', 'reason')}
      <p class="notice">若预约仍在“已预约/已签到/待核查”，会同时转为“已违约”；每个预约最多一条违约记录。</p>`,
      async form => {
        await api('/admin/violations', 'POST', { reservationId: Number(id), reason: form.get('reason') });
        await navigate(state.view);
      });
  },
  revoke: async ({ id }) => {
    openModal('撤销违约', `${area('撤销原因', 'reason')}`,
      async form => {
        await api('/admin/violations/' + id + '/revoke', 'POST', { reason: form.get('reason') });
        await violationPage();
      });
  },
  'search-users': async () => {
    await userPage($('#f-query').value);
  },
  'user-add': async () => {
    userAddModal();
  },
  'user-edit': async ({ id }) => {
    userEditModal(state.users.find(item => item.id === Number(id)));
  },
  blacklist: async ({ id }) => {
    blacklistModal(state.users.find(item => item.id === Number(id)));
  },
  'release-blacklist': async ({ id }) => {
    releaseBlacklistModal(state.users.find(item => item.id === Number(id)));
  },
  'blacklist-history': async ({ id }) => {
    await blacklistHistoryModal(state.users.find(item => item.id === Number(id)));
  }
});

