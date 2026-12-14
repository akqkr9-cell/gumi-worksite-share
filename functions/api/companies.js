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
 * /api/companies — 협력업체 목록(일정 등록 화면의 선택지)
 *   GET                 목록
 *   POST                추가   (관리자 PIN)
 *   PATCH  ?id=1        수정   (관리자 PIN)
 *   DELETE ?id=1        삭제   (관리자 PIN) — 이미 등록된 일정의 업체명은 그대로 남습니다.
 */

function dbMissing() {
  return fail('데이터베이스(D1)가 연결되지 않았습니다. 배포 가이드를 확인해 주세요.', 503, {
    code: 'DB_UNBOUND',
  });
}

export async function onRequestGet({ env }) {
  if (!env || !env.DB) return dbMissing();
  try {
    const { results } = await env.DB.prepare(
      'SELECT id, name, manager, contact, sort_order FROM companies ORDER BY sort_order ASC, name ASC'
    ).all();
    return ok({ companies: results || [] });
  } catch (err) {
    return fail('업체 목록을 불러오지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  if (!body) return fail('요청 본문(JSON)을 읽을 수 없습니다.', 400);

  const name = text(body.name, 60);
  if (!name) return fail('업체명을 입력해 주세요.', 400, { code: 'NAME_REQUIRED' });

  try {
    const result = await env.DB.prepare(
      'INSERT OR IGNORE INTO companies (name, manager, contact, sort_order) VALUES (?, ?, ?, ?)'
    )
      .bind(name, text(body.manager, 40), text(body.contact, 60), Number(body.sort_order) || 100)
      .run();

    if (result && result.meta && result.meta.changes === 0) {
      return fail('이미 등록된 업체명입니다.', 409, { code: 'DUPLICATE' });
    }
    const company = await env.DB.prepare('SELECT * FROM companies WHERE name = ?').bind(name).first();
    return ok({ company }, 201);
  } catch (err) {
    return fail('업체를 추가하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const body = await readBody(request);
  const id = idFromRequest(request, body);
  if (!id) return fail('수정할 업체 id 가 필요합니다.', 400, { code: 'ID_REQUIRED' });

  const sets = [];
  const binds = [];
  if (body.name !== undefined) {
    const name = text(body.name, 60);
    if (!name) return fail('업체명을 입력해 주세요.', 400, { code: 'NAME_REQUIRED' });
    sets.push('name = ?');
    binds.push(name);
  }
  if (body.manager !== undefined) {
    sets.push('manager = ?');
    binds.push(text(body.manager, 40));
  }
  if (body.contact !== undefined) {
    sets.push('contact = ?');
    binds.push(text(body.contact, 60));
  }
  if (body.sort_order !== undefined) {
    sets.push('sort_order = ?');
    binds.push(Number(body.sort_order) || 100);
  }
  if (!sets.length) return fail('수정할 항목이 없습니다.', 400, { code: 'NOTHING_TO_UPDATE' });

  binds.push(id);
  try {
    const result = await env.DB.prepare(`UPDATE companies SET ${sets.join(', ')} WHERE id = ?`)
      .bind(...binds)
      .run();
    if (result && result.meta && result.meta.changes === 0) {
      return fail('해당 업체를 찾을 수 없습니다.', 404, { code: 'NOT_FOUND' });
    }
    const company = await env.DB.prepare('SELECT * FROM companies WHERE id = ?').bind(id).first();
    return ok({ company });
  } catch (err) {
    return fail('업체 정보를 수정하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return dbMissing();
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  const id = idFromRequest(request, null);
  if (!id) return fail('삭제할 업체 id 가 필요합니다.', 400, { code: 'ID_REQUIRED' });

  try {
    const result = await env.DB.prepare('DELETE FROM companies WHERE id = ?').bind(id).run();
    const changes = result && result.meta ? result.meta.changes : 0;
    if (!changes) return fail('해당 업체를 찾을 수 없습니다.', 404, { code: 'NOT_FOUND' });
    return ok({ deleted: id });
  } catch (err) {
    return fail('업체를 삭제하지 못했습니다: ' + String(err.message || err).slice(0, 200), 500);
  }
}

export async function onRequest() {
  return methodNotAllowed(['GET', 'POST', 'PATCH', 'DELETE']);
}
