/**
 * 공통 유틸리티 — Cloudflare Pages Functions
 * 파일명이 `_`로 시작하므로 라우팅되지 않고, 다른 함수에서 import 해서 씁니다.
 */

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extra },
  });
}

export function ok(data = {}, status = 200) {
  return json({ ok: true, ...data }, status);
}

export function fail(message, status = 400, extra = {}) {
  return json({ ok: false, error: message, ...extra }, status);
}

/** 두 문자열을 길이·내용 모두 일정 시간에 가깝게 비교합니다. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function header(request, name) {
  const value = request.headers.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** 관리자 PIN — env.ADMIN_PIN 이 없으면 기본값 1234 (첫 배포 안내용) */
export const DEFAULT_ADMIN_PIN = '1234';

export function adminPin(env) {
  const value = env && typeof env.ADMIN_PIN === 'string' ? env.ADMIN_PIN.trim() : '';
  return value || DEFAULT_ADMIN_PIN;
}

export function adminPinIsDefault(env) {
  const value = env && typeof env.ADMIN_PIN === 'string' ? env.ADMIN_PIN.trim() : '';
  return value === '';
}

export function teamPin(env) {
  const value = env && typeof env.TEAM_PIN === 'string' ? env.TEAM_PIN.trim() : '';
  return value;
}

export function teamPinRequired(env) {
  return teamPin(env) !== '';
}

export function isAdmin(request, env) {
  return safeEqual(header(request, 'x-admin-pin'), adminPin(env));
}

export function isTeam(request, env) {
  if (!teamPinRequired(env)) return true; // 공유 코드를 설정하지 않았으면 누구나 입력 가능
  return safeEqual(header(request, 'x-team-pin'), teamPin(env));
}

/** 공지·업체 관리: 관리자 PIN 필수 */
export function requireAdmin(request, env) {
  const pin = header(request, 'x-admin-pin');
  if (!pin) return fail('관리자 PIN이 필요합니다.', 401, { code: 'ADMIN_PIN_REQUIRED' });
  if (!safeEqual(pin, adminPin(env))) {
    return fail('관리자 PIN이 올바르지 않습니다.', 401, { code: 'ADMIN_PIN_INVALID' });
  }
  return null;
}

/** 일정 쓰기: 관리자 PIN 또는 현장 공유 코드(TEAM_PIN) */
export function requireScheduleWriter(request, env) {
  if (isAdmin(request, env)) return null;
  if (isTeam(request, env)) return null;
  const pin = header(request, 'x-team-pin');
  if (!pin) return fail('현장 공유 코드가 필요합니다.', 401, { code: 'TEAM_PIN_REQUIRED' });
  return fail('현장 공유 코드가 올바르지 않습니다.', 401, { code: 'TEAM_PIN_INVALID' });
}

export async function readBody(request) {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? data : null;
  } catch (err) {
    return null;
  }
}

/** 'YYYY-MM-DD' 형식인지 (실제 존재하는 날짜인지까지) 확인 */
export function isDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function text(value, max = 2000) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\r\n/g, '\n').trim().slice(0, max);
}

export const STATUSES = ['예정', '진행중', '완료', '보류'];

/** 한국 시간(KST, UTC+9) 기준 'YYYY-MM-DD HH:MM' */
export function nowKST() {
  const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

export function todayKST() {
  return nowKST().slice(0, 10);
}

export function methodNotAllowed(allowed) {
  return fail('허용되지 않은 요청 방식입니다.', 405, { allow: allowed });
}

/** 쿼리 문자열에서 정수 id 를 안전하게 읽습니다. */
export function idFromRequest(request, body) {
  const url = new URL(request.url);
  const raw = url.searchParams.get('id') || (body && body.id);
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}
