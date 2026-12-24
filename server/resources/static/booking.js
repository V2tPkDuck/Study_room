/* ---------------- 座位与预约 ---------------- */

/* 座位状态展示名：接口的 state 仍返回“维护中”，学生端与后台统一显示“停用”。
   后端字段是否改名待 Q-08 决定，这里只做展示映射，不动接口契约。 */
const seatStateNames = { '维护中': '停用' };
const seatStateName = value => seatStateNames[value] || value;

function defaultRange() {
  if (state.start && state.end) return;
  const now = campusNow();
  now.setSeconds(0, 0);
  now.setMinutes(Math.ceil((now.getMinutes() + 2) / 5) * 5);
  if (now.getHours() < 7) now.setHours(7, 0, 0, 0);
  if (now.getHours() >= 22) {
    now.setDate(now.getDate() + 1);
    now.setHours(8, 0, 0, 0);
  }
  state.start = localDateTimeValue(now);
  state.end = localDateTimeValue(new Date(now.getTime() + 60 * 60 * 1000));
}

// FR-01/02/03/14：自习室、座位状态、预约入口、实时刷新。
async function seatPage() {
  // 从“我的预约”跳转时会带入该预约的时段；只有没有时段时才用默认的“现在起 1 小时”。
  if (!state.start || !state.end) defaultRange();
  const rooms = await api(prefix() + '/rooms');
  if (state.view !== 'seats') return;
  state.roomData = rooms;

  // 选择“安静区”时，只保留安静区教室；普通教室不出现在选项里。
  const visibleRooms = state.quiet ? rooms.filter(room => room.is_quiet) : rooms;
  if (!visibleRooms.some(room => room.id === Number(state.roomId))) {
    state.roomId = visibleRooms.length ? visibleRooms[0].id : null;
    state.selected = null;
  }

  $('#content').innerHTML = heading(
    isAdmin() ? '实时座位' : '预约座位',
    isAdmin()
      ? '按时间查看座位占用；管理员只查看，不代学生预约。'
      : '选择时间、自习室和座位后提交预约；冲突以服务端校验为准。',
    `<span class="tag green">10 秒刷新</span>`
  ) + `
    <div class="toolbar">
      <div class="field"><label for="start">开始时间（北京时间）</label>
        <input id="start" type="datetime-local" value="${escapeHtml(state.start)}"></div>
      <div class="field"><label for="end">结束时间</label>
        <input id="end" type="datetime-local" value="${escapeHtml(state.end)}"></div>
      <button class="button primary" data-action="filter-seats">查询座位</button>
      <label class="check"><input type="checkbox" id="power" ${state.power ? 'checked' : ''}>有电源</label>
      <label class="check"><input type="checkbox" id="quiet" ${state.quiet ? 'checked' : ''}>安静区</label>
    </div>
    <div class="room-tabs">
      ${visibleRooms.length ? visibleRooms.map(room => `<button class="room-card ${room.id === Number(state.roomId) ? 'active' : ''}"
        data-action="pick-room" data-id="${room.id}">
        <strong>${escapeHtml(room.name)} ${room.enabled ? '' : '（停用）'}</strong>
        <small>${escapeHtml(room.building)} · ${room.floor_no} 层 · ${room.seat_count} 个座位<br>
        ${room.is_quiet ? '安静区' : '普通区'} · ${escapeHtml(room.open_time)} — ${escapeHtml(room.close_time)}</small></button>`).join('')
        : empty(state.quiet ? '没有安静区教室，请取消“安静区”筛选。' : '暂无自习室，请联系管理员添加。')}
    </div>
    <div id="seat-content"></div>`;

  if (!visibleRooms.length) {
    $('#seat-content').innerHTML = empty(state.quiet ? '没有安静区教室，请取消“安静区”筛选。' : '暂无自习室，请联系管理员添加。');
    return;
  }
  await loadSeats();
}

