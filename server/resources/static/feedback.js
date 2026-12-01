/* ---------------- 投诉与评价 ---------------- */

// FR-10/11/21/22：投诉提交、查询、回复和状态维护。
async function complaintPage() {
  const rows = await api(prefix() + '/complaints');
  if (state.view !== 'complaints') return;
  state.complaints = rows;

  $('#content').innerHTML = heading(
    '投诉反馈',
    isAdmin() ? '处理学生投诉；状态不一致时服务端会拒绝覆盖。' : '提交后可在“待处理”阶段撤回；管理员回复会显示在这里。',
    isAdmin() ? '' : button('提交投诉 / 反馈', 'complaint', '', 'primary')
  ) + `<section class="panel">
    ${rows.length ? rows.map(row => `<article class="feedback-card">
      <div class="panel-head">
        <div><h3>#${row.id} · ${escapeHtml(row.topic)}</h3>
          <div class="feedback-meta">${isAdmin() ? escapeHtml(row.display_name) + ' · ' : ''}
            ${stamp(row.created_at)}${row.reservation_id ? ' · 关联预约 #' + row.reservation_id : ''}</div></div>
        <div class="actions">${complaintTag(row.status)}
          ${isAdmin() && ['PENDING', 'PROCESSING'].includes(row.status) ? button('处理 / 回复', 'reply', row.id) : ''}
          ${!isAdmin() && row.status === 'PENDING' ? button('撤回', 'withdraw', row.id) : ''}
        </div>
      </div>
      <p>${escapeHtml(row.content)}</p>
      ${row.reply ? `<div class="reply"><strong>管理员回复</strong> · ${stamp(row.updated_at)}<br>${escapeHtml(row.reply)}</div>` : ''}
    </article>`).join('') : empty('暂无投诉或反馈。')}
    <p class="muted small" style="margin-top:12px">最多展示最近 500 条。</p>
  </section>`;
}

function complaintModal(reservationId = '') {
  openModal('提交投诉 / 反馈', `
    ${field('关联预约号（选填，仅限本人预约）', 'reservationId', reservationId, 'number', 'min="1"')}
    ${field('主题', 'topic', '', 'text', 'required maxlength="80"')}
    ${area('问题描述', 'content')}`,
    async form => {
      await api('/complaints', 'POST', {
        reservationId: form.get('reservationId') ? Number(form.get('reservationId')) : null,
        topic: form.get('topic'),
        content: form.get('content')
      });
      await navigate('complaints');
    });
}

function replyModal(row) {
  openModal('回复投诉 #' + row.id, `
    <p class="notice">${escapeHtml(row.topic)}<br>${escapeHtml(row.content)}</p>
    <input type="hidden" name="expectedStatus" value="${escapeHtml(row.status)}">
    ${select('处理状态', 'status', [
      ['PENDING', '待处理'], ['PROCESSING', '处理中'], ['RESOLVED', '已解决']
    ], row.status)}
    ${area('回复内容', 'reply', row.reply || '')}`,
    async form => {
      await api('/admin/complaints/' + row.id, 'PUT', {
        status: form.get('status'),
        reply: form.get('reply'),
        expectedStatus: form.get('expectedStatus')
      });
      await complaintPage();
    });
}

// FR-09/20：提交评价和管理员隐藏/公开。
async function reviewPage() {
  const rows = await api(prefix() + '/reviews');
  if (state.view !== 'reviews') return;
  state.reviews = rows;

  $('#content').innerHTML = heading(
    isAdmin() ? '评价管理' : '空间评价',
    isAdmin() ? '隐藏或公开评价；隐藏不会删除记录。' : '完成使用后，在“我的预约”中提交一次评价。'
  ) + `<section class="panel">
    ${rows.length ? rows.map(row => `<article class="feedback-card">
      <div class="panel-head">
        <div><h3>${escapeHtml(row.room_name)} · ${escapeHtml(row.seat_code)} 号</h3>
          <div class="feedback-meta">${escapeHtml(row.display_name)} · ${stamp(row.created_at)}
            ${isAdmin() && !row.visible ? ' · 已隐藏' : ''}</div></div>
        <div class="actions"><span class="stars">${'★'.repeat(row.rating)}${'☆'.repeat(5 - row.rating)}</span>
          ${isAdmin() ? button(row.visible ? '隐藏' : '公开', 'visibility', row.id) : ''}</div>
      </div>
      <p>${escapeHtml(row.content)}</p>
    </article>`).join('') : empty('还没有评价。')}
    <p class="muted small" style="margin-top:12px">最多展示最近 500 条。</p>
  </section>`;
}

/* 反馈与运营域动作：投诉提交/撤回/回复、评价提交与展示状态。 */
registerActions({
  complaint: async ({ id }) => {
    complaintModal(id || '');
  },
  withdraw: async ({ id }) => {
    openModal('撤回投诉 #' + id, '<p>撤回后记录保留，但不再进入管理员待处理列表。</p>',
      async () => {
        await api('/complaints/' + id + '/withdraw', 'POST');
        await complaintPage();
      });
  },
  reply: async ({ id }) => {
    replyModal(state.complaints.find(item => item.id === Number(id)));
  },
  review: async ({ id }) => {
    openModal('评价本次自习 #' + id, `
        ${select('评分', 'rating', [[5, '5 分'], [4, '4 分'], [3, '3 分'], [2, '2 分'], [1, '1 分']], 5)}
        ${area('使用体验', 'content', '', 1000)}`,
      async form => {
        await api('/reviews', 'POST', {
          reservationId: Number(id), rating: Number(form.get('rating')), content: form.get('content')
        });
        await navigate('reviews');
      });
  },
  visibility: async ({ id }) => {
    const review = state.reviews.find(item => item.id === Number(id));
    await api('/admin/reviews/' + id, 'PUT', { visible: !review.visible });
    await reviewPage();
    notify('评价展示状态已更新');
  }
});

