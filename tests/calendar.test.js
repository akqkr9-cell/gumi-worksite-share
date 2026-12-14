/*!
 * 달력 보기(core.js 순수 함수) 테스트
 * 실행: node tests/calendar.test.js   (의존성 없음. 브라우저 콘솔에서도 실행 가능)
 */
(function () {
  'use strict';

  var C = typeof require === 'function'
    ? require('../public/core.js')
    : (typeof window !== 'undefined' ? window.WSCore : globalThis.WSCore);

  var failures = 0;
  var count = 0;

  function ok(value, label) {
    count += 1;
    if (!value) {
      failures += 1;
      console.error('FAIL  ' + label);
    }
  }

  function eq(actual, expected, label) {
    count += 1;
    var same = JSON.stringify(actual) === JSON.stringify(expected);
    if (!same) {
      failures += 1;
      console.error('FAIL  ' + label + '\n      기대: ' + JSON.stringify(expected) + '\n      실제: ' + JSON.stringify(actual));
    }
  }

  // --- monthKey / shiftMonth -------------------------------------------
  eq(C.monthKey('2026-12-14'), '2026-12', 'monthKey: 날짜 → 연-월');
  eq(C.monthKey('2026-02'), '2026-02', 'monthKey: 연-월 그대로');
  eq(C.monthKey('엉뚱한 값'), C.todayISO().slice(0, 7), 'monthKey: 형식이 아니면 이번 달');
  eq(C.shiftMonth('2026-01', -1), '2025-12', 'shiftMonth: 해 넘어가기(이전)');
  eq(C.shiftMonth('2026-12', 1), '2027-01', 'shiftMonth: 해 넘어가기(다음)');
  eq(C.shiftMonth('2026-06', 0), '2026-06', 'shiftMonth: 이동 없음');

  // --- monthGrid --------------------------------------------------------
  var grid = C.monthGrid('2026-12', '2026-12-14');
  eq(grid.title, '2026년 12월', 'monthGrid: 제목');
  eq(grid.weeks.length, 5, 'monthGrid: 2026년 12월은 5주');
  eq(grid.weeks[0][0].iso, '2026-11-29', 'monthGrid: 일요일부터 시작');
  eq(grid.weeks[0][0].weekday, 0, 'monthGrid: 첫 칸은 일요일');
  eq(grid.weeks[0][2].iso, '2026-12-01', 'monthGrid: 12월 1일 위치');
  eq(grid.weeks[0][2].inMonth, true, 'monthGrid: 12월 1일은 이번 달');
  eq(grid.weeks[0][0].inMonth, false, 'monthGrid: 11월 29일은 이전 달');
  eq(grid.weeks[4][6].iso, '2027-01-02', 'monthGrid: 마지막 칸');
  var todayCell = null;
  grid.weeks.forEach(function (row) {
    row.forEach(function (cell) { if (cell.iso === '2026-12-14') todayCell = cell; });
  });
  ok(todayCell && todayCell.isToday && todayCell.weekday === 1, 'monthGrid: 오늘 표시(2026-12-14 월요일)');

  var febGrid = C.monthGrid('2026-02', '2026-02-10');
  eq(febGrid.weeks[0][0].iso, '2026-02-01', 'monthGrid: 2월 1일이 일요일이면 앞 빈칸 없음');
  eq(febGrid.weeks.length, 4, 'monthGrid: 2026년 2월은 4주');

  var janGrid = C.monthGrid('2027-01', '2026-12-14');
  eq(janGrid.weeks[0][0].iso, '2026-12-27', 'monthGrid: 다음 해 1월 앞칸은 지난해 12월');

  // --- occursOn ---------------------------------------------------------
  var span = { start_date: '2026-12-12', end_date: '2026-12-15' };
  var single = { start_date: '2026-12-14', end_date: null };
  var noDate = { start_date: '', end_date: '' };
  ok(C.occursOn(span, '2026-12-12'), 'occursOn: 시작일 포함');
  ok(C.occursOn(span, '2026-12-14'), 'occursOn: 기간 중간');
  ok(C.occursOn(span, '2026-12-15'), 'occursOn: 종료일 포함');
  ok(!C.occursOn(span, '2026-12-16'), 'occursOn: 종료일 다음은 제외');
  ok(!C.occursOn(span, '2026-12-11'), 'occursOn: 시작일 전날은 제외');
  ok(C.occursOn(single, '2026-12-14'), 'occursOn: 종료일 없으면 당일만');
  ok(!C.occursOn(single, '2026-12-15'), 'occursOn: 종료일 없는 일정은 다음날 제외');
  ok(!C.occursOn(noDate, '2026-12-14'), 'occursOn: 날짜 없는 일정은 달력에 안 올림');

  // --- groupByDay -------------------------------------------------------
  var list = [
    { id: 1, company: '대건엔지니어링', title: '배관 교체', status: '진행중', start_date: '2026-12-14', end_date: '2026-12-16' },
    { id: 2, company: '제일산업', title: '울타리 설치', status: '완료', start_date: '2026-12-14', end_date: '2026-12-14' },
    { id: 3, company: '성도산업', title: '도장 보수', status: '예정', start_date: '2026-12-16', end_date: '2026-12-24' },
    { id: 4, company: '나라건설', title: '지난달 일정', status: '완료', start_date: '2026-11-01', end_date: '2026-11-03' }
  ];
  var byDay = C.groupByDay(list, C.monthGrid('2026-12', '2026-12-14'));
  eq(byDay['2026-12-14'].map(function (i) { return i.id; }), [1, 2], 'groupByDay: 12/14 두 건');
  eq(byDay['2026-12-15'].map(function (i) { return i.id; }), [1], 'groupByDay: 12/15 기간 겹침');
  eq(byDay['2026-12-16'].map(function (i) { return i.id; }), [1, 3], 'groupByDay: 12/16 두 건');
  eq(byDay['2026-12-25'].length, 0, 'groupByDay: 일정 없는 날은 빈 배열');
  eq(byDay['2026-11-29'].length, 0, 'groupByDay: 격자 밖(11월) 일정은 표시 안 함');
  ok(byDay['2026-12-14'][0].title === '배관 교체', 'groupByDay: 받은 정렬 순서 유지');

  // --- companyColorMap / companyColorClass ------------------------------
  var names = ['제일산업', '대건엔지니어링', '성도산업', '나라건설'];
  var cmap = C.companyColorMap(names);
  var idx = names.map(function (n) { return cmap[n]; });
  eq(idx.length, 4, 'companyColorMap: 업체 수');
  eq(idx.filter(function (v, i, a) { return a.indexOf(v) === i; }).length, 4, 'companyColorMap: 업체마다 다른 색');
  ok(idx.every(function (v) { return v >= 0 && v < 8; }), 'companyColorMap: 색 번호 범위 0~7');
  eq(C.companyColorClass('대건엔지니어링', cmap), 'cc-' + cmap['대건엔지니어링'], 'companyColorClass: 지정 업체');
  eq(C.companyColorClass('모르는업체', cmap), 'cc-8', 'companyColorClass: 모르는 업체는 회색');

  // --- 필터 + 달력 결합 --------------------------------------------------
  var filtered = C.filterSchedules(list, { status: '진행중' }, '2026-12-14');
  var byDayFiltered = C.groupByDay(filtered, C.monthGrid('2026-12', '2026-12-14'));
  eq(byDayFiltered['2026-12-14'].map(function (i) { return i.id; }), [1], '필터 결과가 달력에도 적용');
  var searched = C.filterSchedules(list, { q: '성도' }, '2026-12-14');
  eq(C.groupByDay(searched, C.monthGrid('2026-12', '2026-12-14'))['2026-12-17'].length, 1, '검색어 필터가 달력에도 적용');

  if (failures) {
    console.error(failures + ' / ' + count + ' 실패');
    if (typeof process !== 'undefined' && process.exit) process.exit(1);
    throw new Error('달력 테스트 실패: ' + failures + '건');
  }
  console.log('달력 테스트 통과: ' + count + '개 확인');
})();
