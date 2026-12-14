/*!
 * core.js — 화면과 테스트가 함께 쓰는 순수 함수 모음 (DOM 의존 없음)
 * 브라우저에서는 window.WSCore, Node 테스트에서는 module.exports 로 접근합니다.
 */
(function (root) {
  'use strict';

  var STATUSES = ['예정', '진행중', '완료', '보류'];
  var WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var KST_OFFSET_MS = 9 * 60 * 60 * 1000;

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /** 한국 시간 기준 오늘 날짜 'YYYY-MM-DD' */
  function todayISO(now) {
    var d = new Date((typeof now === 'number' ? now : Date.now()) + KST_OFFSET_MS);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  /** 'YYYY-MM-DD' → UTC 자정 기준 Date (문자열 비교만 하므로 시간대 영향 없음) */
  function toDate(iso) {
    if (typeof iso !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!m) return null;
    var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return isNaN(d.getTime()) ? null : d;
  }

  function isoOf(date) {
    return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate());
  }

  function addDays(iso, days) {
    var d = toDate(iso);
    if (!d) return iso;
    d.setUTCDate(d.getUTCDate() + days);
    return isoOf(d);
  }

  /** 기준일이 속한 주(월요일~일요일) */
  function weekRange(iso) {
    var base = toDate(iso) ? iso : todayISO();
    var d = toDate(base);
    var dow = d.getUTCDay(); // 0=일
    var offset = dow === 0 ? -6 : 1 - dow;
    var start = addDays(base, offset);
    return { start: start, end: addDays(start, 6) };
  }

  /** 일정 기간 [start_date, end_date] 이 [from, to] 와 겹치는가 */
  function overlaps(item, from, to) {
    var s = item && item.start_date ? item.start_date : '';
    var e = item && item.end_date ? item.end_date : s;
    if (!s) return true;
    if (from && e && e < from) return false;
    if (to && s > to) return false;
    return true;
  }

  function haystack(item) {
    return [
      item.company,
      item.title,
      item.location,
      item.work_desc,
      item.manager,
      item.contact,
      item.note,
      item.status,
      item.start_date,
      item.end_date,
    ]
      .join(' ')
      .toLowerCase();
  }

  function compareSchedules(a, b) {
    var as = a.start_date || '';
    var bs = b.start_date || '';
    if (as !== bs) return as < bs ? -1 : 1;
    var ac = a.company || '';
    var bc = b.company || '';
    if (ac !== bc) return ac.localeCompare(bc, 'ko');
    return (a.id || 0) - (b.id || 0);
  }

  /**
   * filters: { range: 'all'|'week'|'today', company, status, q }
   */
  function filterSchedules(list, filters, today) {
    var f = filters || {};
    var base = today || todayISO();
    var from = null;
    var to = null;

    if (f.range === 'today') {
      from = base;
      to = base;
    } else if (f.range === 'week') {
      var w = weekRange(base);
      from = w.start;
      to = w.end;
    }

    var q = (f.q || '').trim().toLowerCase();

    return (list || [])
      .filter(function (item) {
        if ((from || to) && !overlaps(item, from, to)) return false;
        if (f.company && item.company !== f.company) return false;
        if (f.status && item.status !== f.status) return false;
        if (q && haystack(item).indexOf(q) === -1) return false;
        return true;
      })
      .sort(compareSchedules);
  }

  function countByStatus(list) {
    var counts = { total: 0, 예정: 0, 진행중: 0, 완료: 0, 보류: 0 };
    (list || []).forEach(function (item) {
      counts.total += 1;
      if (counts[item.status] !== undefined) counts[item.status] += 1;
    });
    return counts;
  }

  /** Excel 에서 수식으로 해석될 수 있는 값 방지 + 큰따옴표 이스케이프 */
  function csvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  /** UTF-8 BOM 포함 CSV 문자열 (엑셀에서 한글이 깨지지 않도록) */
  function toCSV(list) {
    var head = [
      '상태',
      '업체명',
      '공사명/현장명',
      '작업위치',
      '시작일',
      '종료일',
      '주요작업내용',
      '현장담당자',
      '연락처',
      '비고',
    ];
    var lines = [head.map(csvCell).join(',')];
    (list || []).forEach(function (item) {
      lines.push(
        [
          item.status,
          item.company,
          item.title,
          item.location,
          item.start_date,
          item.end_date,
          item.work_desc,
          item.manager,
          item.contact,
          item.note,
        ]
          .map(csvCell)
          .join(',')
      );
    });
    return '\ufeff' + lines.join('\r\n') + '\r\n';
  }

  function formatDate(iso) {
    var d = toDate(iso);
    if (!d) return iso || '-';
    return pad2(d.getUTCMonth() + 1) + '.' + pad2(d.getUTCDate()) + '(' + WEEKDAY_KO[d.getUTCDay()] + ')';
  }

  function formatPeriod(start, end) {
    if (!end || end === start) return formatDate(start);
    return formatDate(start) + ' ~ ' + formatDate(end);
  }

  function daysBetween(a, b) {
    var da = toDate(a);
    var db = toDate(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }

  /** 기간 진행 상태를 짧은 라벨로: 오늘 시작 / 3일차 / D-2 / 지난 일정 등 */
  function progressLabel(item, today) {
    var base = today || todayISO();
    var s = item.start_date || '';
    var e = item.end_date || s;
    if (!s) return '';
    if (base < s) {
      var d = daysBetween(base, s);
      return d === 1 ? '내일 시작' : 'D-' + d;
    }
    if (base > e) return '종료';
    var dayNo = daysBetween(s, base) + 1;
    var total = daysBetween(s, e) + 1;
    if (dayNo === 1 && total === 1) return '당일';
    return total > 1 ? dayNo + '/' + total + '일차' : '오늘 시작';
  }

  /** '2026-12-14 09:12' → '12.14 09:12' */
  function formatTimestamp(value) {
    if (!value) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(value));
    if (!m) return String(value);
    return m[2] + '.' + m[3] + ' ' + m[4] + ':' + m[5];
  }

  function statusClass(status) {
    switch (status) {
      case '진행중':
        return 'st-progress';
      case '완료':
        return 'st-done';
      case '보류':
        return 'st-hold';
      default:
        return 'st-plan';
    }
  }

  /** 'YYYY-MM-DD' · 'YYYY-MM' → 'YYYY-MM' (형식이 아니면 오늘 기준) */
  function monthKey(value) {
    var s = typeof value === 'string' ? value.slice(0, 7) : '';
    return /^\d{4}-\d{2}$/.test(s) ? s : todayISO().slice(0, 7);
  }

  /** 달 이동: shiftMonth('2026-01', -1) → '2025-12' */
  function shiftMonth(key, delta) {
    var k = monthKey(key);
    var y = Number(k.slice(0, 4));
    var m = Number(k.slice(5, 7)) + Number(delta || 0);
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return y + '-' + pad2(m);
  }

  /**
   * 월간 달력 격자 (일요일 시작, 7열)
   * 반환: { key, year, month, title, weeks: [[{ iso, day, weekday, inMonth, isToday }]] }
   */
  function monthGrid(key, today) {
    var k = monthKey(key);
    var base = today || todayISO();
    var y = Number(k.slice(0, 4));
    var m = Number(k.slice(5, 7));
    var firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    var lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var totalCells = Math.ceil((firstDow + lastDay) / 7) * 7;
    var start = isoOf(new Date(Date.UTC(y, m - 1, 1 - firstDow)));
    var weeks = [];
    for (var w = 0; w < totalCells / 7; w++) {
      var row = [];
      for (var i = 0; i < 7; i++) {
        var iso = addDays(start, w * 7 + i);
        row.push({
          iso: iso,
          day: Number(iso.slice(8, 10)),
          weekday: i,
          inMonth: iso.slice(0, 7) === k,
          isToday: iso === base,
        });
      }
      weeks.push(row);
    }
    return { key: k, year: y, month: m, title: y + '년 ' + m + '월', weeks: weeks };
  }

  /** 해당 날짜에 일정이 걸쳐 있는가 (기간 겹침) */
  function occursOn(item, iso) {
    var s = item && item.start_date;
    if (!s || !iso) return false;
    var e = item.end_date || s;
    return s <= iso && e >= iso;
  }

  /** 격자의 날짜별 일정 묶음: { 'YYYY-MM-DD': [item, ...] } (받은 순서 유지) */
  function groupByDay(list, grid) {
    var map = {};
    var days = [];
    ((grid && grid.weeks) || []).forEach(function (row) {
      row.forEach(function (cell) { map[cell.iso] = []; days.push(cell.iso); });
    });
    (list || []).forEach(function (item) {
      var s = item && item.start_date;
      if (!s) return;
      var e = item.end_date || s;
      days.forEach(function (iso) {
        if (s <= iso && e >= iso) map[iso].push(item);
      });
    });
    return map;
  }

  /** 업체명 → 색상 번호(0~7). 이름 순으로 배정해 서로 다른 업체가 다른 색을 갖도록 함 */
  function companyColorMap(names) {
    var sorted = (names || [])
      .filter(function (name, i, arr) { return !!name && arr.indexOf(name) === i; })
      .sort(function (a, b) { return String(a).localeCompare(String(b), 'ko'); });
    var map = {};
    sorted.forEach(function (name, i) { map[name] = i % 8; });
    return map;
  }

  /** 업체 색상 클래스 (모르는 업체는 cc-8 회색) */
  function companyColorClass(name, map) {
    var idx = map && Object.prototype.hasOwnProperty.call(map, name) ? map[name] : 8;
    return 'cc-' + idx;
  }

  /** 다운로드용 파일명: 공사일정_2026-12-14.csv */
  function csvFileName(today) {
    return '공사일정_' + (today || todayISO()) + '.csv';
  }

  var api = {
    STATUSES: STATUSES,
    WEEKDAY_KO: WEEKDAY_KO,
    pad2: pad2,
    todayISO: todayISO,
    toDate: toDate,
    addDays: addDays,
    weekRange: weekRange,
    overlaps: overlaps,
    compareSchedules: compareSchedules,
    filterSchedules: filterSchedules,
    countByStatus: countByStatus,
    csvCell: csvCell,
    toCSV: toCSV,
    formatDate: formatDate,
    formatPeriod: formatPeriod,
    daysBetween: daysBetween,
    progressLabel: progressLabel,
    formatTimestamp: formatTimestamp,
    statusClass: statusClass,
    csvFileName: csvFileName,
    monthKey: monthKey,
    shiftMonth: shiftMonth,
    monthGrid: monthGrid,
    occursOn: occursOn,
    groupByDay: groupByDay,
    companyColorMap: companyColorMap,
    companyColorClass: companyColorClass,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  root.WSCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
