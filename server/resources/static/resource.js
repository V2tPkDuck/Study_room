/* ---------------- 数据概览 ---------------- */

async function dashboard() {
  if (isAdmin()) return adminDashboard();
  return studentDashboard();
}

// FR-23/24/25：统计指标、柱状图/折线图、10 秒刷新。
async function adminDashboard() {
  const data = await api('/admin/stats');
  if (state.view !== 'dashboard') return;

  $('#content').innerHTML = heading(
    '数据概览',
    '统计每 10 秒从数据库刷新；今日预约按开始日期统计，包含取消记录。',
    `<div class="actions"><span class="tag green">10 秒刷新</span>${button('刷新', 'refresh')}</div>`
  ) + `
    <div class="stats">
      ${statistic('今日预约（含取消）', data.today_bookings, '按预约开始日期统计')}
      ${statistic('正在使用', data.occupied, '已签到且当前在时段内')}
      ${statistic('启用座位', data.seats, '已启用自习室与座位')}
      ${statistic('学生账号', data.users, '管理员创建的学生账号')}
    </div>
    <div class="charts">
      <section class="panel">
        <div class="panel-head"><h2>各自习室 · 今日预约</h2><span class="tag">柱状图</span></div>
        <div class="chart-wrap"><canvas id="bar-chart" aria-label="各自习室今日预约柱状图"></canvas></div>
        <div class="chart-caption">${data.rooms.map(r => `${escapeHtml(r.name)}：${r.bookings}`).join('　')}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>近 7 日 · 预约与违约</h2><span class="tag">折线图</span></div>
        <div class="chart-wrap"><canvas id="line-chart" aria-label="近七日预约和违约折线图"></canvas></div>
        <div class="chart-caption">${data.trend.map(r => `${r.date.slice(5)}：${r.bookings} / ${r.violations}`).join('　')}</div>
      </section>
    </div>
    <p class="notice" style="margin-top:14px">
      统计口径：今日预约 = 开始日期为今天的预约记录（含取消）；正在使用 = 已签到且未到期；
      启用座位 = 已启用资源数量，不等于瞬时空闲座位；违约按未撤销记录统计。
      <br>最后更新：${stampSeconds(data.updated_at)}
    </p>`;

  requestAnimationFrame(() => {
    drawChart('bar-chart', data.rooms.map(r => r.name), [data.rooms.map(r => Number(r.bookings))], 'bar');
    drawChart('line-chart', data.trend.map(r => r.date.slice(5)),
      [data.trend.map(r => Number(r.bookings)), data.trend.map(r => Number(r.violations))], 'line');
  });
}

// FR-07/08/09：学生个人预约、违约和评价入口。
async function studentDashboard() {
  const [rooms, result, policy, violations, me] = await Promise.all([
    api('/rooms'), api('/reservations?size=5'), api('/policy'), api('/violations'), api('/auth/me')
  ]);
  if (state.view !== 'dashboard') return;
  state.user = me;

  const upcoming = result.items.filter(r => ['BOOKED', 'CHECKED_IN'].includes(r.status)).length;
  const activeViolations = violations.filter(v => !v.revoked).length;
  const blacklisted = me.blacklist_until && new Date(me.blacklist_until) > campusNow();

  $('#content').innerHTML = heading(
    `你好，${me.display_name}`,
    '这里只展示与你有关的预约、违约和限制信息。',
    button('去预约座位', 'go-seats', '', 'primary')
  ) + `
    ${blacklisted ? `<p class="notice" style="margin-bottom:14px">你当前处于预约限制期，截止 ${stamp(me.blacklist_until)}。可在“投诉反馈”中说明情况。</p>` : ''}
    <div class="stats">
      ${statistic('我的预约', result.total, '含全部历史状态')}
      ${statistic('待使用', upcoming, '已预约或已签到')}
      ${statistic('有效违约', activeViolations, '未撤销的违约记录')}
      ${statistic('签到窗口', `提前 ${policy.check_in_before} 分钟`, `迟到宽限 ${policy.grace_minutes} 分钟`)}
    </div>
    <section class="panel">
      <div class="panel-head"><h2>最近的预约</h2>${button('查看全部', 'go-bookings')}</div>
      ${bookingTable(result.items, false)}
    </section>`;

  requestAnimationFrame(() => {
    const chart = document.getElementById('student-chart');
    if (chart) drawChart('student-chart', rooms.map(r => r.name), [rooms.map(() => 0)], 'bar');
  });
}

