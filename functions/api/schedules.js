import {
  STATUSES,
  fail,
  idFromRequest,
  isDateString,
  methodNotAllowed,
  ok,
  readBody,
  requireScheduleWriter,
  text,
} from './_utils.js';

/**
 * /api/schedules
 *   GET                 일정 목록 (from, to, company, status, q, limit)
 *   POST                일정 등록        (현장 공유 코드 또는 관리자 PIN)
 *   PATCH  ?id=1        일정 수정/상태변경 (현장 공유 코드 또는 관리자 PIN)
 *   DELETE ?id=1        일정 삭제        (현장 공유 코드 또는 관리자 PIN)
 */

const FIELDS = ['company', 'title', 'location', 'start_date', 'end_date', 'work_desc', 'manager', 'contact', 'status', 'note'];
const MAX = { company: 60, title: 160, location: 200, work_desc: 3000, manager: 40, contact: 60, note: 500 };

function dbMissing() {
  return fail('데이터베이스(D1)가 연결되지 않았습니다. 배포 가이드를 확인해 주세요.', 503, {
    code: 'DB_UNBOUND',
  });
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (m) => '\\' + m);
}

async function getSchedule(env, id) {
  return env.DB.prepare('SELECT * FROM schedules WHERE id = ?').bind(id).first();
}

