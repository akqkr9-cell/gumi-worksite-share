import {
  fail,
  idFromRequest,
  methodNotAllowed,
  ok,
  readBody,
  requireAdmin,
  text,
} from './_utils.js';

/**
 * /api/notices
 *   GET                 공지 목록 (고정 공지가 먼저, 최신순)
 *   POST                공지 등록        (관리자 PIN)
 *   PATCH  ?id=1        공지 수정/고정   (관리자 PIN)
 *   DELETE ?id=1        공지 삭제        (관리자 PIN)
 */

const MAX_TITLE = 120;
const MAX_BODY = 8000;

function dbMissing() {
  return fail('데이터베이스(D1)가 연결되지 않았습니다. 배포 가이드를 확인해 주세요.', 503, {
    code: 'DB_UNBOUND',
  });
}

async function listNotices(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, title, body, pinned, author, created_at, updated_at
       FROM notices
      ORDER BY pinned DESC, created_at DESC, id DESC
      LIMIT 200`
  ).all();
  return results || [];
}

async function getNotice(env, id) {
  return env.DB.prepare(
    `SELECT id, title, body, pinned, author, created_at, updated_at FROM notices WHERE id = ?`
  )
    .bind(id)
    .first();
}

export async function onRequestGet({ env }) {
  if (!env || !env.DB) return dbMissing();
  try {
    const notices = await listNotices(env);
    return ok({ notices });
  } catch (err) {
    return fail('공지 목록을 불러오지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  if (!body) return fail('요청 본문(JSON)을 읽을 수 없습니다.', 400);

  const title = text(body.title, MAX_TITLE);
  const content = text(body.body, MAX_BODY);
  const author = text(body.author, 40) || '공무팀';
  const pinned = body.pinned ? 1 : 0;

  if (!title) return fail('공지 제목을 입력해 주세요.', 400, { code: 'TITLE_REQUIRED' });

  try {
    const result = await env.DB.prepare(
      `INSERT INTO notices (title, body, pinned, author, created_at) VALUES (?, ?, ?, ?, datetime('now','+9 hours'))`
    )
      .bind(title, content, pinned, author)
      .run();
    const id = result && result.meta ? result.meta.last_row_id : null;
    const notice = id ? await getNotice(env, id) : null;
    return ok({ notice }, 201);
  } catch (err) {
    return fail('공지를 저장하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  const id = idFromRequest(request, body);
  if (!id) return fail('수정할 공지 id 가 필요합니다.', 400, { code: 'ID_REQUIRED' });

  const existing = await getNotice(env, id);
  if (!existing) return fail('해당 공지를 찾을 수 없습니다.', 404, { code: 'NOT_FOUND' });

  const sets = [];
  const binds = [];

  if (body.title !== undefined) {
    const title = text(body.title, MAX_TITLE);
    if (!title) return fail('공지 제목을 입력해 주세요.', 400, { code: 'TITLE_REQUIRED' });
    sets.push('title = ?');
    binds.push(title);
  }
  if (body.body !== undefined) {
    sets.push('body = ?');
    binds.push(text(body.body, MAX_BODY));
  }
  if (body.author !== undefined) {
    sets.push('author = ?');
    binds.push(text(body.author, 40) || '공무팀');
  }
  if (body.pinned !== undefined) {
    sets.push('pinned = ?');
    binds.push(body.pinned ? 1 : 0);
  }
  if (!sets.length) return fail('수정할 항목이 없습니다.', 400, { code: 'NOTHING_TO_UPDATE' });

  sets.push("updated_at = datetime('now','+9 hours')");
  binds.push(id);

  try {
    await env.DB.prepare(`UPDATE notices SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
    const notice = await getNotice(env, id);
    return ok({ notice });
  } catch (err) {
    return fail('공지를 수정하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const id = idFromRequest(request, null);
  if (!id) return fail('삭제할 공지 id 가 필요합니다.', 400, { code: 'ID_REQUIRED' });

  try {
    const result = await env.DB.prepare('DELETE FROM notices WHERE id = ?').bind(id).run();
    const changes = result && result.meta ? result.meta.changes : 0;
    if (!changes) return fail('해당 공지를 찾을 수 없습니다.', 404, { code: 'NOT_FOUND' });
    return ok({ deleted: id });
  } catch (err) {
    return fail('공지를 삭제하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequest() {
  return methodNotAllowed(['GET', 'POST', 'PATCH', 'DELETE']);
}