/* ---------------- 简单图表 ---------------- */

function drawChart(id, labels, series, type) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const box = canvas.parentElement.getBoundingClientRect();
  const width = Math.max(320, box.width || 320);
  const height = Math.max(200, box.height || 240);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d');

  const left = 38;
  const top = 16;
  const bottom = 42;
  const chartWidth = width - left - 12;
  const chartHeight = height - top - bottom;
  const maxValue = Math.max(4, ...series.flat().map(Number));
  const upper = Math.ceil(maxValue / 4) * 4;
  const step = chartWidth / Math.max(1, labels.length);
  const colors = ['#22d3ee', '#a78bfa'];

  function draw(activeIndex = -1) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // 横向网格和纵轴刻度
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#8fa3bf';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    for (let i = 0; i <= 4; i++) {
      const y = top + chartHeight - (i * chartHeight / 4);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - 12, y);
      ctx.stroke();
      ctx.fillText(String(Math.round(upper * i / 4)), 6, y + 4);
    }

    if (!labels.length) {
      ctx.fillText('暂无数据', left + 10, top + 20);
      return;
    }

    // 横轴标签
    ctx.textAlign = 'center';
    labels.forEach((label, i) => {
      ctx.fillStyle = '#8fa3bf';
      const short = label.length > 7 ? label.slice(0, 7) : label;
      ctx.fillText(short, left + step * (i + 0.5), height - 14);
    });

    // 鼠标悬停时的竖向参考线
    if (type === 'line' && activeIndex >= 0) {
      const x = left + step * (activeIndex + 0.5);
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + chartHeight);
      ctx.stroke();
      ctx.restore();
    }

    series.forEach((values, index) => {
      ctx.strokeStyle = colors[index % colors.length];
      ctx.fillStyle = colors[index % colors.length];
      ctx.lineWidth = 2;

      if (type === 'bar') {
        values.forEach((value, i) => {
          const barHeight = Number(value) / upper * chartHeight;
          const barWidth = Math.min(step * 0.5, 60);
          const x = left + step * (i + 0.5) - barWidth / 2;
          ctx.fillRect(x, top + chartHeight - barHeight, barWidth, barHeight);
          ctx.textAlign = 'center';
          ctx.fillText(String(value), left + step * (i + 0.5), top + chartHeight - barHeight - 5);
        });
        return;
      }

      // 折线
      ctx.beginPath();
      values.forEach((value, i) => {
        const x = left + step * (i + 0.5);
        const y = top + chartHeight - Number(value) / upper * chartHeight;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();

      values.forEach((value, i) => {
        const x = left + step * (i + 0.5);
        const y = top + chartHeight - Number(value) / upper * chartHeight;
        const active = i === activeIndex;
        ctx.beginPath();
        ctx.arc(x, y, active ? 5 : 3, 0, Math.PI * 2);
        ctx.fillStyle = colors[index % colors.length];
        ctx.fill();
        if (active) {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      });
    });
  }

  draw();
  if (type === 'line' && labels.length) {
    attachLineTooltip(canvas, { labels, series, left, top, step, width, height, chartHeight, upper, draw });
  }
}

/* 折线图悬停提示：显示最近节点的日期、预约数和违约数。 */
function attachLineTooltip(canvas, config) {
  const wrap = canvas.parentElement;
  let tooltip = wrap.querySelector('.chart-tooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.className = 'chart-tooltip';
    wrap.appendChild(tooltip);
  }

  canvas.onmousemove = event => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const index = Math.max(0, Math.min(config.labels.length - 1,
      Math.floor((x - config.left) / config.step)));
    const values = config.series.map(list => Number(list[index] || 0));
    tooltip.innerHTML = `<strong>${escapeHtml(config.labels[index])}</strong>
      <span>预约：${escapeHtml(values[0])}</span>
      ${values[1] !== undefined ? `<span>违约：${escapeHtml(values[1])}</span>` : ''}`;
    tooltip.classList.add('show');

    const pointX = config.left + config.step * (index + 0.5);
    const pointY = config.top + config.chartHeight - (values[0] / config.upper) * config.chartHeight;
    tooltip.style.left = Math.min(config.width - 130, Math.max(8, pointX + 10)) + 'px';
    tooltip.style.top = Math.min(config.height - 70, Math.max(6, pointY - 10)) + 'px';
    config.draw(index);
  };

  canvas.onmouseleave = () => {
    tooltip.classList.remove('show');
    config.draw();
  };
}

