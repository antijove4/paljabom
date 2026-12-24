/*!
 * 팔자봄 만세력 미니 사주 엔진 (순수 클라이언트 JS · 서버비 0원)
 * ---------------------------------------------------------------
 * - 음양력 변환: 한국천문연구원(KARI) 음양력 데이터를 따르는 KoreanLunarCalendar(1000~2050)
 *   테이블 중 1930~2050 구간(121개 연도)을 그대로 사용. 윤달 포함.
 * - 사주 네 기둥:
 *     연주 = 입춘(태양황경 315°) 기준
 *     월주 = 12절(節, 태양황경 15° 간격) 기준
 *     일주 = 율리우스일(JDN) 기반 60갑자 (1900-01-31 갑진일 기준식 (JDN+49)%60)
 *     시주 = 12시진 + 일간 기준 오수(五鼠) 시작법. 시간 모름이면 시주 없음('?')
 * - 2027 정미년(丁未年) 세운: 천간 십성(생극·음양) + 지지 합/충/형 간이 판별
 * - >> 이 파일은 브라우저(window.SajuEngine)와 Node(require) 양쪽에서 동작합니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SajuEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* =============================================================
     1. 음양력 테이블 (1930~2050, KARI 기준 / KoreanLunarCalendar 동일)
        비트 구조: [25..17] 그 해 음력 총일수, [16] 윤달 길이(1=30), [15..12] 윤달 월(0=없음),
        [11..0] 1~12월 길이(1=30일) — 월 m 은 비트 (12-m).
     ============================================================= */
  var LUNAR_BASE = 1930;
  var LUNAR_END = 2050;
  var LUNAR_DATA = [
    0x82fe6656, 0x82c40e4a, 0xc2c60ea5, 0x830156a9, 0x82c605b5, 0x82c402b6, 0xc30138ae, 0x82c4092e, 0x83017c8d, 0x82c40c95,
    0xc2c40d4a, 0x83016d8a, 0x82c60b69, 0x82c6056d, 0xc301425b, 0x82c4025d, 0x82c4092d, 0x83002d2b, 0xc2c40a95, 0x83007d55,
    0x82c40b4a, 0x82c60b55, 0xc3015555, 0x82c604db, 0x82c4025b, 0x83013857, 0xc2c4052b, 0x83008a9b, 0x82c40695, 0x82c406aa,
    0xc3006aea, 0x82c60ab5, 0x82c404b6, 0x83004aae, 0xc2c60a57, 0x82c40527, 0x82fe3726, 0x82c60d95, 0xc30076b5, 0x82c4056a,
    0x82c609ad, 0x830054dd, 0xc2c404ae, 0x82c40a4e, 0x83004d4d, 0x82c40d25, 0xc3008d59, 0x82c40b54, 0x82c60d6a, 0x8301695a,
    0xc2c6095b, 0x82c4049b, 0x83004a9b, 0x82c40a4b, 0xc300ab27, 0x82c406a5, 0x82c406d4, 0x83026b75, 0xc2c402b6, 0x82c6095b,
    0x830054b7, 0x82c40497, 0xc2c4064b, 0x82fe374a, 0x82c60ea5, 0x830086d9, 0xc2c605ad, 0x82c402b6, 0x8300596e, 0x82c4092e,
    0xc2c40c96, 0x83004e95, 0x82c40d4a, 0x82c60da5, 0xc3002755, 0x82c4056c, 0x83027abb, 0x82c4025d, 0xc2c4092d, 0x83005cab,
    0x82c40a95, 0x82c40b4a, 0xc3013b4a, 0x82c60b55, 0x8300955d, 0x82c404ba, 0xc2c60a5b, 0x83005557, 0x82c4052b, 0x82c40a95,
    0xc3004b95, 0x82c406aa, 0x82c60ad5, 0x830026b5, 0xc2c404b6, 0x83006a6e, 0x82c60a57, 0x82c40527, 0xc2fe56a6, 0x82c60d93,
    0x82c405aa, 0x83003b6a, 0xc2c6096d, 0x8300b4af, 0x82c404ae, 0x82c40a4d, 0xc3016d0d, 0x82c40d25, 0x82c40d52, 0x83005dd4,
    0xc2c60b6a, 0x82c6096d, 0x8300255b, 0x82c4049b, 0xc3007a57, 0x82c40a4b, 0x82c40b25, 0x83015b25, 0xc2c406d4, 0x82c60ada,
    0x830138b6
  ];
  // 1930년 음력 1월 1일 = 양력 1930-01-30 (기준일)
  var ANCHOR_UTC = Date.UTC(1930, 0, 30);
  var DAY_MS = 86400000;

  function ldata(y) {
    if (y < LUNAR_BASE || y > LUNAR_END) return null;
    return LUNAR_DATA[y - LUNAR_BASE] >>> 0;
  }
  function leapMonth(y) {
    var d = ldata(y);
    return d == null ? 0 : (d >> 12) & 0xF;
  }
  function monthDays(y, m, isLeap) {
    var d = ldata(y);
    if (d == null) return 0;
    if (isLeap && leapMonth(y) === m) return ((d >> 16) & 1) ? 30 : 29;
    return ((d >> (12 - m)) & 1) ? 30 : 29;
  }
  function yearDays(y) {
    var d = ldata(y);
    return d == null ? 0 : (d >> 17) & 0x1FF;
  }
  // 연도별 음력 1월 1일의 기준일 오프셋(일)
  var YEAR_START = (function () {
    var arr = [0];
    for (var y = LUNAR_BASE; y <= LUNAR_END; y++) arr.push(arr[arr.length - 1] + yearDays(y));
    return arr;
  })();

  function dayOffset(y, m, d) {
    return Math.round((Date.UTC(y, m - 1, d) - ANCHOR_UTC) / DAY_MS);
  }
  function dateFromOffset(off) {
    var dt = new Date(ANCHOR_UTC + off * DAY_MS);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function isValidSolar(y, m, d) {
    if (!(y > 0 && m >= 1 && m <= 12 && d >= 1)) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function lunarToSolar(y, m, d, isLeap) {
    if (ldata(y) == null || m < 1 || m > 12 || d < 1) return null;
    isLeap = !!isLeap;
    if (isLeap && leapMonth(y) !== m) return null;
    if (d > monthDays(y, m, isLeap)) return null;
    var off = YEAR_START[y - LUNAR_BASE];
    for (var mm = 1; mm < m; mm++) off += monthDays(y, mm, false);
    if (leapMonth(y) > 0 && leapMonth(y) < m) off += monthDays(y, leapMonth(y), true);
    if (isLeap) off += monthDays(y, m, false);
    off += d - 1;
    return dateFromOffset(off);
  }

  function solarToLunar(y, m, d) {
    if (!isValidSolar(y, m, d)) return null;
    var off = dayOffset(y, m, d);
    var last = YEAR_START.length - 1;
    if (off < 0 || off >= YEAR_START[last]) return null;
    // 음력 연도 찾기 (이분 탐색)
    var lo = 0, hi = last - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (YEAR_START[mid] <= off) lo = mid; else hi = mid - 1;
    }
    var ly = LUNAR_BASE + lo;
    var rel = off - YEAR_START[lo];
    var lm = 1, isLeap = false;
    for (; lm <= 12; lm++) {
      var md = monthDays(ly, lm, false);
      if (rel < md) { isLeap = false; break; }
      rel -= md;
      if (leapMonth(ly) === lm) {
        var ld = monthDays(ly, lm, true);
        if (rel < ld) { isLeap = true; break; }
        rel -= ld;
      }
    }
    return { y: ly, m: lm, d: rel + 1, isLeap: isLeap };
  }

  /* =============================================================
     2. 천간 · 지지 · 오행 기본 데이터
     ============================================================= */
  var ELEM_NAMES = ['목', '화', '토', '금', '수'];            // 0 목 1 화 2 토 3 금 4 수
  var ELEM_HANJA = ['木', '火', '土', '金', '水'];
  var STEMS = [
    { ch: '갑', hanja: '甲', el: 0, yang: true },  // 0
    { ch: '을', hanja: '乙', el: 0, yang: false }, // 1
    { ch: '병', hanja: '丙', el: 1, yang: true },  // 2
    { ch: '정', hanja: '丁', el: 1, yang: false }, // 3
    { ch: '무', hanja: '戊', el: 2, yang: true },  // 4
    { ch: '기', hanja: '己', el: 2, yang: false }, // 5
    { ch: '경', hanja: '庚', el: 3, yang: true },  // 6
    { ch: '신', hanja: '辛', el: 3, yang: false }, // 7
    { ch: '임', hanja: '壬', el: 4, yang: true },  // 8
    { ch: '계', hanja: '癸', el: 4, yang: false }  // 9
  ];
  var BRANCHES = [
    { ch: '자', hanja: '子', el: 4, animal: '쥐' },  // 0
    { ch: '축', hanja: '丑', el: 2, animal: '소' },  // 1
    { ch: '인', hanja: '寅', el: 0, animal: '호랑이' }, // 2
    { ch: '묘', hanja: '卯', el: 0, animal: '토끼' }, // 3
    { ch: '진', hanja: '辰', el: 2, animal: '용' },  // 4
    { ch: '사', hanja: '巳', el: 1, animal: '뱀' },  // 5
    { ch: '오', hanja: '午', el: 1, animal: '말' },  // 6
    { ch: '미', hanja: '未', el: 2, animal: '양' },  // 7
    { ch: '신', hanja: '申', el: 3, animal: '원숭이' }, // 8
    { ch: '유', hanja: '酉', el: 3, animal: '닭' },  // 9
    { ch: '술', hanja: '戌', el: 2, animal: '개' },  // 10
    { ch: '해', hanja: '亥', el: 4, animal: '돼지' }  // 11
  ];
  // 시진(12간지) — 드롭다운 순서와 동일. 자시(0)는 23:30~01:29, 중심 시각은 00:30으로 본다.
  var HOUR_OPTIONS = [
    { idx: 0, label: '자시', range: '23:30~01:29', centerMin: 30 },
    { idx: 1, label: '축시', range: '01:30~03:29', centerMin: 150 },
    { idx: 2, label: '인시', range: '03:30~05:29', centerMin: 270 },
    { idx: 3, label: '묘시', range: '05:30~07:29', centerMin: 390 },
    { idx: 4, label: '진시', range: '07:30~09:29', centerMin: 510 },
    { idx: 5, label: '사시', range: '09:30~11:29', centerMin: 630 },
    { idx: 6, label: '오시', range: '11:30~13:29', centerMin: 750 },
    { idx: 7, label: '미시', range: '13:30~15:29', centerMin: 870 },
    { idx: 8, label: '신시', range: '15:30~17:29', centerMin: 990 },
    { idx: 9, label: '유시', range: '17:30~19:29', centerMin: 1110 },
    { idx: 10, label: '술시', range: '19:30~21:29', centerMin: 1230 },
    { idx: 11, label: '해시', range: '21:30~23:29', centerMin: 1350 }
  ];

  /* =============================================================
     3. 태양황경(절기) 계산 — Meeus 저정밀도 공식 (오차 약 0.01° ≈ 15분)
     ============================================================= */
  var RAD = Math.PI / 180;
  function mod360(x) { return ((x % 360) + 360) % 360; }
  function toJD(ms) { return ms / DAY_MS + 2440587.5; }
  function fromJD(jd) { return (jd - 2440587.5) * DAY_MS; }

  function sunLongitude(jd) {
    var T = (jd - 2451545.0) / 36525.0;
    var L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    var M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    var C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M * RAD)
          + (0.019993 - 0.000101 * T) * Math.sin(2 * M * RAD)
          + 0.000289 * Math.sin(3 * M * RAD);
    var trueLong = L0 + C;
    var omega = 125.04 - 1934.136 * T;
    var lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * RAD);
    return mod360(lambda);
  }

  // 해당 연도에 태양황경이 targetLon(도)을 통과하는 UTC 시각(ms)
  function solarTermUtc(year, targetLon) {
    // 3월 춘분(황경 0°) ≈ 3/20. 황경 L은 그로부터 (L-360)*365.2422/360 일 위치.
    var dEquinox = 79.5; // 3월 20일 근사 (1월 1일 = day 0)
    // 춘분(0°) 기준: 황경 270~360°는 춘분보다 앞선 시기(1~3월), 0~270°는 뒤(3~12월)
    var delta = (targetLon >= 270) ? (targetLon - 360) : targetLon;
    var est = Date.UTC(year, 0, 1) + (dEquinox + delta * 365.2422 / 360) * DAY_MS;
    // ±9일 범위를 0.25일 간격으로 훑어 targetLon 교차 구간을 찾는다.
    var lo = est - 9 * DAY_MS, hi = lo;
    var prev = sunLongitude(toJD(lo));
    var step = 6 * 3600000; // 6시간
    var found = null;
    for (var t = lo + step; t <= est + 9 * DAY_MS; t += step) {
      var cur = sunLongitude(toJD(t));
      // targetLon 을 지났는지: prev < target <= cur (0°/360° 랩 고려)
      var a = mod360(prev - targetLon), b = mod360(cur - targetLon);
      if (a > 180 && b <= 180 && b < 5) { found = [t - step, t]; break; }
      prev = cur;
    }
    if (!found) return null;
    var L = found[0], R = found[1];
    for (var i = 0; i < 40; i++) {
      var mid = (L + R) / 2;
      var d = mod360(sunLongitude(toJD(mid)) - targetLon);
      if (d > 180) L = mid; else R = mid; // 아직 target 이전이면 L을 올린다
    }
    return (L + R) / 2;
  }

  // 12절 경계: 입춘(315°)부터 30° 간격 → 월지(寅부터)
  function monthBranchByLongitude(lambda) {
    var k = Math.floor(mod360(lambda - 315) / 30) % 12;
    return (2 + k) % 12; // 0→寅(2), 1→卯(3), ... , 10→子(0), 11→丑(1)
  }

  /* =============================================================
     4. 사주 계산
     ============================================================= */
  function jdn(y, m, d) {
    var a = Math.floor((14 - m) / 12);
    var yy = y + 4800 - a;
    var mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4)
      - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }
  // 일주 인덱스(0=갑자). 1900-01-31 = 갑진일(40) 기준 → (JDN+49)%60
  function dayPillarIndex(y, m, d) {
    return (jdn(y, m, d) + 49) % 60;
  }

  function tenGod(dayStemIdx, targetStemIdx) {
    var de = STEMS[dayStemIdx].el, te = STEMS[targetStemIdx].el;
    var same = STEMS[dayStemIdx].yang === STEMS[targetStemIdx].yang;
    if (de === te) return same ? '비견' : '겁재';
    if ((de + 1) % 5 === te) return same ? '식신' : '상관'; // 내가 생하는 기운
    if ((te + 1) % 5 === de) return same ? '편인' : '정인'; // 나를 생하는 기운
    if ((de + 2) % 5 === te) return same ? '편재' : '정재'; // 내가 극하는 기운
    return same ? '편관' : '정관';                            // 나를 극하는 기운
  }

  // 지지 관계 (대상: 2027 세운 지지 未=7)
  function branchRelation(b, target) {
    // 六合: 子丑 寅亥 卯戌 辰酉 巳申 午未
    var hap = [[0, 1], [2, 11], [3, 10], [4, 9], [5, 8], [6, 7]];
    // 沖: 子午 丑未 寅申 卯酉 辰戌 巳亥
    var chung = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];
    // 刑(쌍): 丑戌 戌未 丑未 寅巳 巳申 寅申 子卯 + 自刑 辰午酉亥
    var hyung = [[1, 10], [10, 7], [1, 7], [2, 5], [5, 8], [2, 8], [0, 3]];
    function inPair(list) {
      for (var i = 0; i < list.length; i++) {
        if ((list[i][0] === b && list[i][1] === target) || (list[i][1] === b && list[i][0] === target)) return true;
      }
      return false;
    }
    if (inPair(chung)) return '충';
    if (inPair(hyung) || (b === target && (b === 4 || b === 6 || b === 9 || b === 11))) return '형';
    if (inPair(hap)) return '합';
    return null;
  }

  function pillar(stemIdx, branchIdx, label) {
    var s = STEMS[stemIdx], b = BRANCHES[branchIdx];
    return {
      stemIdx: stemIdx, branchIdx: branchIdx,
      stem: s.ch, branch: b.ch, hanja: s.hanja + b.hanja,
      stemEl: s.el, branchEl: b.el,
      label: label || ''
    };
  }

  /**
   * 사주 네 기둥 계산
   * @param {object} inp { y, m, d, cal:'solar'|'lunar'|'lunarLeap', hour: 0..11 | null }
   */
  function calcPillars(inp) {
    var cal = inp.cal || 'solar';
    var solar, lunar;
    if (cal === 'solar') {
      if (!isValidSolar(inp.y, inp.m, inp.d)) return { error: 'INVALID_SOLAR' };
      solar = { y: inp.y, m: inp.m, d: inp.d };
      lunar = solarToLunar(inp.y, inp.m, inp.d);
      if (!lunar) return { error: 'OUT_OF_LUNAR_TABLE' };
    } else {
      var isLeap = cal === 'lunarLeap';
      if (ldata(inp.y) == null) return { error: 'OUT_OF_LUNAR_TABLE' };
      if (isLeap && leapMonth(inp.y) !== inp.m) return { error: 'NO_LEAP_MONTH', leapMonth: leapMonth(inp.y) };
      if (inp.m < 1 || inp.m > 12 || inp.d < 1 || inp.d > monthDays(inp.y, inp.m, isLeap)) {
        return { error: 'INVALID_LUNAR', maxDay: monthDays(inp.y, inp.m, isLeap) };
      }
      solar = lunarToSolar(inp.y, inp.m, inp.d, isLeap);
      if (!solar) return { error: 'OUT_OF_LUNAR_TABLE' };
      lunar = { y: inp.y, m: inp.m, d: inp.d, isLeap: isLeap };
    }

    var hour = (inp.hour === null || inp.hour === undefined || inp.hour === '' || inp.hour < 0) ? null : Number(inp.hour);
    if (hour !== null && (hour < 0 || hour > 11)) hour = null;

    // 대표 시각(한국 표준시 = UTC+9). 시진 중심 시각, 모름이면 낮 12시.
    var centerMin = hour === null ? 720 : HOUR_OPTIONS[hour].centerMin;
    var birthUtc = Date.UTC(solar.y, solar.m - 1, solar.d, 0, centerMin) - 9 * 3600000;

    // 연주 경계: 입춘
    var ipchun = solarTermUtc(solar.y, 315);
    var sajuYear = (ipchun !== null && birthUtc < ipchun) ? solar.y - 1 : solar.y;
    var yStem = (((sajuYear - 4) % 10) + 10) % 10;
    var yBranch = (((sajuYear - 4) % 12) + 12) % 12;

    // 월주: 태양황경으로 월지 결정
    var lambda = sunLongitude(toJD(birthUtc));
    var mBranch = monthBranchByLongitude(lambda);
    var mOffset = (mBranch - 2 + 12) % 12;               // 寅=0
    var mStem = (2 * yStem + 2 + mOffset) % 10;          // 甲己之年丙作首

    // 일주
    var dIdx = dayPillarIndex(solar.y, solar.m, solar.d);
    var dStem = dIdx % 10, dBranch = dIdx % 12;

    // 시주
    var hPillar = null;
    if (hour !== null) {
      var hStem = ((dStem % 5) * 2 + hour) % 10;         // 甲己還加甲(子時 시작)
      hPillar = pillar(hStem, hour, '시주');
    }

    var yearP = pillar(yStem, yBranch, '연주');
    var monthP = pillar(mStem, mBranch, '월주');
    var dayP = pillar(dStem, dBranch, '일주');

    // 오행 개수 (천간·지지 글자 기준)
    var counts = [0, 0, 0, 0, 0];
    function addP(p) { counts[STEMS[p.stemIdx].el]++; counts[BRANCHES[p.branchIdx].el]++; }
    addP(yearP); addP(monthP); addP(dayP);
    if (hPillar) addP(hPillar);

    // 2027 정미년 세운 (丁未: 천간 3=정(火·음), 지지 7=미(土·음))
    var ten = tenGod(dStem, 3);
    // 지지 관계: 일지 → 월지 → 연지 → 시지 순으로 첫 번째 관계
    var rel = null;
    var branchList = [
      { key: 'day', name: '일지', b: dBranch },
      { key: 'month', name: '월지', b: mBranch },
      { key: 'year', name: '연지', b: yBranch }
    ];
    if (hPillar) branchList.push({ key: 'hour', name: '시지', b: hPillar.branchIdx });
    for (var i = 0; i < branchList.length; i++) {
      var r = branchRelation(branchList[i].b, 7);
      if (r) { rel = { type: r, branch: branchList[i].b, where: branchList[i].name, key: branchList[i].key }; break; }
    }

    return {
      ok: true,
      solar: solar, lunar: lunar, hour: hour,
      pillars: { year: yearP, month: monthP, day: dayP, hour: hPillar },
      dayStem: dStem, dayBranch: dBranch,
      counts: counts, totalChars: hPillar ? 8 : 6,
      sajuYear: sajuYear,
      tenGod: ten, relation: rel,
      solarLongitude: lambda
    };
  }

  /* =============================================================
     5. 미니 사주 풀이 문구 생성 (본문 약 220~320자)
     ============================================================= */
  var STEM_TITLE = [
    '타고난 개척가', '부드러운 조율사', '환한 분위기메이커', '다정한 등불', '든든한 산',
    '포근한 밭', '단단한 결단가', '섬세한 감각', '큰 바다 같은 사람', '총명한 지혜'
  ];
  var STEM_NATURE = [
    '곧게 뻗는 나무처럼 주도적이고 막힌 길도 직접 뚫는 개척가예요',
    '유연한 덩굴처럼 상황에 잘 맞추고 사람 사이를 부드럽게 잇는 조율사예요',
    '한낮의 해처럼 밝고 열정 넘쳐 주변 분위기를 환하게 만드는 사람이에요',
    '촛불처럼 따뜻하고 섬세해 가까운 사람을 오래 비추는 사람이에요',
    '높은 산처럼 묵직하고 믿음을 주며 맡은 일을 끝까지 지켜내는 사람이에요',
    '너른 밭처럼 포용력이 커서 주변 사람을 차분히 돌보고 품어 주는 기질이에요',
    '벼린 쇠처럼 결단이 빠르고 옳다고 믿는 선은 끝까지 밀고 나가요',
    '보석처럼 맑고 예민한 감각으로 디테일과 품격을 놓치지 않아요',
    '큰 바다처럼 스케일이 크고 유연해 생각의 폭이 넓은 사람이에요',
    '이슬비처럼 섬세하고 총명해 남모르게 흐름을 읽는 지혜가 있어요'
  ];
  var BRANCH_PHRASE = [
    '일지 자수(水)가 생각을 깊게 하고 추진력을 길게 받쳐 줘요',
    '일지 축토(土)가 묵직한 성실함과 뒷심을 보태 줘요',
    '일지 인목(木)이 새벽처럼 리더십과 시작하는 힘을 보태 줘요',
    '일지 묘목(木)이 봄꽃 같은 매력과 섬세한 표현력을 보태 줘요',
    '일지 진토(土)가 큰 그릇의 포부와 현실 감각을 보태 줘요',
    '일지 사화(火)가 타오르는 열정과 승부욕을 보태 줘요',
    '일지 오화(火)가 한낮의 활력과 표현력을 보태 줘요',
    '일지 미토(土)가 차분한 내공과 끈기를 보태 줘요',
    '일지 신금(金)이 날카로운 직관과 결단력을 보태 줘요',
    '일지 유금(金)이 세련된 미감과 완성도를 보태 줘요',
    '일지 술토(土)가 저녁처럼 신뢰와 책임감을 보태 줘요',
    '일지 해수(水)가 밤바다 같은 감수성과 유연함을 보태 줘요'
  ];
  var TEN_GOD_TEXT = {
    '비견': '2027 정미년(丁未)은 비견의 해예요. 내 힘으로 길을 여는 기운이 강해지고 동료·라이벌과 어깨를 나란히 해요.',
    '겁재': '2027 정미년(丁未)은 겁재의 해예요. 추진력이 오르는 대신 지출과 경쟁도 함께 늘어나요.',
    '식신': '2027 정미년(丁未)은 식신의 해예요. 타고난 재능과 표현이 자연스럽게 흘러나와 일의 길이 넓어져요.',
    '상관': '2027 정미년(丁未)은 상관의 해예요. 표현과 도전이 활발해 내 이름을 알리기 좋은 해예요.',
    '편재': '2027 정미년(丁未)은 편재의 해예요. 밖에서 새로운 기회와 뜻밖의 수입이 들어와요.',
    '정재': '2027 정미년(丁未)은 정재의 해예요. 꾸준히 쌓아 온 몫이 차곡차곡 결실로 돌아와요.',
    '편관': '2027 정미년(丁未)은 편관의 해예요. 책임과 압박이 커지는 대신 벼려지면 단단한 성장이 와요.',
    '정관': '2027 정미년(丁未)은 정관의 해예요. 직장·자격·명예처럼 공적으로 인정받는 자리가 열려요.',
    '편인': '2027 정미년(丁未)은 편인의 해예요. 남다른 공부와 아이디어가 튀어나와 새 길을 열어요.',
    '정인': '2027 정미년(丁未)은 정인의 해예요. 귀인의 도움과 배움이 넉넉해지고 든든한 지원이 따라요.'
  };
  var ELEM_LACK_TEXT = [
    '목 기운이 없어 시작하는 힘이 약할 수 있어요. 2027년 봄(3~4월)엔 새 일을 작게 시작해 보세요.',
    '화 기운이 없어 열정이 쉽게 식을 수 있어요. 2027년 여름(6~7월)엔 표현과 사람 만남을 늘려 보세요.',
    '토 기운이 없어 중심이 흔들리기 쉬워요. 2027년 환절기(4·7·10월)엔 일정과 지출을 촘촘히 챙기세요.',
    '금 기운이 없어 결단과 정리가 늦어지기 쉬워요. 2027년 가을(9~10월)엔 미뤄 둔 일을 끝내 보세요.',
    '수 기운이 없어 쉬어 가는 힘이 부족해요. 2027년 겨울(12~1월)엔 잠과 휴식을 먼저 챙기세요.'
  ];
  var ELEM_EXCESS_TEXT = [
    '목 기운이 넘쳐 고집과 추진이 과해질 수 있어요. 2027년 봄(3~4월)엔 속도를 한 박자 낮춰 보세요.',
    '화 기운이 넘쳐 감정 기복이 커질 수 있어요. 2027년 여름(6~7월)엔 말과 결정을 천천히 해 보세요.',
    '토 기운이 넘쳐 생각이 무거워질 수 있어요. 2027년 환절기(4·7·10월)엔 가볍게 움직여 보세요.',
    '금 기운이 넘쳐 예민함이 커질 수 있어요. 2027년 가을(9~10월)엔 마음을 조금 느슨하게 풀어 보세요.',
    '수 기운이 넘쳐 생각이 많아질 수 있어요. 2027년 겨울(12~1월)엔 정해진 시간에 잠들어 보세요.'
  ];
  var ELEM_OK_TEXT = '오행이 고른 편이라 2027년엔 사계절 모두 무난해요. 환절기(4·7·10월)에만 컨디션을 챙기세요.';
  var REL_TEXT_2027 = {
    '충': '사주에 미(未)와 충하는 지지가 있어요. 큰 변화는 한 박자 쉬어 결정하세요.',
    '형': '사주에 미(未)와 형하는 지지가 있어요. 세부 조율과 말실수를 조심하세요.',
    '합': '사주에 미(未)와 합하는 지지가 있어 귀인과 협력운이 따뜻해요.'
  };
  var DEFAULT_CAUTION = '큰 결정은 한 박자 쉬고 서류와 약속을 한 번 더 확인하세요.';
  var LUCKY = [
    { color: '연두·청록', dir: '동쪽', line: '작게 시작하면 잘 자라요' },
    { color: '주황·붉은색', dir: '남쪽', line: '먼저 웃으면 문이 열려요' },
    { color: '노랑·베이지', dir: '중앙(남서쪽)', line: '천천히 가면 오래 가요' },
    { color: '흰색·은색', dir: '서쪽', line: '정리하면 길이 보여요' },
    { color: '파랑·검정', dir: '북쪽', line: '쉬어야 더 멀리 가요' }
  ];

  function fmtLunar(l) {
    if (!l) return '';
    return l.y + '.' + l.m + '.' + l.d + (l.isLeap ? ' (윤달)' : '');
  }
  function fmtSolar(s) {
    return s.y + '.' + s.m + '.' + s.d;
  }

  function analyze(inp) {
    var name = (inp.name || '').trim() || '손님';
    var gender = inp.gender || '';
    var res = calcPillars(inp);
    if (!res.ok) return res;

    var dStem = res.dayStem, dBranch = res.dayBranch;
    var counts = res.counts;
    var total = res.totalChars;

    // 최소/최대 오행
    var minEl = 0, maxEl = 0;
    for (var e = 1; e < 5; e++) {
      if (counts[e] < counts[minEl]) minEl = e;
      if (counts[e] > counts[maxEl]) maxEl = e;
    }
    // 용신(보완) 방향: 일간 기준 인성 > 식상 > 비겁 > 재성 > 관성 순으로 동점 우선
    var dayEl = STEMS[dStem].el;
    var order = [(dayEl + 4) % 5, (dayEl + 1) % 5, dayEl, (dayEl + 2) % 5, (dayEl + 3) % 5];
    var luckyEl = order[0];
    for (var i = 0; i < order.length; i++) {
      if (counts[order[i]] === counts[minEl]) { luckyEl = order[i]; break; }
    }

    // ① 타고난 기질
    var s1 = STEM_NATURE[dStem] + '. ' + BRANCH_PHRASE[dBranch] + '.';

    // ② 2027 정미년 핵심 흐름
    var s2 = TEN_GOD_TEXT[res.tenGod];
    if (res.relation && res.relation.type === '합') {
      s2 += ' 사주에 오(午)가 있어 미(未)와 합해 인연·협력운이 따뜻해요.';
    } else {
      s2 += ' 토(土) 기운이 더해져 안정과 마무리에 힘이 실려요.';
    }

    // ③ 조심할 시기·포인트
    var s3;
    if (counts[minEl] === 0) s3 = ELEM_LACK_TEXT[minEl];
    else if (counts[maxEl] >= 3) s3 = ELEM_EXCESS_TEXT[maxEl];
    else s3 = ELEM_OK_TEXT;
    if (res.relation && (res.relation.type === '충' || res.relation.type === '형')) {
      s3 += ' ' + REL_TEXT_2027[res.relation.type];
    } else {
      s3 += ' ' + DEFAULT_CAUTION;
    }

    // ④ 올해의 행운 키워드
    var lk = LUCKY[luckyEl];
    var s4 = '색 ' + lk.color + ' · 방향 ' + lk.dir + ' · 한 마디 “' + lk.line + '”';

    var sections = [
      { key: 'temperament', no: '①', title: '타고난 기질', text: s1 },
      { key: 'flow2027', no: '②', title: '2027 정미년 핵심 흐름', text: s2 },
      { key: 'caution', no: '③', title: '조심할 시기·포인트', text: s3 },
      { key: 'lucky', no: '④', title: '올해의 행운 키워드', text: s4 }
    ];
    var fullText = sections.map(function (s) { return s.text; }).join(' ');
    var bodyLen = fullText.replace(/\s/g, '').length;
    var lenWithSpaces = fullText.length;

    var p = res.pillars;
    var tagLine = p.day.stem + p.day.branch + '일주 · ' + STEM_TITLE[dStem];

    var hourObj = res.hour === null ? null : HOUR_OPTIONS[res.hour];
    var dateLine;
    if (res.lunar && (inp.cal === 'lunar' || inp.cal === 'lunarLeap')) {
      dateLine = '음력 ' + fmtLunar(res.lunar) + ' (양력 ' + fmtSolar(res.solar) + ')';
    } else {
      dateLine = '양력 ' + fmtSolar(res.solar) + (res.lunar ? ' (음력 ' + fmtLunar(res.lunar) + ')' : '');
    }
    dateLine += ' · ' + (hourObj ? hourObj.label + ' (' + hourObj.range + ')' : '시간 모름');

    return {
      ok: true,
      name: name, gender: gender,
      solar: res.solar, lunar: res.lunar, hour: res.hour,
      pillars: p,
      pillarSummary: (p.hour ? p.hour.label + ' ' + p.hour.stem + p.hour.branch + ' · ' : '시주 모름 · ')
        + p.day.label + ' ' + p.day.stem + p.day.branch + ' · '
        + p.month.label + ' ' + p.month.stem + p.month.branch + ' · '
        + p.year.label + ' ' + p.year.stem + p.year.branch,
      pillarHanja: [p.hour ? p.hour.hanja : '?', p.day.hanja, p.month.hanja, p.year.hanja].join(' '),
      dayMaster: { stem: STEMS[dStem].ch, hanja: STEMS[dStem].hanja, el: dayEl, elName: ELEM_NAMES[dayEl] },
      counts: counts, totalChars: total,
      tenGod: res.tenGod, relation: res.relation,
      luckyElement: luckyEl,
      tagLine: tagLine,
      dateLine: dateLine,
      sections: sections,
      fullText: fullText,
      textLength: lenWithSpaces,
      textLengthNoSpace: bodyLen
    };
  }

  /* =============================================================
     6. 무료 미니 궁합 (두 사람 사주 비교 · 본문 약 250~330자)
        - 일간: 천간합 / 상생 / 정극·편극 / 같은 기운
        - 일지(배우자궁): 육합 · 삼합 · 충 · 형 · 원진
        - 연지(띠): 삼합 · 육합 · 상충 · 형 · 원진
        - 오행: 한쪽에게 부족한 오행을 상대가 채워 주는 정도
     ============================================================= */
  var GH_YUK = [[0, 1], [2, 11], [3, 10], [4, 9], [5, 8], [6, 7]];
  var GH_SAM = [[8, 0, 4], [11, 3, 7], [2, 6, 10], [5, 9, 1]];
  var GH_CHUNG = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];
  var GH_HYUNG = [[1, 10], [10, 7], [1, 7], [2, 5], [5, 8], [2, 8], [0, 3]];
  var GH_JAHYUNG = [4, 6, 9, 11];
  var GH_WONJIN = [[0, 7], [1, 6], [2, 9], [3, 8], [4, 11], [5, 10]];

  function ghInPairs(list, a, b) {
    for (var i = 0; i < list.length; i++) {
      if ((list[i][0] === a && list[i][1] === b) || (list[i][1] === a && list[i][0] === b)) return true;
    }
    return false;
  }
  function ghBranchPair(b1, b2) {
    if (b1 === b2) return GH_JAHYUNG.indexOf(b1) >= 0 ? '형' : '같음';
    if (ghInPairs(GH_YUK, b1, b2)) return '육합';
    for (var i = 0; i < GH_SAM.length; i++) {
      if (GH_SAM[i].indexOf(b1) >= 0 && GH_SAM[i].indexOf(b2) >= 0) return '삼합';
    }
    if (ghInPairs(GH_CHUNG, b1, b2)) return '충';
    if (ghInPairs(GH_HYUNG, b1, b2)) return '형';
    if (ghInPairs(GH_WONJIN, b1, b2)) return '원진';
    return null;
  }
  function ghStemPair(s1, s2) {
    if (s1 === s2) return '같음';
    if (s1 % 5 === s2 % 5) return '천간합';
    var e1 = STEMS[s1].el, e2 = STEMS[s2].el;
    if (e1 === e2) return '같음';
    if ((e1 + 1) % 5 === e2 || (e2 + 1) % 5 === e1) return '상생';
    return STEMS[s1].yang === STEMS[s2].yang ? '편극' : '정극';
  }
  function ghMinEl(counts) {
    var m = 0;
    for (var e = 1; e < 5; e++) if (counts[e] < counts[m]) m = e;
    return m;
  }
  // 이름 뒤 '님' (이미 '님'으로 끝나면 한 번만) · 조사 받침 처리
  function ghHonor(name) {
    if (!name || name === '나' || name === '상대' || /님$/.test(name)) return name;
    return name + '님';
  }
  function ghJosa(word, withB, noB) {
    var w = String(word), c = w.charCodeAt(w.length - 1) - 0xAC00;
    if (c < 0 || c > 11171) return noB;
    return ((c % 28) !== 0) ? withB : noB;
  }
  var GH_STEM_SCORE = { '천간합': 25, '상생': 22, '정극': 16, '같음': 15, '편극': 10 };
  var GH_DAY_SCORE = { '육합': 25, '삼합': 22, '없음': 15, '같음': 14, '원진': 9, '형': 8, '충': 7 };
  var GH_YEAR_SCORE = { '육합': 15, '삼합': 13, '같음': 10, '없음': 9, '원진': 6, '형': 6, '충': 5 };

  function ghDateLine(res, inp) {
    var hourObj = res.hour === null ? null : HOUR_OPTIONS[res.hour];
    var s;
    if (res.lunar && (inp.cal === 'lunar' || inp.cal === 'lunarLeap')) {
      s = '음력 ' + fmtLunar(res.lunar) + ' (양력 ' + fmtSolar(res.solar) + ')';
    } else {
      s = '양력 ' + fmtSolar(res.solar) + (res.lunar ? ' (음력 ' + fmtLunar(res.lunar) + ')' : '');
    }
    return s + ' · ' + (hourObj ? hourObj.label : '시간 모름');
  }

  function ghPerson(res, name, inp) {
    var p = res.pillars;
    return {
      name: name,
      dayPillar: p.day.stem + p.day.branch + '일주',
      dayMaster: p.day.stem + p.day.branch,
      dayEl: ELEM_NAMES[STEMS[res.dayStem].el],
      yearPillar: p.year.stem + p.year.branch,
      animal: BRANCHES[p.year.branchIdx].animal + '띠',
      pillars: p,
      counts: res.counts,
      totalChars: res.totalChars,
      dateLine: ghDateLine(res, inp),
      pillarHanja: [p.hour ? p.hour.hanja : '?', p.day.hanja, p.month.hanja, p.year.hanja].join(' ')
    };
  }

  function analyzeGunghap(inpA, inpB) {
    var nameA = (inpA.name || '').trim() || '나';
    var nameB = (inpB.name || '').trim() || '상대';
    var a = calcPillars(inpA);
    if (!a.ok) return { ok: false, who: 'a', error: a.error, maxDay: a.maxDay, leapMonth: a.leapMonth };
    var b = calcPillars(inpB);
    if (!b.ok) return { ok: false, who: 'b', error: b.error, maxDay: b.maxDay, leapMonth: b.leapMonth };

    var eA = STEMS[a.dayStem].el, eB = STEMS[b.dayStem].el;
    var nEA = ELEM_NAMES[eA], nEB = ELEM_NAMES[eB];
    var dBranchA = a.pillars.day.branch, dBranchB = b.pillars.day.branch;
    var yBranchA = a.pillars.year.branch, yBranchB = b.pillars.year.branch;
    var stemCat = ghStemPair(a.dayStem, b.dayStem);
    var dayCat = ghBranchPair(a.dayBranch, b.dayBranch) || '없음';
    var yearCat = ghBranchPair(a.pillars.year.branchIdx, b.pillars.year.branchIdx) || '없음';

    // 오행 보완: 상대가 내게 가장 부족한 오행을 얼마나 갖고 있는지
    var mA = ghMinEl(a.counts), mB = ghMinEl(b.counts);
    var needA = a.counts[mA] === 0 ? 1 : a.counts[mA] === 1 ? 0.75 : 0.5;
    var needB = b.counts[mB] === 0 ? 1 : b.counts[mB] === 1 ? 0.75 : 0.5;
    var fillA = Math.min(b.counts[mA], 3) / 3;   // B가 A의 빈 오행을 채우는 정도
    var fillB = Math.min(a.counts[mB], 3) / 3;   // A가 B의 빈 오행을 채우는 정도
    var compA = needA * fillA, compB = needB * fillB;
    var ohangRaw = (compA + compB) / 2 * 35;

    var raw = GH_STEM_SCORE[stemCat] + GH_DAY_SCORE[dayCat] + GH_YEAR_SCORE[yearCat] + ohangRaw;
    var score = Math.round(Math.min(98, Math.max(55, raw * 0.6 + 42)));
    var keyword;
    if (score >= 88) keyword = '천생연분';
    else if (score >= 78) keyword = '찰떡궁합';
    else if (score >= 68) keyword = '서로를 채우는 인연';
    else if (score >= 58) keyword = '알수록 깊어지는 사이';
    else keyword = '다름이 매력인 사이';

    var hA = ghHonor(nameA), hB = ghHonor(nameB);
    var tA = nameA === '나' ? '나는' : nameA === '상대' ? '상대는' : hA + ghJosa(hA, '은', '는');
    var tB = nameB === '나' ? '나는' : nameB === '상대' ? '상대는' : hB + ghJosa(hB, '은', '는');
    var subA = nameA === '나' ? '내가' : hA + ghJosa(hA, '이', '가');
    var subB = nameB === '나' ? '내가' : hB + ghJosa(hB, '이', '가');
    var ePair = nEA + '·' + nEB + ghJosa(nEB, '으로', '로');

    // ① 궁합 점수 · 키워드
    var stemLine;
    if (stemCat === '천간합') stemLine = '일간이 서로 합(천간합)해 첫눈에 끌리는 인연이에요.';
    else if (stemCat === '상생') {
      if ((eA + 1) % 5 === eB) stemLine = hA + '의 ' + nEA + ' 기운이 ' + hB + '의 ' + nEB + ' 기운을 살려 주는 상생이에요.';
      else stemLine = hB + '의 ' + nEB + ' 기운이 ' + hA + '의 ' + nEA + ' 기운을 살려 주는 상생이에요.';
    }
    else if (stemCat === '정극') stemLine = '일간이 ' + ePair + ' 서로 다스리되 음양이 달라 자극과 설렘이 함께 있어요.';
    else if (stemCat === '편극') stemLine = '일간이 ' + ePair + ' 서로 밀어내는 힘이 있어 끌림과 부딪힘이 모두 강해요.';
    else stemLine = '일간이 같은 ' + nEA + ' 기운이라 결이 비슷해 편하게 통하는 사이예요.';
    var s1 = '두 사람의 궁합은 ' + score + '점, 키워드는 “' + keyword + '”예요. '
      + tA + ' ' + a.pillars.day.stem + dBranchA + '일주, ' + tB + ' ' + b.pillars.day.stem + dBranchB + '일주로, ' + stemLine;

    // ② 잘 맞는 포인트 (최대 2가지)
    var good = [];
    if (dayCat === '육합') good.push('일지(배우자궁) ' + dBranchA + dBranchB + '가 육합을 이뤄 가정 자리의 호흡이 잘 맞아요.');
    else if (dayCat === '삼합') good.push('일지가 ' + dBranchA + dBranchB + ' 삼합을 이뤄 같은 목표를 볼 때 힘이 배로 나요.');
    if (yearCat === '육합') good.push('띠(연지)도 ' + yBranchA + yBranchB + ' 육합이라 처음 만나도 오래 아는 사이처럼 편해요.');
    else if (yearCat === '삼합') good.push('띠(연지)도 ' + yBranchA + yBranchB + ' 삼합이라 함께 계획하면 일이 술술 풀려요.');
    if (fillA >= 0.34 && fillB >= 0.34) good.push(subB + ' ' + hA + '에게 부족한 ' + ELEM_NAMES[mA] + ' 기운을, ' + subA + ' ' + hB + '에게 부족한 ' + ELEM_NAMES[mB] + ' 기운을 채워 줘요.');
    else if (fillA >= 0.34) good.push(subB + ' ' + hA + '에게 부족한 ' + ELEM_NAMES[mA] + ' 기운을 채워 줘요.');
    else if (fillB >= 0.34) good.push(subA + ' ' + hB + '에게 부족한 ' + ELEM_NAMES[mB] + ' 기운을 채워 줘요.');
    if (stemCat === '천간합') good.push('일간이 천간합이라 말이 잘 통하고 함께 있으면 마음이 놓여요.');
    else if (stemCat === '상생') good.push('일간의 ' + nEA + '·' + nEB + ' 기운이 서로를 살려 주는 상생이라 대화가 잘 통해요.');
    if (good.length === 0) good.push('서로 다른 기운이 좋은 자극이 돼 새로운 것을 함께 즐기는 점이 잘 맞아요.');
    if (good.length === 1) good.push('함께 있을 때 서로의 장점이 잘 보여요.');
    var s2 = good[0] + ' ' + good[1];

    // ③ 부딪히기 쉬운 순간
    var bad = [];
    if (dayCat === '충') bad.push('일지가 ' + dBranchA + dBranchB + '로 충(沖)해 바쁜 시기에 서운함이 쌓이기 쉬워요.');
    else if (dayCat === '형') {
      if (dBranchA === dBranchB) bad.push('일지가 둘 다 ' + dBranchA + ghJosa(dBranchA, '이라', '라') + ' 자형(刑)이라 사소한 말투가 서운함으로 번지기 쉬워요.');
      else bad.push('일지가 ' + dBranchA + dBranchB + ghJosa(dBranchB, '으로', '로') + ' 형(刑)해 사소한 말투가 서운함으로 번지기 쉬워요.');
    }
    else if (dayCat === '원진') bad.push('일지에 ' + dBranchA + dBranchB + ' 원진이 있어 마음과 달리 표현이 차갑게 들리기 쉬워요.');
    if (yearCat === '충') bad.push('띠(연지)가 ' + yBranchA + yBranchB + '로 상충해 생활 리듬과 고집이 부딪히기 쉬워요.');
    else if (yearCat === '형') {
      if (yBranchA === yBranchB) bad.push('띠(연지)가 같은 ' + yBranchA + ghJosa(yBranchA, '이라', '라') + ' 자형(刑)에 해당해 고집이 겹치기 쉬워요.');
      else bad.push('띠(연지)가 ' + yBranchA + yBranchB + ghJosa(yBranchB, '으로', '로') + ' 형(刑)해 생활 리듬이 부딪히기 쉬워요.');
    }
    else if (yearCat === '원진') bad.push('띠(연지)에 ' + yBranchA + yBranchB + ' 원진이 있어 서운한 마음이 쌓이기 쉬워요.');
    if (stemCat === '편극') bad.push('일간이 ' + ePair + ' 서로 밀어내 결정을 내릴 때 고집이 부딪히기 쉬워요.');
    if (dayCat === '같음' && yearCat === '같음') bad.push('일지와 띠가 모두 같아 서로 너무 닮은 고집이 부딪히기 쉬워요.');
    var s3;
    if (bad.length) {
      s3 = bad[0] + ' ' + (dayCat === '충' ? '중요한 이야기는 시간을 정해 두고 천천히 꺼내 주세요.' : '한 박자 쉬었다가 부드럽게 말해 주세요.');
    } else {
      s3 = '기운이 서로 무난해 크게 부딪힐 일은 적지만, 바쁠 때 연락이 뜸해지면 서운함이 생기기 쉬워요.';
    }

    // ④ 오래 가는 한 줄 팁
    var bumpy = (dayCat === '충' || dayCat === '형' || dayCat === '원진' || yearCat === '충' || yearCat === '형' || yearCat === '원진' || stemCat === '편극');
    var s4;
    if (bumpy) s4 = '서운한 일은 “나는 이렇게 느꼈어”로 말하고, 일주일에 한 번은 둘이 산책해 보세요.';
    else if (stemCat === '천간합' || stemCat === '상생' || dayCat === '육합' || dayCat === '삼합') s4 = '고마움을 하루 한 번 말로 표현하고, 함께 새로 시작하는 일을 하나씩 늘려 가 보세요.';
    else s4 = '서로 다른 점을 장점으로 바꿔 주는 말을 아끼지 말고, 한 달에 한 번 둘만의 시간을 만들어 보세요.';
    var colorTxt = LUCKY[mA].color === LUCKY[mB].color ? LUCKY[mA].color : LUCKY[mA].color + '·' + LUCKY[mB].color;
    s4 += ' 함께 쓰면 좋은 색은 ' + colorTxt + '이에요.';

    var sections = [
      { key: 'score', no: '①', title: '궁합 점수 · 키워드', text: s1 },
      { key: 'good', no: '②', title: '잘 맞는 포인트', text: s2 },
      { key: 'caution', no: '③', title: '부딪히기 쉬운 순간', text: s3 },
      { key: 'tip', no: '④', title: '오래 가는 한 줄 팁', text: s4 }
    ];
    var fullText = sections.map(function (s) { return s.text; }).join(' ');

    var stemLabel = stemCat === '같음' ? '같은 기운' : stemCat;
    var dayLabel = dayCat === '없음' ? '무난' : dayCat === '같음' ? '같은 자리' : dayCat;
    var yearLabel = yearCat === '없음' ? '무난' : yearCat === '같음' ? '같은 띠' : yearCat === '충' ? '상충' : yearCat;
    var compAvg = (compA + compB) / 2;
    var ohangLabel = compAvg >= 0.5 ? '서로 보완' : (compA >= 0.34 || compB >= 0.34) ? '한쪽 보완' : '비슷';
    var metrics = [
      { key: 'stem', label: '일간', value: stemLabel },
      { key: 'day', label: '일지', value: dayLabel },
      { key: 'year', label: '띠', value: yearLabel },
      { key: 'ohang', label: '오행', value: ohangLabel }
    ];

    return {
      ok: true,
      score: score, keyword: keyword,
      personA: ghPerson(a, nameA, inpA),
      personB: ghPerson(b, nameB, inpB),
      metrics: metrics,
      relation: { stem: stemCat, day: dayCat, year: yearCat, fillA: fillA, fillB: fillB, gapA: ELEM_NAMES[mA], gapB: ELEM_NAMES[mB] },
      sections: sections,
      fullText: fullText,
      textLength: fullText.length,
      textLengthNoSpace: fullText.replace(/\s/g, '').length
    };
  }

  return {
    ELEM_NAMES: ELEM_NAMES,
    ELEM_HANJA: ELEM_HANJA,
    STEMS: STEMS,
    BRANCHES: BRANCHES,
    HOUR_OPTIONS: HOUR_OPTIONS,
    LUNAR_BASE: LUNAR_BASE,
    LUNAR_END: LUNAR_END,
    leapMonth: leapMonth,
    monthDays: monthDays,
    lunarToSolar: lunarToSolar,
    solarToLunar: solarToLunar,
    isValidSolar: isValidSolar,
    sunLongitude: sunLongitude,
    solarTermUtc: solarTermUtc,
    jdn: jdn,
    dayPillarIndex: dayPillarIndex,
    tenGod: tenGod,
    branchRelation: branchRelation,
    calcPillars: calcPillars,
    analyze: analyze,
    ghStemPair: ghStemPair,
    ghBranchPair: ghBranchPair,
    analyzeGunghap: analyzeGunghap
  };
});
