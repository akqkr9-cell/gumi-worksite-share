import { adminPinIsDefault, methodNotAllowed, nowKST, teamPinRequired } from './_utils.js';

/**
 * GET /api/health
 * 배포 상태·D1 연결·PIN 설정 여부를 확인합니다. (민감한 값은 내려보내지 않음)
 */
export async function onRequestGet({ env }) {
  const payload = {
    ok: true,
    service: 'gumi-worksite-share',
    time: nowKST(),
    db: 'unknown',
    notices: null,
    schedules: null,
    adminPinDefault: adminPinIsDefault(env),
    teamPinRequired: teamPinRequired(env),
  };

  if (!env || !env.DB) {
    payload.db = 'unbound';
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  try {
    const check = await env.DB.prepare('SELECT 1 AS ok').first();
    payload.db = check && check.ok === 1 ? 'ok' : 'error';
    const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM notices').first();
    const s = await env.DB.prepare('SELECT COUNT(*) AS c FROM schedules').first();
    payload.notices = n ? n.c : null;
    payload.schedules = s ? s.c : null;
  } catch (err) {
    payload.db = 'error';
    payload.hint =
      'D1 바인딩(DB)이 연결되지 않았거나 schema.sql 이 실행되지 않았습니다. 배포 가이드의 4~6단계를 확인하세요.';
    payload.detail = String(err && err.message ? err.message : err).slice(0, 300);
  }

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function onRequest() {
  return methodNotAllowed(['GET']);
}