/* ---------------- 资源管理 ---------------- */

// FR-12/13：自习室与座位属性维护。
async function resourcePage() {
  const rooms = await api('/admin/rooms');
  if (state.view !== 'resources') return;
  state.roomData = rooms;

  $('#content').innerHTML = heading(
    '自习室与座位',
    '维护空间属性与开放状态；存在有效预约时不能修改或删除资源。',
    button('新建自习室', 'room-add', '', 'primary')
  ) + `<div class="stack">
    ${rooms.length ? rooms.map(room => `<section class="panel">
      <div class="panel-head">
        <div><h2>${escapeHtml(room.name)} ${room.enabled ? tag('开放', 'green') : tag('停用', 'red')}</h2>
          <p class="muted small" style="margin:4px 0 0">${escapeHtml(room.building)} · ${room.floor_no} 层 ·
            ${escapeHtml(room.open_time)}—${escapeHtml(room.close_time)} · ${room.seat_count} 个座位 ·
            ${room.is_quiet ? '安静区' : '普通区'}</p></div>
        <div class="actions">${button('管理座位', 'seat-admin', room.id)}
          ${button('编辑', 'room-edit', room.id)}${button('删除', 'room-delete', room.id, 'danger')}</div>
      </div>
      <div id="room-seats-${room.id}"></div>
    </section>`).join('') : empty('请新建自习室。')}
  </div>`;
}

async function adminSeats(roomId) {
  const rows = await api(`/admin/rooms/${roomId}/seats`);
  state.seats = rows;
  state.roomId = Number(roomId);
  document.querySelectorAll('[id^="room-seats-"]').forEach(el => { el.innerHTML = ''; });
  const target = $('#room-seats-' + roomId);
  if (!target) return;
  target.innerHTML = `
    <div class="toolbar" style="margin-top:12px">
      ${button('添加座位', 'seat-add', roomId)}<span class="muted small">有历史预约的座位请停用，不要删除。</span>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>座位号</th><th>属性</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${rows.map(seat => `<tr>
        <td>${escapeHtml(seat.code)}</td>
        <td>${seat.has_power ? '有电源' : '普通位'}</td>
        <td>${seat.enabled ? tag('启用', 'green') : tag('停用', 'red')}</td>
        <td><div class="actions">${button('编辑', 'seat-edit', seat.id)}${button('删除', 'seat-delete', seat.id, 'danger')}</div></td>
      </tr>`).join('')}</tbody></table></div>`;
}

function roomModal(room) {
  const value = room || {
    name: '', building: '图书馆', floor_no: 1, open_time: '07:00', close_time: '23:00',
    description: '', enabled: true, is_quiet: true
  };
  openModal(room ? '编辑自习室' : '新建自习室', `<div class="form-grid">
      ${field('名称', 'name', value.name, 'text', 'required maxlength="60"')}
      ${field('楼宇', 'building', value.building, 'text', 'required maxlength="80"')}
      ${number('楼层', 'floorNo', value.floor_no, -5, 150)}
      ${field('开放时间', 'openTime', value.open_time, 'time', 'required')}
      ${field('关闭时间', 'closeTime', value.close_time, 'time', 'required')}
      ${check('启用自习室', 'enabled', value.enabled)}
      ${check('安静区教室', 'isQuiet', value.is_quiet)}
      ${area('空间说明', 'description', value.description, 500, false)}
    </div>`,
    async form => {
      await api('/admin/rooms' + (room ? '/' + room.id : ''), room ? 'PUT' : 'POST', {
        name: form.get('name'), building: form.get('building'), floorNo: Number(form.get('floorNo')),
        openTime: form.get('openTime'), closeTime: form.get('closeTime'),
        description: form.get('description') || '', enabled: form.has('enabled'),
        isQuiet: form.has('isQuiet')
      });
      await resourcePage();
    });
}