async function loadSeats() {
  if (!state.roomId) {
    const target = $('#seat-content');
    if (target) target.innerHTML = empty('暂无自习室，请联系管理员添加。');
    return;
  }
  const rows = await api(`${prefix()}/rooms/${state.roomId}/seats?start=${encodeURIComponent(state.start)}&end=${encodeURIComponent(state.end)}`);
  if (state.view !== 'seats') return;
  state.seats = rows;

  const matches = rows.filter(seat => (!state.power || seat.has_power) && (!state.quiet || seat.is_quiet));
  if (!matches.some(seat => seat.id === Number(state.selected) && seat.bookable)) state.selected = null;
  const room = state.roomData.find(r => r.id === Number(state.roomId));
  const seat = rows.find(s => s.id === Number(state.selected));
  const content = $('#seat-content');
  if (!content || !room) return;

  content.innerHTML = `
    <div class="seat-layout">
      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>${escapeHtml(room.name)}</h2>
            <p class="muted small window-hint">当前时段：${stamp(state.start)} — ${stamp(state.end)}，座位状态按此时段计算；黄色“使用中”表示此刻正在使用</p>
          </div>
          <span class="muted small">${matches.length} 个符合条件 · 座位位置保持不变</span>
        </div>
        ${matches.length === 0 ? '<p class="notice">没有符合当前筛选条件的座位，请调整“有电源/安静区”。</p>' : ''}
        <div class="seat-grid">
          ${rows.map(s => {
            const visible = (!state.power || s.has_power) && (!state.quiet || s.is_quiet);
            if (!visible) {
              // 被筛掉的座位保留占位，后面的座位不会因为筛选而移动编号/位置。
              return '<button type="button" class="seat filtered" disabled aria-hidden="true"></button>';
            }
            const disabledSeat = s.state === '维护中';
            const inUseNow = !disabledSeat && Number(s.occupied) > 0;
            const cls = disabledSeat ? 'disabled'
              : inUseNow ? 'inuse'
              : s.state === '已预约' ? 'booked' : '';
            const stateLabel = disabledSeat ? seatStateName(s.state)
              : inUseNow ? '使用中' : seatStateName(s.state);
            return `<button type="button" class="seat ${cls} ${s.id === Number(state.selected) ? 'selected' : ''}"
              data-action="pick-seat" data-id="${s.id}" ${s.bookable ? '' : 'disabled'}>
              <span>${escapeHtml(s.code)}</span>
              <small>${escapeHtml(stateLabel)}${s.has_power ? ' · 电源' : ''}</small>
            </button>`;
          }).join('')}
        </div>
        <div class="legend">
          <span><i class="free"></i>空闲</span>
          <span><i class="booked"></i>已预约</span>
          <span><i class="inuse"></i>使用中</span>
          <span><i class="disabled"></i>停用</span>
        </div>
        <p class="legend-note">“停用”表示管理员在“自习室与座位”中关闭了该座位或自习室，不是临时维修；“使用中”按当前时刻标记，是否能预约仍按所选时段计算。</p>
      </section>
      <aside class="panel booking-aside">
        <h3>${isAdmin() ? '座位详情' : '本次预约'}</h3>
        <div class="detail"><span class="muted">自习室</span><span>${escapeHtml(room.name)}</span></div>
        <div class="detail"><span class="muted">教室属性</span><span>${room.is_quiet ? '安静区' : '普通区'}</span></div>
        <div class="detail"><span class="muted">座位</span><span>${seat ? escapeHtml(seat.code) + ' 号' : '请点击选择'}</span></div>
        <div class="detail"><span class="muted">开始</span><span>${stamp(state.start)}</span></div>
        <div class="detail"><span class="muted">结束</span><span>${stamp(state.end)}</span></div>
        ${isAdmin() ? '' : `<p class="notice" style="margin-top:12px">${escapeHtml(room.description)}</p>`}
        ${isAdmin()
          ? ''
          : `<button class="button primary" data-action="confirm-book" ${!seat || !seat.bookable ? 'disabled' : ''}>确认预约</button>`}
      </aside>
    </div>`;
}

