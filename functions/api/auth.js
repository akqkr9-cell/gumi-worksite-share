import {
  adminPin,
  fail,
  isAdmin,
  isTeam,
  methodNotAllowed,
  ok,
  readBody,
  safeEqual,
  teamPin,
  teamPinRequired,
} from './_utils.js';

/**
 * POST /api/auth  { pin, role: 'admin' | 'team' }
 * 입력한 PIN 이 맞는지만 확인합니다. (PIN 값 자체는 저장·전송하지 않음)
 */
export async function onRequestPost({ request, env }) {
  const body = await readBody(request);
  if (!body) return fail('요청 본문(JSON)을 읽을 수 없습니다.', 400);

  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
  const role = body.role === 'admin' ? 'admin' : 'team';

  if (!pin) return fail('PIN을 입력해 주세요.', 400, { code: 'PIN_EMPTY' });

  if (role === 'admin') {
    if (safeEqual(pin, adminPin(env))) return ok({ role: 'admin' });
    return fail('관리자 PIN이 올바르지 않습니다.', 401, { code: 'ADMIN_PIN_INVALID' });
  }

  if (!teamPinRequired(env)) {
    return ok({ role: 'team', note: '공유 코드가 설정되지 않아 자유롭게 입력할 수 있습니다.' });
  }
  if (safeEqual(pin, teamPin(env))) {
    return ok({ role: 'team' });
  }
  if (safeEqual(pin, adminPin(env))) {
    // 관리자 PIN을 공유 코드 칸에 넣은 경우: 관리자 권한으로 인정
    return ok({ role: 'admin', note: '관리자 PIN으로 인증되었습니다.' });
  }
  return fail('현장 공유 코드가 올바르지 않습니다.', 401, { code: 'TEAM_PIN_INVALID' });
}

/** GET /api/auth — 현재 헤더의 PIN 권한을 확인합니다. */
export async function onRequestGet({ request, env }) {
  return ok({ admin: isAdmin(request, env), team: isTeam(request, env), teamPinRequired: teamPinRequired(env) });
}

export async function onRequest() {
  return methodNotAllowed(['GET', 'POST']);
}