/** 입력값을 검사해 DB에 넣을 값으로 바꿉니다. 오류가 있으면 문자열을 돌려줍니다. */
function normalize(input, current = {}) {
  const out = {};

  if (input.company !== undefined) {
    out.company = text(input.company, MAX.company);
    if (!out.company) return { error: '업체명을 입력해 주세요.' };
  }
  if (input.title !== undefined) {
    out.title = text(input.title, MAX.title);
    if (!out.title) return { error: '공사명(현장명)을 입력해 주세요.' };
  }
  if (input.location !== undefined) out.location = text(input.location, MAX.location);
  if (input.work_desc !== undefined) out.work_desc = text(input.work_desc, MAX.work_desc);
  if (input.manager !== undefined) out.manager = text(input.manager, MAX.manager);
  if (input.contact !== undefined) out.contact = text(input.contact, MAX.contact);
  if (input.note !== undefined) out.note = text(input.note, MAX.note);

  if (input.start_date !== undefined) {
    if (!isDateString(input.start_date)) return { error: '시작일을 YYYY-MM-DD 형식으로 입력해 주세요.' };
    out.start_date = input.start_date;
  }
  if (input.end_date !== undefined) {
    if (!isDateString(input.end_date)) return { error: '종료일을 YYYY-MM-DD 형식으로 입력해 주세요.' };
    out.end_date = input.end_date;
  }
  if (input.status !== undefined) {
    if (!STATUSES.includes(input.status)) return { error: '상태는 예정/진행중/완료/보류 중 하나여야 합니다.' };
    out.status = input.status;
  }

  const start = out.start_date || current.start_date;
  const end = out.end_date || current.end_date;
  if (start && end && end < start) return { error: '종료일이 시작일보다 빠를 수 없습니다.' };

  return { value: out };
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return dbMissing();

  const url = new URL(request.url);
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  const company = (url.searchParams.get('company') || '').trim();
  const status = (url.searchParams.get('status') || '').trim();
  const q = (url.searchParams.get('q') || '').trim();
  const limitRaw = Number(url.searchParams.get('limit') || 500);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 1000) : 500;

  if (from && !isDateString(from)) return fail('from 은 YYYY-MM-DD 형식이어야 합니다.', 400);
  if (to && !isDateString(to)) return fail('to 는 YYYY-MM-DD 형식이어야 합니다.', 400);

  const where = [];
  const binds = [];

  // 기간이 겹치는 일정: 일정 종료일 >= from, 일정 시작일 <= to
  if (from) {
    where.push('end_date >= ?');
    binds.push(from);
  }
  if (to) {
    where.push('start_date <= ?');
    binds.push(to);
  }
  if (company) {
    where.push('company = ?');
    binds.push(company);
  }
  if (status && STATUSES.includes(status)) {
    where.push('status = ?');
    binds.push(status);
  }
  if (q) {
    const like = '%' + escapeLike(q) + '%';
    where.push(
      "(company LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' " +
        "OR work_desc LIKE ? ESCAPE '\\' OR manager LIKE ? ESCAPE '\\' OR contact LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\')"
    );
    binds.push(like, like, like, like, like, like, like);
  }

  const sql =
    'SELECT * FROM schedules' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY start_date ASC, company ASC, id ASC LIMIT ?';
  binds.push(limit);

  try {
    const { results } = await env.DB.prepare(sql).bind(...binds).all();
    return ok({ schedules: results || [], count: (results || []).length });
  } catch (err) {
    return fail('일정을 불러오지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireScheduleWriter(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  if (!body) return fail('요청 본문(JSON)을 읽을 수 없습니다.', 400);

  const input = { ...body, status: body.status === undefined ? '예정' : body.status };
  const { error, value } = normalize(input);
  if (error) return fail(error, 400, { code: 'VALIDATION' });

  if (!value.company) return fail('업체명을 입력해 주세요.', 400, { code: 'VALIDATION' });
  if (!value.title) return fail('공사명(현장명)을 입력해 주세요.', 400, { code: 'VALIDATION' });
  if (!value.start_date) return fail('시작일을 입력해 주세요.', 400, { code: 'VALIDATION' });
  if (!value.end_date) value.end_date = value.start_date;

  const row = {
    company: value.company,
    title: value.title,
    location: value.location || '',
    start_date: value.start_date,
    end_date: value.end_date,
    work_desc: value.work_desc || '',
    manager: value.manager || '',
    contact: value.contact || '',
    status: value.status || '예정',
    note: value.note || '',
  };

  try {
    const result = await env.DB.prepare(
      `INSERT INTO schedules
        (company, title, location, start_date, end_date, work_desc, manager, contact, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','+9 hours'))`
    )
      .bind(
        row.company,
        row.title,
        row.location,
        row.start_date,
        row.end_date,
        row.work_desc,
        row.manager,
        row.contact,
        row.status,
        row.note
      )
      .run();

    const id = result && result.meta ? result.meta.last_row_id : null;
    const schedule = id ? await getSchedule(env, id) : null;

    // 처음 입력한 업체면 업체 목록에도 자동으로 추가 (실패해도 일정 저장은 유지)
    try {
      await env.DB.prepare('INSERT OR IGNORE INTO companies (name) VALUES (?)').bind(row.company).run();
    } catch (ignored) {
      /* 업체 목록 테이블이 없어도 일정 저장은 성공으로 처리 */
    }

    return ok({ schedule }, 201);
  } catch (err) {
    return fail('일정을 저장하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireScheduleWriter(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  const id = idFromRequest(request, body);
  if (!id) return fail('수정할 일정 id 가 필요합니다.', 400, { code: 'ID_REQUIRED' });

  const current = await getSchedule(env, id);
  if (!current) return fail('해당 일정을 찾을 수 없습니다.', 404, { code: 'NOT_FOUND' });

  const { error, value } = normalize(body, current);
  if (error) return fail(error, 400, { code: 'VALIDATION' });

  const keys = Object.keys(value).filter((k) => FIELDS.includes(k));
  if (!keys.length) return fail('수정할 항목이 없습니다.', 400, { code: 'NOTHING_TO_UPDATE' });

  const sets = keys.map((k) => `${k} = ?`);
  const binds = keys.map((k) => value[k]);
  sets.push("updated_at = datetime('now','+9 hours')");
  binds.push(id);

  try {
    await env.DB.prepare(`UPDATE schedules SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
    const schedule = await getSchedule(env, id);
    return ok({ schedule });
  } catch (err) {
    return fail('일정을 수정하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireScheduleWriter(request, env);
  if (denied) return denied;

  const id = idFromRequest(request, null);
  if (!id) return fail('삭제할 일정 id 가 필요합니다.', 400, { code: 'ID_REQUIRED' });

  try {
    const result = await env.DB.prepare('DELETE FROM schedules WHERE id = ?').bind(id).run();
    const changes = result && result.meta ? result.meta.changes : 0;
    if (!changes) return fail('해당 일정을 찾을 수 없습니다.', 404, { code: 'NOT_FOUND' });
    return ok({ deleted: id });
  } catch (err) {
    return fail('일정을 삭제하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequest() {
  return methodNotAllowed(['GET', 'POST', 'PATCH', 'DELETE']);
}