function seatModal(seat, roomId) {
  const value = seat || { code: '', has_power: true, enabled: true };
  openModal(seat ? '编辑座位' : '添加座位', `
      ${field('座位编号', 'code', value.code, 'text', 'required maxlength="20"')}
      ${check('配备电源', 'hasPower', value.has_power)}
      ${check('启用座位', 'enabled', value.enabled)}`,
    async form => {
      await api('/admin/seats' + (seat ? '/' + seat.id : ''), seat ? 'PUT' : 'POST', {
        roomId: Number(roomId), code: form.get('code'),
        hasPower: form.has('hasPower'), enabled: form.has('enabled')
      });
      await resourcePage();
      await adminSeats(roomId);
    });
}

/* ---------------- 规则与审计 ---------------- */

// 规则说明页：展示教学参数，不显示需求编号。
async function rulesPage() {
  const policy = await api('/policy');
  if (state.view !== 'rules') return;
  const row = (item, value, note) => `<tr>
    <td>${item}</td><td>${escapeHtml(value)}</td><td>${escapeHtml(note)}</td></tr>`;

  $('#content').innerHTML = heading(
    '规则说明',
    '以下为当前演示系统使用的教学参数，可按课程要求调整。'
  ) + `<section class="panel">
    <div class="table-wrap"><table>
      <thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead>
      <tbody>
        ${row('可提前预约天数', policy.max_days + ' 天（含今天）', '限制预约日期范围')}
        ${row('单次预约时长', '至少 15 分钟，最多 ' + policy.max_hours + ' 小时', '过短或过长的预约会被拒绝')}
        ${row('开放时间', '07:00—23:00，不支持跨夜', '自习室属性')}
        ${row('签到窗口', '开始前 ' + policy.check_in_before + ' 分钟至开始后 ' + policy.grace_minutes + ' 分钟', '超出窗口不能签到')}
        ${row('取消规则', '仅“已预约”且开始前可由本人取消', '已开始或已签到的预约不能取消')}
        ${row('每人待使用预约上限', policy.max_active + ' 条', '防止大量占座')}
        ${row('未签到处理', '30 秒巡检转为“待核查”，管理员确认后才记违约', '不会直接处罚')}
        ${row('违约阈值', policy.blacklist_threshold + ' 次有效违约', '达到后限制新预约')}
        ${row('黑名单期限', policy.blacklist_days + ' 天', '到期自动解除，也可管理员手动解除')}
        ${row('统计刷新', '10 秒', '数据概览和座位页自动刷新')}
        ${row('后台巡检', '30 秒（演示用）', '便于课堂观察')}
      </tbody></table></div>
    <p class="notice" style="margin-top:12px">
      这些是演示参数，不是生产规则。修改参数后需要重启服务或重新构建程序才能生效。
    </p>
  </section>`;
}

async function auditPage() {
  const rows = await api('/admin/audits');
  if (state.view !== 'audits') return;
  $('#content').innerHTML = heading('操作日志', '关键业务操作和自动任务留痕。',
    button('刷新', 'refresh')) + `<section class="panel">
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>时间</th><th>操作者</th><th>动作</th><th>对象</th><th>说明</th></tr></thead>
      <tbody>${rows.map(row => `<tr>
        <td>${stamp(row.created_at)}</td><td>${escapeHtml(row.actor)}</td>
        <td>${escapeHtml(row.action)}</td><td>${escapeHtml(row.target_type)} #${row.target_id ?? ''}</td>
        <td>${escapeHtml(row.detail)}</td></tr>`).join('')}</tbody></table></div>` : empty('暂无操作日志。')}
  </section>`;
}

/* 资源与统计域动作：自习室/座位维护。 */
registerActions({
  'room-add': async () => {
    roomModal(null);
  },
  'room-edit': async ({ id }) => {
    roomModal(state.roomData.find(item => item.id === Number(id)));
  },
  'room-delete': async ({ id }) => {
    openModal('确认删除？', '<p>仅无历史关联的资源可删除；有历史预约的资源请停用。</p>',
      async () => {
        await api('/admin/rooms/' + id, 'DELETE');
        await resourcePage();
      });
  },
  'seat-delete': async ({ id }) => {
    openModal('确认删除？', '<p>仅无历史关联的资源可删除；有历史预约的资源请停用。</p>',
      async () => {
        await api('/admin/seats/' + id, 'DELETE');
        await resourcePage();
      });
  },
  'seat-admin': async ({ id }) => {
    await adminSeats(id);
  },
  'seat-add': async ({ id }) => {
    seatModal(null, id);
  },
  'seat-edit': async ({ id }) => {
    seatModal(state.seats.find(item => item.id === Number(id)), state.roomId);
  }
});

