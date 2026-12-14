/*!
 * app.js — 공무팀·협력사 공유 보드 화면 동작
 * 의존성 없음. core.js 의 순수 함수를 사용합니다.
 */
(function () {
  'use strict';

  var C = window.WSCore;

  function $(sel) { return document.querySelector(sel); }
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'dataset') {
          Object.keys(value).forEach(function (k) { node.dataset[k] = value[k]; });
        } else if (key.indexOf('on') === 0 && typeof value === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), value);
        } else {
          node.setAttribute(key, value === true ? '' : String(value));
        }
      });
    }
    (children || []).forEach(function (child) {
      if (child === null || child === undefined || child === false) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  function store(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) { /* 저장소를 막아둔 브라우저는 무시 */ }
  }
  function read(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  var state = {
    notices: [],
    schedules: [],
    companies: [],
    filters: { range: 'all', company: '', status: '', q: '' },
    view: read('ws.view') === 'calendar' ? 'calendar' : 'list',
    calMonth: '',
    selectedDay: '',
    adminPin: read('ws.adminPin'),
    teamPin: read('ws.teamPin'),
    adminPinDefault: false,
    teamPinRequired: false,
    db: 'unknown',
    editingScheduleId: null,
    editingNoticeId: null,
    busy: false,
    bannerHidden: false
  };

  // ---------------------------------------------------------------------
  //  테마
  // ---------------------------------------------------------------------
  function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
      if (theme === 'dark') document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0d1218');
      else document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0b6bcb');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    var icon = $('#theme-icon');
    var isDark = theme === 'dark' ||
      (!theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (icon) icon.textContent = isDark ? '☀️' : '🌙';
  }

  function toggleTheme() {
    var current = document.documentElement.getAttribute('data-theme');
    var isDark = current === 'dark' ||
      (!current && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var next = isDark ? 'light' : 'dark';
    store('ws.theme', next);
    applyTheme(next);
  }

  // ---------------------------------------------------------------------
  //  토스트 / 오류 표시
  // ---------------------------------------------------------------------
  var toastTimer = null;
  function toast(message, isError) {
    var box = $('#toast');
    if (!box) return;
    box.textContent = message;
    box.className = 'toast' + (isError ? ' error' : '');
    box.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.hidden = true; }, isError ? 4200 : 2600);
  }

  function showFormError(node, message) {
    if (!node) return;
    if (!message) { node.hidden = true; node.textContent = ''; return; }
    node.textContent = message;
    node.hidden = false;
  }

  // ---------------------------------------------------------------------
  //  API
  // ---------------------------------------------------------------------
  async function request(path, options) {
    var opts = options || {};
    var headers = { accept: 'application/json' };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (state.adminPin) headers['x-admin-pin'] = state.adminPin;
    if (state.teamPin) headers['x-team-pin'] = state.teamPin;

    var res;
    try {
      res = await fetch(path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store'
      });
    } catch (netErr) {
      var e = new Error('인터넷에 연결할 수 없습니다. 연결 상태를 확인해 주세요.');
      e.code = 'NETWORK';
      throw e;
    }

    var raw = '';
    try { raw = await res.text(); } catch (readErr) { raw = ''; }
    var data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (parseErr) { data = null; }

    if (!res.ok || (data && data.ok === false)) {
      var err = new Error((data && data.error) || '요청을 처리하지 못했습니다. (' + res.status + ')');
      err.status = res.status;
      err.code = (data && data.code) || (res.status === 404 ? 'NO_API' : 'UNKNOWN');
      throw err;
    }
    return data || {};
  }

  function send(path, method, payload) {
    return request(path, { method: method, body: payload });
  }

  /** PIN이 없거나 틀렸으면 한 번 물어보고 다시 시도합니다. */
  async function withWrite(fn) {
    try {
      return await fn();
    } catch (err) {
      if (err.status !== 401) throw err;
      var isAdminCode = String(err.code || '').indexOf('ADMIN') === 0;
      var role = isAdminCode ? 'admin' : 'team';
      if (isAdminCode) { state.adminPin = ''; store('ws.adminPin', null); }
      else { state.teamPin = ''; store('ws.teamPin', null); }
      renderAdminState();

      var hint = String(err.code || '').indexOf('INVALID') >= 0
        ? '입력한 PIN이 올바르지 않습니다. 다시 입력해 주세요.'
        : '';
      var granted = await askPin(role, hint);
      if (!granted) throw err;
      return await fn();
    }
  }

  // ---------------------------------------------------------------------
  //  PIN 입력 대화상자
  // ---------------------------------------------------------------------
  function askPin(role, message) {
    return new Promise(function (resolve) {
      var dlg = $('#pin-dialog');
      var form = $('#pin-form');
      var input = $('#pin-input');
      var errEl = $('#pin-error');
      var settled = false;
      var granted = false;

      $('#pin-role').value = role;
      $('#pin-title').textContent = role === 'admin' ? '관리자 PIN' : '현장 공유 코드';
      $('#pin-desc').textContent = message || (role === 'admin'
        ? '공지를 등록·수정하려면 관리자 PIN이 필요합니다.'
        : '일정을 등록·수정하려면 현장 공유 코드가 필요합니다.');
      input.value = '';
      showFormError(errEl, '');

      function onClose() {
        dlg.removeEventListener('close', onClose);
        form.removeEventListener('submit', onSubmit);
        if (!settled) { settled = true; resolve(granted); }
      }

      async function onSubmit(ev) {
        ev.preventDefault();
        var pin = input.value.trim();
        if (!pin) { showFormError(errEl, 'PIN을 입력해 주세요.'); return; }
        var btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          var res = await send('/api/auth', 'POST', { pin: pin, role: role });
          if (res.role === 'admin') {
            state.adminPin = pin;
            store('ws.adminPin', pin);
          } else {
            state.teamPin = pin;
            store('ws.teamPin', pin);
            state.teamPinRequired = !!res.teamPinRequired || state.teamPinRequired;
          }
          renderAdminState();
          granted = true;
          settled = true;
          closeDialog(dlg);
          resolve(true);
        } catch (err) {
          if (err.code === 'NO_API') {
            showFormError(errEl, '서버(API)를 찾을 수 없습니다. functions 폴더가 함께 배포되었는지 확인해 주세요.');
          } else {
            showFormError(errEl, err.message || 'PIN을 확인하지 못했습니다.');
          }
        } finally {
          btn.disabled = false;
        }
      }

      dlg.addEventListener('close', onClose);
      form.addEventListener('submit', onSubmit);
      openDialog(dlg);
      setTimeout(function () { input.focus(); }, 30);
    });
  }

  function openDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }
  function closeDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === 'function') dlg.close();
    else { dlg.removeAttribute('open'); dlg.dispatchEvent(new Event('close')); }
  }

  // ---------------------------------------------------------------------
  //  데이터 불러오기
  // ---------------------------------------------------------------------
  async function loadHealth() {
    try {
      var health = await request('/api/health');
      state.adminPinDefault = !!health.adminPinDefault;
      state.teamPinRequired = !!health.teamPinRequired;
      state.db = health.db || 'unknown';
      if (health.db === 'unbound' || health.db === 'error') {
        showBanner('error', (health.hint || 'D1 데이터베이스에 연결하지 못했습니다.') +
          (health.detail ? ' [' + health.detail + ']' : ''));
      } else {
        maybeShowSetupBanner();
      }
    } catch (err) {
      state.db = 'error';
      if (err.code === 'NO_API') {
        showBanner('error', 'API 서버(functions)를 찾을 수 없습니다. 배포 시 functions 폴더가 포함되었는지, 프로젝트 루트에서 배포했는지 확인하세요.');
      } else if (err.code === 'NETWORK') {
        showBanner('error', '인터넷에 연결할 수 없습니다. 잠시 후 새로고침해 주세요.');
      } else {
        showBanner('error', '서버 상태를 확인하지 못했습니다: ' + err.message);
      }
    }
  }

  function maybeShowSetupBanner() {
    var notes = [];
    if (state.adminPinDefault && !state.adminPin) {
      notes.push('관리자 PIN이 아직 기본값(1234)입니다. 배포 후 Cloudflare 환경변수 ADMIN_PIN을 꼭 바꿔 주세요.');
    }
    if (!state.teamPinRequired) {
      notes.push('현장 공유 코드(TEAM_PIN)가 설정되지 않아, 주소를 아는 사람은 누구나 일정을 입력할 수 있습니다.');
    }
    if (notes.length) showBanner('warn', notes.join(' '));
  }

  function showBanner(kind, message) {
    if (state.bannerHidden) return;
    var box = $('#banner');
    $('#banner-text').textContent = message;
    box.className = 'banner' + (kind === 'error' ? ' error' : '');
    box.hidden = false;
  }

  function hideBanner() {
    state.bannerHidden = true;
    $('#banner').hidden = true;
  }

  async function loadNotices() {
    try {
      var data = await request('/api/notices');
      state.notices = data.notices || [];
    } catch (err) {
      if (err.code !== 'NO_API') {
        $('#notice-list').textContent = '';
        $('#notice-list').appendChild(el('p', { class: 'empty', text: '공지를 불러오지 못했습니다: ' + err.message }));
        return;
      }
      state.notices = [];
    }
    renderNotices();
  }

  async function loadSchedules() {
    try {
      var data = await request('/api/schedules?limit=1000');
      state.schedules = data.schedules || [];
    } catch (err) {
      if (err.code !== 'NO_API') {
        $('#schedule-tbody').textContent = '';
        $('#schedule-cards').textContent = '';
        $('#empty-state').hidden = false;
        $('#empty-state').textContent = '일정을 불러오지 못했습니다: ' + err.message;
        return;
      }
      state.schedules = [];
    }
    renderSchedules();
  }

  async function loadCompanies() {
    try {
      var data = await request('/api/companies');
      state.companies = data.companies || [];
    } catch (err) {
      state.companies = [];
      // 업체 목록을 못 불러와도 일정에 쓰인 업체명으로 대체
      var seen = {};
      state.schedules.forEach(function (item) {
        if (item.company && !seen[item.company]) {
          seen[item.company] = true;
          state.companies.push({ id: 0, name: item.company });
        }
      });
    }
    renderCompanyOptions();
  }

  function companyNames() {
    var seen = {};
    var names = [];
    state.companies.forEach(function (c) {
      if (c.name && !seen[c.name]) { seen[c.name] = true; names.push(c.name); }
    });
    state.schedules.forEach(function (item) {
      if (item.company && !seen[item.company]) { seen[item.company] = true; names.push(item.company); }
    });
    return names.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
  }

  function renderCompanyOptions() {
    var filter = $('#filter-company');
    var current = filter.value;
    filter.textContent = '';
    filter.appendChild(el('option', { value: '', text: '업체 전체' }));
    companyNames().forEach(function (name) {
      filter.appendChild(el('option', { value: name, text: name }));
    });
    filter.value = current && companyNames().indexOf(current) >= 0 ? current : '';
    state.filters.company = filter.value;
  }

  // ---------------------------------------------------------------------
  //  공지사항 렌더링
  // ---------------------------------------------------------------------
  function renderNotices() {
    var wrap = $('#notice-list');
    wrap.textContent = '';

    if (!state.notices.length) {
      wrap.appendChild(el('p', { class: 'empty', text: '등록된 공지가 없습니다. 관리자 모드에서 공지를 등록할 수 있습니다.' }));
      return;
    }

    state.notices.forEach(function (notice) {
      var card = el('article', { class: 'notice' + (notice.pinned ? ' is-pinned' : '') });

      var head = el('div', { class: 'notice-head' });
      if (notice.pinned) head.appendChild(el('span', { class: 'badge pin', text: '📌 고정' }));
      head.appendChild(el('h3', { class: 'notice-title', text: notice.title }));
      card.appendChild(head);

      if (notice.body) {
        var body = el('p', { class: 'notice-body', text: notice.body });
        card.appendChild(body);
        if (notice.body.length > 170) {
          card.classList.add('is-collapsed');
          var more = el('button', {
            type: 'button',
            class: 'link-btn',
            text: '더보기',
            onclick: function () {
              var collapsed = card.classList.toggle('is-collapsed');
              more.textContent = collapsed ? '더보기' : '접기';
            }
          });
          card.appendChild(more);
        }
      }

      var meta = el('div', { class: 'notice-meta' });
      meta.appendChild(el('span', {
        text: (notice.author || '공무팀') + ' · ' + C.formatTimestamp(notice.created_at) +
          (notice.updated_at ? ' (수정 ' + C.formatTimestamp(notice.updated_at) + ')' : '')
      }));

      if (state.adminPin) {
        var actions = el('div', { class: 'notice-actions' });
        actions.appendChild(el('button', {
          type: 'button', class: 'link-btn', text: '수정',
          onclick: function () { openNoticeDialog(notice); }
        }));
        actions.appendChild(el('button', {
          type: 'button', class: 'link-btn', text: notice.pinned ? '고정 해제' : '📌 고정',
          onclick: function () { togglePin(notice); }
        }));
        actions.appendChild(el('button', {
          type: 'button', class: 'link-btn danger', text: '삭제',
          onclick: function () { deleteNotice(notice); }
        }));
        meta.appendChild(actions);
      }

      card.appendChild(meta);
      wrap.appendChild(card);
    });
  }

  async function togglePin(notice) {
    try {
      var data = await withWrite(function () {
        return send('/api/notices?id=' + notice.id, 'PATCH', { pinned: notice.pinned ? 0 : 1 });
      });
      if (data.notice) Object.assign(notice, data.notice);
      await loadNotices();
      toast(notice.pinned ? '상단에 고정했습니다.' : '고정을 해제했습니다.');
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function deleteNotice(notice) {
    if (!window.confirm('공지를 삭제할까요?\n\n' + notice.title)) return;
    try {
      await withWrite(function () { return request('/api/notices?id=' + notice.id, { method: 'DELETE' }); });
      state.notices = state.notices.filter(function (n) { return n.id !== notice.id; });
      renderNotices();
      toast('공지를 삭제했습니다.');
    } catch (err) {
      toast(err.message, true);
    }
  }

  function openNoticeDialog(notice) {
    state.editingNoticeId = notice ? notice.id : null;
    $('#notice-dialog-title').textContent = notice ? '공지 수정' : '공지 등록';
    $('#n-title').value = notice ? notice.title : '';
    $('#n-body').value = notice ? notice.body || '' : '';
    $('#n-author').value = (notice && notice.author) || '공무팀';
    $('#n-pinned').checked = notice ? !!notice.pinned : false;
    showFormError($('#notice-error'), '');
    openDialog($('#notice-dialog'));
    setTimeout(function () { $('#n-title').focus(); }, 30);
  }

  async function submitNotice(ev) {
    ev.preventDefault();
    var title = $('#n-title').value.trim();
    var body = $('#n-body').value;
    var author = $('#n-author').value.trim() || '공무팀';
    var pinned = $('#n-pinned').checked;
    var errEl = $('#notice-error');

    if (!title) { showFormError(errEl, '제목을 입력해 주세요.'); return; }
    showFormError(errEl, '');

    var payload = { title: title, body: body, author: author, pinned: pinned ? 1 : 0 };
    var editingId = state.editingNoticeId;
    var btn = ev.target.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
      await withWrite(function () {
        return editingId
          ? send('/api/notices?id=' + editingId, 'PATCH', payload)
          : send('/api/notices', 'POST', payload);
      });
      closeDialog($('#notice-dialog'));
      await loadNotices();
      toast(editingId ? '공지를 수정했습니다.' : '공지를 등록했습니다.');
    } catch (err) {
      if (err.status === 401) showFormError(errEl, '관리자 PIN이 필요합니다.');
      else showFormError(errEl, err.message);
    } finally {
      btn.disabled = false;
    }
  }

  // ---------------------------------------------------------------------
  //  일정 렌더링
  // ---------------------------------------------------------------------
  function filtered() {
    return C.filterSchedules(state.schedules, state.filters, C.todayISO());
  }

  function renderSchedules() {
    var list = filtered();
    var today = C.todayISO();
    var counts = C.countByStatus(list);

    // 통계
    var stats = $('#stat-row');
    stats.textContent = '';
    stats.appendChild(el('div', { class: 'stat' }, [el('strong', { text: String(counts.total) }), '건 표시']));
    ['진행중', '예정', '완료', '보류'].forEach(function (status) {
      stats.appendChild(el('div', { class: 'stat ' + C.statusClass(status) }, [
        el('strong', { text: String(counts[status] || 0) }),
        status
      ]));
    });

    // 건수 안내
    var count = $('#result-count');
    count.textContent = '';
    count.appendChild(el('span', { text: '표시 중 ' }));
    count.appendChild(el('strong', { text: String(list.length) }));
    count.appendChild(el('span', { text: '건 / 전체 ' + state.schedules.length + '건' }));
    if (state.filters.range === 'week') {
      var w = C.weekRange(today);
      count.appendChild(el('span', { text: ' · 이번 주 ' + C.formatDate(w.start) + ' ~ ' + C.formatDate(w.end) }));
    } else if (state.filters.range === 'today') {
      count.appendChild(el('span', { text: ' · 오늘 ' + C.formatDate(today) }));
    }

    // 표
    var tbody = $('#schedule-tbody');
    tbody.textContent = '';
    list.forEach(function (item) { tbody.appendChild(scheduleRow(item, today)); });

    // 카드
    var cards = $('#schedule-cards');
    cards.textContent = '';
    list.forEach(function (item) { cards.appendChild(scheduleCard(item, today)); });

    // 보기 전환(목록/달력) + 달력
    applyView();
    renderCalendar(list);

    $('#empty-state').hidden = state.view === CAL_VIEW || list.length > 0;
    if (!list.length) {
      $('#empty-state').textContent = '';
      $('#empty-state').appendChild(document.createTextNode(
        state.schedules.length ? '조건에 맞는 일정이 없습니다. ' : '등록된 일정이 없습니다. '
      ));
      $('#empty-state').appendChild(el('button', {
        type: 'button', class: 'btn tiny primary', text: '+ 일정 등록',
        onclick: function () { openScheduleDialog(null); }
      }));
    }
    $('#schedule-table-wrap').style.display = list.length ? '' : 'none';
  }

  function isToday(item, today) {
    return !!(item.start_date && item.end_date && item.start_date <= today && item.end_date >= today);
  }

  function scheduleRow(item, today) {
    var tr = el('tr');
    if (isToday(item, today)) tr.classList.add('is-today');

    var statusCell = el('td');
    statusCell.appendChild(statusSelect(item));
    tr.appendChild(statusCell);

    tr.appendChild(el('td', {}, [el('span', { class: 'cell-title', text: item.company || '-' })]));

    var titleCell = el('td');
    titleCell.appendChild(el('span', { class: 'cell-title', text: item.title || '-' }));
    var progress = C.progressLabel(item, today);
    if (progress && item.status !== '완료') {
      titleCell.appendChild(el('span', { class: 'today-tag', text: progress }));
    }
    tr.appendChild(titleCell);

    var periodCell = el('td', { class: 'cell-period' });
    periodCell.appendChild(document.createTextNode(C.formatPeriod(item.start_date, item.end_date)));
    if (item.note) periodCell.appendChild(el('span', { class: 'cell-sub', text: item.note }));
    tr.appendChild(periodCell);

    tr.appendChild(el('td', { class: 'cell-desc' }, [el('span', { text: item.location || '-' })]));

    var managerCell = el('td');
    managerCell.appendChild(el('span', { text: item.manager || '-' }));
    if (item.contact) managerCell.appendChild(el('span', { class: 'cell-sub', text: item.contact }));
    tr.appendChild(managerCell);

    var descCell = el('td', { class: 'cell-desc' });
    descCell.appendChild(el('span', { class: 'clamp2', text: item.work_desc || '-' }));
    tr.appendChild(descCell);

    var actionCell = el('td');
    actionCell.appendChild(el('div', { class: 'row-actions' }, [
      el('button', {
        type: 'button', class: 'btn tiny ghost', text: '수정',
        onclick: function () { openScheduleDialog(item); }
      })
    ]));
    tr.appendChild(actionCell);

    return tr;
  }

  function statusSelect(item) {
    var sel = el('select', {
      class: 'status-select ' + C.statusClass(item.status),
      'aria-label': (item.company || '') + ' ' + (item.title || '') + ' 상태 변경'
    });
    C.STATUSES.forEach(function (status) {
      var opt = el('option', { value: status, text: status });
      if (status === item.status) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      changeStatus(item, sel.value, sel);
    });
    return sel;
  }

  function scheduleCard(item, today) {
    var card = el('article', { class: 'sched-card' + (isToday(item, today) ? ' is-today' : '') });

    var top = el('div', { class: 'sched-top' });
    top.appendChild(el('span', { class: 'badge-status ' + C.statusClass(item.status), text: item.status }));
    top.appendChild(el('span', { class: 'sched-company', text: item.company || '-' }));
    var progress = C.progressLabel(item, today);
    if (progress && item.status !== '완료') top.appendChild(el('span', { class: 'today-tag', text: progress }));
    card.appendChild(top);

    card.appendChild(el('h3', { class: 'sched-title', text: item.title || '-' }));

    var meta = el('div', { class: 'sched-meta' });
    meta.appendChild(el('div', {}, [el('dt', { text: '기간 ' }), el('span', { text: C.formatPeriod(item.start_date, item.end_date) })]));
    if (item.location) meta.appendChild(el('div', {}, [el('dt', { text: '위치 ' }), el('span', { text: item.location })]));
    if (item.manager || item.contact) {
      meta.appendChild(el('div', {}, [
        el('dt', { text: '담당 ' }),
        el('span', { text: [item.manager, item.contact].filter(Boolean).join(' / ') })
      ]));
    }
    if (item.note) meta.appendChild(el('div', {}, [el('dt', { text: '비고 ' }), el('span', { text: item.note })]));
    card.appendChild(meta);

    if (item.work_desc) card.appendChild(el('p', { class: 'sched-desc', text: item.work_desc }));

    var actions = el('div', { class: 'sched-actions' });
    actions.appendChild(statusSelect(item));
    actions.appendChild(el('button', {
      type: 'button', class: 'btn small', text: '수정',
      onclick: function () { openScheduleDialog(item); }
    }));
    card.appendChild(actions);

    return card;
  }

  async function changeStatus(item, status, selectEl) {
    var previous = item.status;
    try {
      var data = await withWrite(function () {
        return send('/api/schedules?id=' + item.id, 'PATCH', { status: status });
      });
      if (data.schedule) Object.assign(item, data.schedule);
      else item.status = status;
      toast((item.company || '') + ' · ' + (item.title || '') + ' → ' + item.status);
      renderSchedules();
    } catch (err) {
      if (selectEl) selectEl.value = previous;
      toast(err.message, true);
    }
  }

  // ---------------------------------------------------------------------
  //  일정 등록/수정 대화상자
  // ---------------------------------------------------------------------
  function openScheduleDialog(item) {
    state.editingScheduleId = item ? item.id : null;
    $('#schedule-dialog-title').textContent = item ? '일정 수정' : '일정 등록';
    showFormError($('#schedule-error'), '');

    var select = $('#f-company');
    select.textContent = '';
    select.appendChild(el('option', { value: '', text: '업체 선택' }));
    var names = companyNames();
    if (item && item.company && names.indexOf(item.company) === -1) names.push(item.company);
    names.forEach(function (name) { select.appendChild(el('option', { value: name, text: name })); });
    select.appendChild(el('option', { value: '__custom', text: '＋ 직접 입력' }));

    select.value = item && item.company ? item.company : '';
    $('#f-company-custom').value = '';
    toggleCustomCompany();

    $('#f-title').value = item ? item.title || '' : '';
    $('#f-location').value = item ? item.location || '' : '';
    $('#f-start').value = item ? item.start_date || '' : C.todayISO();
    $('#f-end').value = item ? item.end_date || '' : '';
    $('#f-desc').value = item ? item.work_desc || '' : '';
    $('#f-manager').value = item ? item.manager || '' : '';
    $('#f-contact').value = item ? item.contact || '' : '';
    $('#f-status').value = item ? item.status || '예정' : '예정';
    $('#f-note').value = item ? item.note || '' : '';
    $('#btn-schedule-delete').hidden = !item;

    openDialog($('#schedule-dialog'));
    setTimeout(function () {
      if (!item) select.focus();
    }, 30);
  }

  function toggleCustomCompany() {
    var isCustom = $('#f-company').value === '__custom';
    $('#f-company-custom-wrap').hidden = !isCustom;
    if (isCustom) setTimeout(function () { $('#f-company-custom').focus(); }, 10);
  }

  async function submitSchedule(ev) {
    ev.preventDefault();
    var errEl = $('#schedule-error');
    var companySelect = $('#f-company').value;
    var company = companySelect === '__custom' ? $('#f-company-custom').value.trim() : companySelect.trim();
    var title = $('#f-title').value.trim();
    var start = $('#f-start').value;
    var end = $('#f-end').value || start;

    if (!company) { showFormError(errEl, '업체명을 선택하거나 입력해 주세요.'); return; }
    if (!title) { showFormError(errEl, '공사명(현장명)을 입력해 주세요.'); return; }
    if (!start) { showFormError(errEl, '시작일을 입력해 주세요.'); return; }
    if (end < start) { showFormError(errEl, '종료일이 시작일보다 빠를 수 없습니다.'); return; }
    showFormError(errEl, '');

    var payload = {
      company: company,
      title: title,
      location: $('#f-location').value,
      start_date: start,
      end_date: end,
      work_desc: $('#f-desc').value,
      manager: $('#f-manager').value,
      contact: $('#f-contact').value,
      status: $('#f-status').value,
      note: $('#f-note').value
    };

    var editingId = state.editingScheduleId;
    var btn = $('#btn-schedule-save');
    btn.disabled = true;

    try {
      await withWrite(function () {
        return editingId
          ? send('/api/schedules?id=' + editingId, 'PATCH', payload)
          : send('/api/schedules', 'POST', payload);
      });
      closeDialog($('#schedule-dialog'));
      await loadSchedules();
      await loadCompanies();
      renderSchedules();
      toast(editingId ? '일정을 수정했습니다.' : '일정을 등록했습니다.');
    } catch (err) {
      if (err.status === 401) showFormError(errEl, '현장 공유 코드가 필요합니다.');
      else showFormError(errEl, err.message);
    } finally {
      btn.disabled = false;
    }
  }

  async function deleteSchedule() {
    var id = state.editingScheduleId;
    if (!id) return;
    var item = state.schedules.filter(function (s) { return s.id === id; })[0];
    var label = item ? item.company + ' · ' + item.title : '이 일정';
    if (!window.confirm('일정을 삭제할까요?\n\n' + label)) return;

    try {
      await withWrite(function () { return request('/api/schedules?id=' + id, { method: 'DELETE' }); });
      state.schedules = state.schedules.filter(function (s) { return s.id !== id; });
      closeDialog($('#schedule-dialog'));
      renderSchedules();
      toast('일정을 삭제했습니다.');
    } catch (err) {
      toast(err.message, true);
    }
  }

  // ---------------------------------------------------------------------
  //  달력 보기
  // ---------------------------------------------------------------------
  var CAL_MAX_ITEMS = 3;
  var CAL_VIEW = 'calendar';

  function applyView() {
    var isCal = state.view === CAL_VIEW;
    var listView = $('#schedule-list-view');
    var cal = $('#schedule-calendar');
    if (listView) listView.hidden = isCal;
    if (cal) cal.hidden = !isCal;
    Array.prototype.forEach.call(document.querySelectorAll('.view-btn[data-view]'), function (btn) {
      var on = btn.dataset.view === state.view;
      if (on) btn.classList.add('is-active');
      else btn.classList.remove('is-active');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setView(view) {
    state.view = view === CAL_VIEW ? CAL_VIEW : 'list';
    store('ws.view', state.view);
    applyView();
    if (state.view === CAL_VIEW) renderCalendar(filtered());
  }

  function isNarrow() {
    return !!(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
  }

  function shiftCalendarMonth(delta) {
    state.calMonth = C.shiftMonth(state.calMonth || C.todayISO(), delta);
    state.selectedDay = '';
    renderSchedules();
  }

  function selectDay(iso) {
    state.selectedDay = iso || '';
    renderCalendar(filtered());
    if (iso) {
      var target = document.querySelector('.cal-cell[data-date="' + iso + '"] .cal-day');
      if (target && document.activeElement === document.body) target.focus();
    }
  }

  function renderCalendar(list) {
    var cal = $('#schedule-calendar');
    if (!cal || cal.hidden) return;

    var today = C.todayISO();
    if (!state.calMonth) state.calMonth = C.monthKey(today);
    var grid = C.monthGrid(state.calMonth, today);
    var byDay = C.groupByDay(list, grid);
    var colorMap = C.companyColorMap(companyNames());

    $('#cal-month').textContent = grid.title;

    // 이 달에 걸친 일정 건수
    var inMonth = [];
    grid.weeks.forEach(function (row) {
      row.forEach(function (cell) { if (cell.inMonth) inMonth.push(cell.iso); });
    });
    var monthCount = list.filter(function (item) {
      return C.overlaps(item, inMonth[0], inMonth[inMonth.length - 1]);
    }).length;
    $('#cal-summary').textContent = '이 달 ' + monthCount + '건 / 조회 ' + list.length + '건';

    renderCalendarLegend(colorMap);

    var gridEl = $('#cal-grid');
    gridEl.textContent = '';
    grid.weeks.forEach(function (row) {
      var weekEl = el('div', { class: 'cal-week', role: 'row' });
      row.forEach(function (cell) {
        weekEl.appendChild(calendarCell(cell, byDay[cell.iso] || [], colorMap));
      });
      gridEl.appendChild(weekEl);
    });

    renderDayPanel(grid, byDay, colorMap);
  }

  function renderCalendarLegend(colorMap) {
    var box = $('#cal-legend');
    if (!box) return;
    box.textContent = '';
    var names = companyNames();
    names.slice(0, 8).forEach(function (name) {
      box.appendChild(el('span', { class: 'cal-legend-item' }, [
        el('span', { class: 'cal-dot ' + C.companyColorClass(name, colorMap), 'aria-hidden': 'true' }),
        name
      ]));
    });
    if (names.length) box.appendChild(el('span', { class: 'cal-legend-sep', 'aria-hidden': 'true' }));
    C.STATUSES.forEach(function (status) {
      box.appendChild(el('span', { class: 'cal-legend-item' }, [
        el('span', { class: 'cal-dot stat ' + C.statusClass(status), 'aria-hidden': 'true' }),
        status
      ]));
    });
  }

  function calendarCell(cell, items, colorMap) {
    var isSelected = state.selectedDay === cell.iso;
    var node = el('div', {
      class: 'cal-cell' + (cell.inMonth ? '' : ' is-out') + (cell.isToday ? ' is-today' : '') +
        (isSelected ? ' is-selected' : ''),
      role: 'gridcell',
      dataset: { date: cell.iso }
    });

    var dayLabel = Number(cell.iso.slice(5, 7)) + '월 ' + cell.day + '일 ' + C.WEEKDAY_KO[cell.weekday] + '요일';
    node.appendChild(el('button', {
      type: 'button',
      class: 'cal-day',
      text: String(cell.day),
      'aria-label': dayLabel + ', 일정 ' + items.length + '건',
      'aria-pressed': isSelected ? 'true' : 'false',
      onclick: function () { selectDay(isSelected ? '' : cell.iso); }
    }));

    if (items.length) {
      var wrap = el('div', { class: 'cal-items' });
      items.slice(0, CAL_MAX_ITEMS).forEach(function (item) {
        wrap.appendChild(calendarItem(item, dayLabel, colorMap));
      });
      if (items.length > CAL_MAX_ITEMS) {
        var rest = items.length - CAL_MAX_ITEMS;
        wrap.appendChild(el('button', {
          type: 'button',
          class: 'cal-more',
          text: '+' + rest + '건',
          'aria-label': dayLabel + ' 일정 ' + items.length + '건 모두 보기',
          onclick: function () { selectDay(cell.iso); }
        }));
      }
      node.appendChild(wrap);
    }
    return node;
  }

  function calendarItem(item, dayLabel, colorMap) {
    var label = (item.company ? item.company + ' · ' : '') + (item.title || '');
    var period = C.formatPeriod(item.start_date, item.end_date);
    var btn = el('button', {
      type: 'button',
      class: 'cal-item ' + C.companyColorClass(item.company, colorMap) + ' ' + C.statusClass(item.status),
      title: [label, item.status, period, item.manager ? '담당 ' + item.manager : ''].filter(Boolean).join(' / '),
      'aria-label': dayLabel + ' ' + label + ', ' + (item.status || '상태 없음') + ', ' + period + ', 상세 보기',
      onclick: function () { openScheduleDialog(item); }
    });
    btn.appendChild(el('span', { class: 'cal-st', 'aria-hidden': 'true' }));
    btn.appendChild(el('span', { class: 'cal-item-body' }, [
      el('span', { class: 'cal-item-company', text: item.company || '-' }),
      el('span', { class: 'cal-item-title', text: item.title || '-' })
    ]));
    return btn;
  }

  function renderDayPanel(grid, byDay, colorMap) {
    var panel = $('#cal-day-panel');
    if (!panel) return;

    var iso = state.selectedDay;
    if (!iso && isNarrow()) {
      var today = C.todayISO();
      var hasToday = grid.weeks.some(function (row) {
        return row.some(function (cell) { return cell.iso === today; });
      });
      if (hasToday) iso = today;
    }
    if (!iso) { panel.hidden = true; return; }

    state.selectedDay = iso;
    panel.hidden = false;
    var cellEl = document.querySelector('.cal-cell[data-date="' + iso + '"]');
    if (cellEl) cellEl.classList.add('is-selected');

    var items = byDay[iso] || [];
    var d = C.toDate(iso);
    var dayTitle = Number(iso.slice(5, 7)) + '월 ' + Number(iso.slice(8, 10)) + '일 (' +
      C.WEEKDAY_KO[d ? d.getUTCDay() : 0] + ') · 일정 ' + items.length + '건';
    $('#cal-day-title').textContent = dayTitle;

    var list = $('#cal-day-list');
    list.textContent = '';
    if (!items.length) {
      list.appendChild(el('li', { class: 'empty', text: '이 날짜에 등록된 일정이 없습니다.' }));
      return;
    }

    items.forEach(function (item) {
      var li = el('li', { class: 'cal-day-item ' + C.companyColorClass(item.company, colorMap) });
      var open = el('button', {
        type: 'button',
        class: 'cal-day-open',
        'aria-label': (item.company || '') + ' ' + (item.title || '') + ' 상세 정보 열기',
        onclick: function () { openScheduleDialog(item); }
      });
      open.appendChild(el('span', { class: 'cal-day-main' }, [
        el('span', { class: 'badge-status ' + C.statusClass(item.status), text: item.status || '-' }),
        el('strong', { text: (item.company ? item.company + ' · ' : '') + (item.title || '') })
      ]));
      var meta = [C.formatPeriod(item.start_date, item.end_date)];
      if (item.location) meta.push(item.location);
      if (item.manager) meta.push('담당 ' + item.manager);
      open.appendChild(el('span', { class: 'cal-day-meta', text: meta.join(' · ') }));
      li.appendChild(open);
      list.appendChild(li);
    });
  }

  // ---------------------------------------------------------------------
  //  CSV 내보내기
  // ---------------------------------------------------------------------
  function exportCSV() {
    var list = filtered();
    if (!list.length) {
      toast('내보낼 일정이 없습니다. 필터를 바꿔 보세요.', true);
      return;
    }
    var csv = C.toCSV(list);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = C.csvFileName();
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (link.parentNode) link.parentNode.removeChild(link);
    }, 1500);
    toast(list.length + '건을 CSV 파일로 내보냈습니다.');
  }

  // ---------------------------------------------------------------------
  //  관리자 상태 / 업체 관리
  // ---------------------------------------------------------------------
  function renderAdminState() {
    var isAdmin = !!state.adminPin;
    $('#admin-state').hidden = !isAdmin;
    $('#btn-admin').hidden = isAdmin;
    $('#btn-admin-logout').hidden = !isAdmin;
    $('#btn-notice-new').hidden = !isAdmin;
    $('#btn-company-open').hidden = !isAdmin;
    renderNotices();
  }

  function renderCompanyList() {
    var list = $('#company-list');
    list.textContent = '';
    if (!state.companies.length) {
      list.appendChild(el('li', {}, [el('span', { class: 'who', text: '등록된 업체가 없습니다. 아래에서 추가해 주세요.' })]));
      return;
    }
    state.companies.forEach(function (company) {
      var row = el('li', {}, [el('strong', { text: company.name })]);
      var who = [company.manager, company.contact].filter(Boolean).join(' / ');
      if (who) row.appendChild(el('span', { class: 'who', text: who }));
      row.appendChild(el('span', { class: 'spacer' }));
      if (company.id > 0) {
        row.appendChild(el('button', {
          type: 'button', class: 'link-btn danger', text: '삭제',
          onclick: function () { removeCompany(company); }
        }));
      }
      list.appendChild(row);
    });
  }

  async function openCompanyDialog() {
    var granted = state.adminPin ? true : await askPin('admin');
    if (!granted) return;
    await loadCompanies();
    renderCompanyList();
    showFormError($('#company-error'), '');
    openDialog($('#company-dialog'));
  }

  async function addCompany(ev) {
    ev.preventDefault();
    var name = $('#c-name').value.trim();
    var errEl = $('#company-error');
    if (!name) { showFormError(errEl, '업체명을 입력해 주세요.'); return; }
    showFormError(errEl, '');
    try {
      await withWrite(function () {
        return send('/api/companies', 'POST', {
          name: name,
          manager: $('#c-manager').value,
          contact: $('#c-contact').value
        });
      });
      $('#c-name').value = '';
      $('#c-manager').value = '';
      $('#c-contact').value = '';
      await loadCompanies();
      renderCompanyList();
      renderSchedules();
      toast(name + ' 업체를 추가했습니다.');
    } catch (err) {
      showFormError(errEl, err.message);
    }
  }

  async function removeCompany(company) {
    if (!window.confirm('업체 목록에서 "' + company.name + '"을(를) 뺄까요?\n(이미 등록된 일정은 그대로 남습니다.)')) return;
    try {
      await withWrite(function () { return request('/api/companies?id=' + company.id, { method: 'DELETE' }); });
      await loadCompanies();
      renderCompanyList();
      renderSchedules();
      toast('업체를 목록에서 뺐습니다.');
    } catch (err) {
      showFormError($('#company-error'), err.message);
    }
  }

  // ---------------------------------------------------------------------
  //  이벤트 연결
  // ---------------------------------------------------------------------
  var searchTimer = null;

  function wireEvents() {
    $('#btn-theme').addEventListener('click', toggleTheme);
    $('#btn-refresh').addEventListener('click', async function () {
      var btn = $('#btn-refresh');
      btn.disabled = true;
      try {
        await Promise.all([loadNotices(), loadSchedules(), loadCompanies()]);
        renderSchedules();
        toast('최신 상태로 새로고침했습니다.');
      } finally {
        btn.disabled = false;
      }
    });
    $('#banner-close').addEventListener('click', hideBanner);
    $('#btn-admin').addEventListener('click', async function () {
      var granted = await askPin('admin');
      if (granted) toast('관리자 모드입니다. 공지를 등록·수정할 수 있습니다.');
    });
    $('#btn-admin-logout').addEventListener('click', function () {
      state.adminPin = '';
      store('ws.adminPin', null);
      renderAdminState();
      toast('관리자 모드에서 나왔습니다.');
    });
    $('#btn-notice-new').addEventListener('click', function () { openNoticeDialog(null); });
    $('#notice-form').addEventListener('submit', submitNotice);
    $('#btn-notice-cancel').addEventListener('click', function () { closeDialog($('#notice-dialog')); });
    $('#btn-notice-cancel-x').addEventListener('click', function () { closeDialog($('#notice-dialog')); });

    $('#btn-add').addEventListener('click', function () { openScheduleDialog(null); });

    // 목록 / 달력 보기 전환
    Array.prototype.forEach.call(document.querySelectorAll('.view-btn[data-view]'), function (btn) {
      btn.addEventListener('click', function () { setView(btn.dataset.view); });
    });
    $('#cal-prev').addEventListener('click', function () { shiftCalendarMonth(-1); });
    $('#cal-next').addEventListener('click', function () { shiftCalendarMonth(1); });
    $('#cal-today').addEventListener('click', function () {
      state.calMonth = C.monthKey(C.todayISO());
      state.selectedDay = '';
      renderSchedules();
    });
    $('#cal-day-close').addEventListener('click', function () { selectDay(''); });

    $('#schedule-form').addEventListener('submit', submitSchedule);
    $('#btn-schedule-cancel').addEventListener('click', function () { closeDialog($('#schedule-dialog')); });
    $('#btn-schedule-cancel-x').addEventListener('click', function () { closeDialog($('#schedule-dialog')); });
    $('#btn-schedule-delete').addEventListener('click', deleteSchedule);
    $('#f-company').addEventListener('change', toggleCustomCompany);

    $('#btn-export').addEventListener('click', exportCSV);
    $('#btn-company-open').addEventListener('click', openCompanyDialog);
    $('#company-form').addEventListener('submit', addCompany);
    $('#btn-company-close').addEventListener('click', function () { closeDialog($('#company-dialog')); });
    $('#btn-company-cancel-x').addEventListener('click', function () { closeDialog($('#company-dialog')); });

    document.querySelectorAll('.chip[data-range]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        document.querySelectorAll('.chip[data-range]').forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        state.filters.range = chip.dataset.range;
        renderSchedules();
      });
    });

    $('#filter-company').addEventListener('change', function (ev) {
      state.filters.company = ev.target.value;
      renderSchedules();
    });
    $('#filter-status').addEventListener('change', function (ev) {
      state.filters.status = ev.target.value;
      renderSchedules();
    });
    $('#filter-q').addEventListener('input', function (ev) {
      var value = ev.target.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.filters.q = value;
        renderSchedules();
      }, 150);
    });
    $('#btn-filter-reset').addEventListener('click', function () {
      state.filters = { range: 'all', company: '', status: '', q: '' };
      $('#filter-q').value = '';
      $('#filter-status').value = '';
      $('#filter-company').value = '';
      document.querySelectorAll('.chip[data-range]').forEach(function (c) {
        c.classList.toggle('is-active', c.dataset.range === 'all');
      });
      renderSchedules();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) loadSchedules();
    });

    // 1분마다 조용히 최신 일정 반영 (대화상자가 열려 있으면 건너뜀)
    setInterval(function () {
      if (document.hidden) return;
      var dialogOpen = document.querySelector('dialog[open]');
      if (dialogOpen) return;
      loadSchedules();
    }, 60000);
  }

  // ---------------------------------------------------------------------
  //  시작
  // ---------------------------------------------------------------------
  async function boot() {
    applyTheme(read('ws.theme') || null);
    wireEvents();
    renderAdminState();
    await loadHealth();
    await Promise.all([loadNotices(), loadSchedules()]);
    await loadCompanies();
    renderSchedules();
    maybeShowSetupBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // 테스트용 노출 (브라우저 동작에는 영향 없음)
  window.__WS_APP__ = {
    state: state,
    renderSchedules: renderSchedules,
    renderNotices: renderNotices,
    renderCalendar: renderCalendar,
    setView: setView,
    exportCSV: exportCSV,
    openScheduleDialog: openScheduleDialog
  };
})();