function bookingTable(rows, adminView) {
  if (!rows.length) return empty('暂无预约记录。');
  return `<div class="table-wrap"><table>
    <thead><tr>
      <th>预约 / 空间</th>${adminView ? '<th>预约人</th>' : ''}
      <th>预约时段</th><th>状态</th><th>签到 / 签退</th><th>操作</th>
    </tr></thead>
    <tbody>${rows.map(row => {
      const actions = [];
      if (adminView) {
        if (row.status === 'PENDING') {
          actions.push(button('确认违约', 'pending-confirm', row.id, 'danger'));
          actions.push(button('撤销待核查', 'pending-dismiss', row.id));
        } else if (['BOOKED', 'CHECKED_IN'].includes(row.status)) {
          actions.push(button('登记违约', 'violation', row.id, 'danger'));
        }
      } else {
        if (row.status === 'BOOKED') {
          actions.push(button('签到', 'check-in', row.id));
          actions.push(button('取消', 'cancel', row.id));
        }
        if (row.status === 'CHECKED_IN') actions.push(button('签退', 'check-out', row.id));
        if (row.status === 'COMPLETED') actions.push(button('评价', 'review', row.id));
        if (['BOOKED', 'CHECKED_IN'].includes(row.status)) {
          actions.push(`<button type="button" class="button compact" data-action="view-seat"
            data-room="${escapeHtml(row.room_id)}" data-start="${escapeHtml(String(row.start_at).slice(0, 16))}"
            data-end="${escapeHtml(String(row.end_at).slice(0, 16))}">查看座位</button>`);
        }
        actions.push(button('反馈', 'complaint', row.id));
      }
      return `<tr>
        <td><strong>#${row.id} · ${escapeHtml(row.room_name)}</strong>
          <span class="secondary">${escapeHtml(row.seat_code)} 号座位</span></td>
        ${adminView ? `<td>${escapeHtml(row.display_name)}<span class="secondary">${escapeHtml(row.username)}</span></td>` : ''}
        <td>${stamp(row.start_at)}<span class="secondary">至 ${stamp(row.end_at)}</span></td>
        <td>${bookingTag(row.status)}</td>
        <td>${stamp(row.check_in_at)}<span class="secondary">至 ${stamp(row.check_out_at)}</span></td>
        <td><div class="actions">${actions.join('') || '—'}</div></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

// FR-04/05/06/07/15/16/17：取消、签到签退、个人记录、使用记录、违约。
async function bookingPage() {
  const query = new URLSearchParams({ page: state.page, size: 20 });
  if (state.status) query.set('status', state.status);
  if (state.date) query.set('date', state.date);
  const result = await api(prefix() + '/reservations?' + query);
  if (state.view !== 'bookings') return;

  $('#content').innerHTML = heading(
    isAdmin() ? '预约管理' : '我的预约',
    isAdmin()
      ? '查看全部预约；待核查记录由管理员确认违约或撤销，不能代替学生签到。'
      : '签到、签退和取消会根据预约状态与北京时间校验。',
    isAdmin() ? button('执行履约检查', 'sweep') : button('去预约座位', 'go-seats')
  ) + `
    <section class="panel">
      <div class="toolbar">
        ${select('预约状态', 'status', [['', '全部状态'], ...Object.entries(bookingNames)], state.status)}
        ${field('开始日期', 'date', state.date, 'date')}
        <button class="button" data-action="filter-bookings">查询</button>
      </div>
      ${bookingTable(result.items, isAdmin())}
      <div class="pagination">
        <span>共 ${result.total} 条 · 第 ${state.page} 页</span>
        <button class="button compact" data-action="prev" ${state.page <= 1 ? 'disabled' : ''}>上一页</button>
        <button class="button compact" data-action="next" ${state.page * 20 >= result.total ? 'disabled' : ''}>下一页</button>
      </div>
    </section>`;
}

/* 预约域动作：查座、选座、下单、筛选、签到/签退、取消、履约检查、待核查处理。 */
registerActions({
  'view-seat': async ({ trigger }) => {
    // 以该预约的时段和自习室为准，窗口对齐后座位才会显示“已预约”。
    state.roomId = Number(trigger.dataset.room);
    state.start = trigger.dataset.start;
    state.end = trigger.dataset.end;
    state.quiet = false;
    state.selected = null;
    await navigate('seats');
  },
  'filter-seats': async () => {
    state.start = $('#start').value;
    state.end = $('#end').value;
    state.power = $('#power').checked;
    state.quiet = $('#quiet').checked;
    state.selected = null;
    if (!state.start || !state.end) throw new Error('请选择完整的时间范围');
    await seatPage();
  },
  'pick-room': async ({ id }) => {
    state.start = $('#start').value;
    state.end = $('#end').value;
    state.power = $('#power').checked;
    state.quiet = $('#quiet').checked;
    state.roomId = Number(id);
    state.selected = null;
    await seatPage();
  },
  'pick-seat': async ({ id }) => {
    state.selected = Number(id);
    await loadSeats();
  },
  'confirm-book': async () => {
    if (!state.selected) throw new Error('请先选择座位');
    await api('/reservations', 'POST', { seatId: state.selected, startAt: state.start, endAt: state.end });
    state.selected = null;
    state.page = 1;
    state.status = '';
    state.date = '';
    await navigate('bookings');
    notify('预约成功，请按时签到');
  },
  'filter-bookings': async () => {
    state.status = $('#f-status').value;
    state.date = $('#f-date').value;
    state.page = 1;
    await bookingPage();
  },
  prev: async () => {
    state.page--;
    await bookingPage();
  },
  next: async () => {
    state.page++;
    await bookingPage();
  },
  'check-in': async ({ action, id }) => {
    await api('/reservations/' + id + '/' + action, 'POST');
    await navigate(state.view);
    notify('签到成功');
  },
  'check-out': async ({ action, id }) => {
    await api('/reservations/' + id + '/' + action, 'POST');
    await navigate(state.view);
    notify('签退成功');
  },
  cancel: async ({ id }) => {
    openModal('确认取消预约？', `<p>预约 #${escapeHtml(id)} 将变为“已取消”，座位释放。</p>`,
      async () => {
        await api('/reservations/' + id + '/cancel', 'POST');
        await navigate(state.view);
      });
  },
  sweep: async () => {
    const result = await api('/admin/sweep', 'POST');
    await bookingPage();
    notify('履约检查完成，处理 ' + result.processed + ' 条记录');
  },
  'pending-confirm': async ({ id }) => {
    openModal('确认未签到违约 #' + id, `${area('确认理由', 'reason', '管理员确认超时未签到')}`,
      async form => {
        await api('/admin/reservations/' + id + '/confirm-violation', 'POST', { reason: form.get('reason') });
        await bookingPage();
      });
  },
  'pending-dismiss': async ({ id }) => {
    openModal('撤销待核查 #' + id, `${area('撤销理由', 'reason')}`,
      async form => {
        await api('/admin/reservations/' + id + '/dismiss-pending', 'POST', { reason: form.get('reason') });
        await bookingPage();
      });
  }
});
