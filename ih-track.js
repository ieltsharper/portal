/* IELTS Harper – how a practice page was done, and the teacher's look back at it.
   Loaded by the page's own script (reading.js / exam.js / test.js) or by ih-practice.js, which
   hands over window.IHPage:
     { url, title, data: {questions: [{id, ns, kind, group}], total}, review,
       call(action, payload, keepalive), who(), storedName(), signedIn(),
       values(), value(q), points(q), show(values, record) }
   For pages not built like the Reading ones, IHPage may also give (all optional):
     groups() → [{key, from, to, type, label}], groupOf(element) → key, idOf(element) → question id,
     label(q), controls(q), lockButtons, noteFor(q, p), busy() (audio playing),
     stateKey() (one record per exercise), ownsScope(scope), whereOf(root, scope) (highlights),
     paused() (no time counted: a test not started yet or already sent),
     ownWork(id) → a student's own record, for pages where they may look back (mock tests).
   While the student works it keeps, in this browser: the time the page was in use (given to the
   question group being worked on), every answer given to a question, the times the page was left
   and when the answers were shown. "Check answers" sends one record to the portal.
   With ?review=<id> (a teacher, or the student where the page allows it) it puts that record back on
   the page and saves nothing.
   No libraries. The only network requests go through IHPage.call. */
(function () {
  'use strict';

  var page = window.IHPage;
  if (!page || !page.data) return;
  // Read each time: a page with many exercises changes it.
  function data() {
    return page.data;
  }
  // "Questions 27–31" → { key: "27-31", from: 27, to: 31 }
  function range(section) {
    var h = section.querySelector('h2');
    var n = ((h && h.textContent) || '').match(/\d+/g) || [];
    var from = +(n[0] || 0);
    var to = +(n[n.length - 1] || 0);
    return { key: from === to ? String(from) : from + '-' + to, from: from, to: to };
  }
  // The question type, from the answer choices, then the group's instructions, then its layout.
  function typeOf(section) {
    var has = function (selector) {
      return !!section.querySelector(selector);
    };
    if (has('input[value="TRUE"]')) return 'tfng';
    if (has('input[value="YES"]')) return 'ynng';
    var el = section.querySelector('.instr') || section;
    var t = el.textContent.replace(/\s+/g, ' ').toLowerCase();
    if (/correct heading|suitable heading|list of headings/.test(t)) return 'headings';
    if (
      /which (paragraph|section)s? (contains?|mentions?|has|have|includes?|states?|concentrates?)|paragraphs? state the following/.test(
        t,
      )
    )
      return 'information';
    if (/correct ending|list of endings/.test(t)) return 'endings';
    // ("Choose four answers from the box" with a list for each question is matching.)
    if (
      has('input[type="checkbox"]') ||
      (!has('select') && /(choose|which) (two|three|four)\b(?! words)/.test(t))
    )
      return 'multi';
    if (/label the (map|plan)\b/.test(t) || (/\bmap\b/.test(t) && has('img') && has('select')))
      return 'map';
    if (/complete (the|each|these)|fill in|label the/.test(t)) return 'completion';
    if (
      /look at the following|match (each|the)|classify|to match with|list of (people|researchers|scientists|experts)/.test(
        t,
      )
    )
      return 'features';
    if (/choose the (correct|appropriate|best) (letter|answer|title)/.test(t) && has('.mcq'))
      return 'mcq';
    if (/answer the/.test(t)) return 'short';
    if (has('.gap')) return 'completion';
    if (has('.mcq')) return 'mcq';
    if (has('.match, select')) return 'features';
    if (has('.short, input[type="text"]')) return 'short';
    return 'other';
  }

  function groups() {
    if (page.groups) return page.groups();
    return Array.prototype.map.call(document.querySelectorAll('section.q-group'), function (s) {
      var r = range(s);
      return { key: r.key, from: r.from, to: r.to, type: typeOf(s) };
    });
  }
  function inGroup(q, g) {
    return q.group ? q.group === g.key : q.ns[0] >= g.from && q.ns[0] <= g.to;
  }

  // "7", "27-28" for a "choose two", or what the page calls the question.
  function labelOf(q) {
    if (page.label) return page.label(q);
    return q.ns.length > 1 ? q.ns[0] + '-' + q.ns[q.ns.length - 1] : String(q.ns[0]);
  }
  function idOf(el) {
    if (!el || !el.getAttribute) return '';
    return (page.idOf ? page.idOf(el) : el.getAttribute('data-q')) || '';
  }
  function say(q, v) {
    if (Array.isArray(v)) {
      var parts = v.map(function (x) {
        return String(x).trim();
      });
      return parts.some(Boolean) ? parts.join(q.kind === 'pair' ? ' / ' : ', ') : '';
    }
    return String(v).trim();
  }

  // ---- Looking back ----
  if (page.review) return review(page.review);

  function review(id) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/portal/ih-track.css';
    document.head.appendChild(css);
    var box = document.createElement('aside');
    box.className = 'ih-review';
    box.setAttribute('aria-label', 'Xem lại bài làm');
    document.body.appendChild(box);
    function line(tag, text, cls) {
      var el = document.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      box.appendChild(el);
      return el;
    }
    // Nothing on the page can be changed or cleared while looking back.
    function lock() {
      data().questions.forEach(function (q) {
        var controls = page.controls
          ? page.controls(q)
          : document.querySelectorAll('[data-q="' + q.id + '"]');
        Array.prototype.forEach.call(controls, function (e) {
          e.disabled = true;
        });
      });
      (page.lockButtons || ['check-btn', 'show-btn', 'reset-btn', 'timer-btn']).forEach(
        function (b) {
          var el = document.getElementById(b);
          if (el) el.disabled = true;
        },
      );
    }
    function noteFor(q, p) {
      if (page.noteFor) return page.noteFor(q, p);
      var fb = document.getElementById('fb-' + q.id);
      if (fb) fb.insertBefore(p, fb.firstChild);
    }
    lock();
    line('p', 'Đang tải bài làm…');
    var record = page.call('submission.get', { id: id });
    if (page.ownWork) {
      record = record.catch(function (e) {
        if (e.code !== 'unauthorized' && e.code !== 'forbidden') throw e;
        // Not a teacher: the student's own record, if the results are open.
        return page.ownWork(id).catch(function (mine) {
          if (!page.storedName() && !page.signedIn()) throw e;
          mine.mine = true;
          throw mine;
        });
      });
    }
    record
      .then(function (r) {
        box.textContent = '';
        page.show(r.values || {}, r);
        lock();
        var d = r.detail || {};
        if (window.IHAnnotate && window.IHAnnotate.show) window.IHAnnotate.show(d.highlights || []);
        var steps = {};
        (d.history || []).forEach(function (h) {
          steps[h.n] = h.steps;
        });
        data().questions.forEach(function (q) {
          var list = steps[labelOf(q)];
          if (!list || list.length < 2) return;
          var p = document.createElement('p');
          p.className = 'ih-changes';
          p.textContent =
            'Đổi đáp án ' +
            (list.length - 1) +
            ' lần: ' +
            list
              .map(function (s) {
                return (s[1] || '(bỏ trống)') + ' (' + clock(s[0]) + ')';
              })
              .join(' → ');
          noteFor(q, p);
        });
        var head = line('div', '', 'ih-review-head');
        var name = document.createElement('strong');
        name.textContent = r.name;
        head.appendChild(name);
        var hide = document.createElement('button');
        hide.type = 'button';
        hide.textContent = 'Thu gọn';
        hide.addEventListener('click', function () {
          var small = box.classList.toggle('small');
          hide.textContent = small ? 'Mở' : 'Thu gọn';
        });
        head.appendChild(hide);
        line('p', 'Nộp lúc ' + new Date(r.updatedAt).toLocaleString('vi-VN'));
        line(
          'p',
          'Điểm: ' +
            r.correct +
            '/' +
            r.total +
            (r.checks > 1
              ? ' (lần đầu ' + r.firstCorrect + '/' + r.total + ', bấm Check ' + r.checks + ' lần)'
              : ''),
        );
        line(
          'p',
          'Thời gian làm: ' +
            clock(r.activeSec) +
            (d.away ? ' · rời trang ' + d.away + ' lần (' + clock(d.awaySec) + ')' : ''),
        );
        line('p', 'Chỉ để xem: không lưu gì. Lần đổi đáp án hiện dưới từng câu.', 'ih-review-note');
      })
      .catch(function (e) {
        box.textContent = '';
        var needsLogin = !e.mine && (e.code === 'unauthorized' || e.code === 'forbidden');
        line(
          'p',
          needsLogin
            ? 'Hãy đăng nhập portal bằng tài khoản giáo viên rồi tải lại trang.'
            : 'Không tải được bài làm: ' + e.message,
        );
      });
  }

  function clock(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  // ---- Recording ----
  var KEY = 'ih-track:' + location.pathname;
  var IDLE = 3 * 60 * 1000; // no mouse, key or scroll for this long: not counted
  var DETAIL_MAX = 29000;

  function newId() {
    var bytes = new Uint8Array(20);
    window.crypto.getRandomValues(bytes);
    return Array.prototype.map
      .call(bytes, function (b) {
        return (b % 36).toString(36);
      })
      .join('');
  }
  function fresh() {
    return {
      attempt: newId(),
      who: '',
      activeMs: 0,
      introMs: 0,
      groupMs: {},
      current: '',
      history: {},
      away: 0,
      awayMs: 0,
      checks: [],
      shown: null,
      done: false, // answers checked and not changed since: looking at feedback is not counted
      touched: false,
    };
  }
  // One record per page, or per exercise on a page with many. Records waiting to be sent are kept
  // under the page itself.
  function read(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') || {};
    } catch {
      return {}; // storage blocked or full: carry on without it
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // storage blocked or full: carry on without it
    }
  }
  function partKey() {
    return page.stateKey ? String(page.stateKey()) : '';
  }
  function slot(k) {
    return k ? KEY + '#' + k : KEY;
  }
  var part = partKey();
  var state = read(slot(part)).state || fresh();
  var waiting = read(KEY).unsent;
  var queue = waiting ? [].concat(waiting) : [];
  function keep() {
    if (part) write(slot(part), { state: state });
    var box = part ? read(KEY) : { state: state };
    box.unsent = queue;
    write(KEY, box);
  }
  // Another exercise is on the screen now: put this one away and take up that one.
  function sync() {
    var k = partKey();
    if (k === part) return;
    keep();
    part = k;
    state = read(slot(k)).state || fresh();
    hover = '';
  }

  function whoKey() {
    var w = page.who();
    return w ? (w.signedIn ? 'account:' : 'name:') + w.name.toLowerCase() : '';
  }
  // Another person on this device (or another name): their record starts afresh.
  function checkWho() {
    var k = whoKey();
    if (!k) return;
    if (state.who && state.who !== k) state = fresh();
    state.who = k;
  }
  function seconds() {
    return Math.round(state.activeMs / 1000);
  }

  function record(q) {
    var v = say(q, page.value(q));
    var list = state.history[q.id];
    if (!list) {
      if (!v) return false;
      list = state.history[q.id] = [];
    }
    if (list.length && list[list.length - 1][1] === v) return false;
    list.push([seconds(), v.slice(0, 80)]);
    // Keep the first answer and the latest ones.
    if (list.length > 12) list.splice(1, list.length - 12);
    return true;
  }
  function byId(id) {
    var list = data().questions;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  var lastInput = Date.now();
  var lastTick = Date.now();
  var hover = '';
  var awaySince = null;

  function here() {
    return !document.hidden && document.hasFocus();
  }
  function tick() {
    var now = Date.now();
    var step = Math.min(now - lastTick, 2000);
    lastTick = now;
    sync();
    checkWho();
    if (state.done || !here() || (page.paused && page.paused())) return;
    if (now - lastInput > IDLE && !(page.busy && page.busy())) return;
    state.activeMs += step;
    var g = hover || state.current;
    if (g) state.groupMs[g] = (state.groupMs[g] || 0) + step;
    else state.introMs += step;
    if (Math.floor(state.activeMs / 1000) % 5 === 0) keep();
  }
  setInterval(tick, 1000);

  function presence() {
    sync();
    if (!here()) {
      if (awaySince === null) awaySince = Date.now();
      return;
    }
    if (awaySince === null) return;
    var gone = Date.now() - awaySince;
    awaySince = null;
    lastInput = Date.now();
    lastTick = Date.now();
    if (state.touched && !state.done && gone > 3000) {
      state.away++;
      state.awayMs += Math.min(gone, 10 * 60 * 1000);
      keep();
    }
  }
  window.addEventListener('blur', presence);
  window.addEventListener('focus', presence);
  document.addEventListener('visibilitychange', function () {
    presence();
    if (document.hidden) {
      keep();
      send(true);
    }
  });
  window.addEventListener('pagehide', function () {
    keep();
  });

  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(
    function (type) {
      window.addEventListener(
        type,
        function () {
          lastInput = Date.now();
        },
        { capture: true, passive: true },
      );
    },
  );
  function groupOf(e) {
    if (page.groupOf) return (e.target && page.groupOf(e.target)) || '';
    var s = e.target && e.target.closest ? e.target.closest('section.q-group') : null;
    return s ? range(s).key : '';
  }
  document.addEventListener(
    'pointermove',
    function (e) {
      hover = groupOf(e);
    },
    { passive: true },
  );
  function work(e) {
    sync();
    var g = groupOf(e);
    if (!g) return;
    state.current = g;
    state.touched = true;
  }
  document.addEventListener('pointerdown', work);
  document.addEventListener('focusin', work);
  document.addEventListener('input', function (e) {
    if (idOf(e.target)) {
      work(e);
      state.done = false;
    }
  });
  function changed(id) {
    sync();
    var q = byId(id);
    if (!q) return;
    checkWho();
    state.done = false;
    state.touched = true;
    record(q);
    keep();
  }
  document.addEventListener('change', function (e) {
    var id = idOf(e.target);
    if (!id || !byId(id)) return;
    work(e);
    changed(id);
  });

  // ---- Sending ----
  function highlights() {
    var saved = read('ih-annot:' + location.pathname);
    if (!saved.scopes) return [];
    var areas = document.querySelectorAll('article.passage, section.q-group, details.transcript');
    function place(root, scope) {
      if (page.whereOf) return page.whereOf(root, scope);
      var area = areas[root];
      if (area && area.matches('details.transcript')) return 'Tapescript';
      return area && area.matches('section.q-group') ? range(area).key : 'passage';
    }
    var out = [];
    Object.keys(saved.scopes).forEach(function (scope) {
      if (page.ownsScope && !page.ownsScope(scope)) return;
      var root = +scope.split(':')[0];
      var where = place(root, scope);
      Object.keys(saved.scopes[scope]).forEach(function (id) {
        var a = saved.scopes[scope][id];
        out.push({
          where: where,
          text: String(a.text || '').slice(0, 300),
          note: String(a.note || '').slice(0, 300),
          color: a.color || '',
          root: root,
          scope: scope,
          a: a.a,
          b: a.b,
        });
      });
    });
    return out
      .sort(function (x, y) {
        return x.root - y.root || x.a - y.a;
      })
      .slice(0, 100);
  }
  function detail() {
    var d = {
      groups: groups().map(function (g) {
        var correct = 0;
        var total = 0;
        data().questions.forEach(function (q) {
          if (inGroup(q, g)) {
            correct += page.points ? page.points(q) : 0;
            total += q.ns.length;
          }
        });
        var out = {
          from: g.from,
          to: g.to,
          type: g.type,
          sec: Math.round((state.groupMs[g.key] || 0) / 1000),
          correct: correct,
          total: total,
        };
        if (g.label) out.label = g.label;
        return out;
      }),
      history: data()
        .questions.filter(function (q) {
          return state.history[q.id];
        })
        .map(function (q) {
          return { n: labelOf(q), steps: state.history[q.id] };
        }),
      highlights: highlights(),
      checks: state.checks,
      away: state.away,
      awaySec: Math.round(state.awayMs / 1000),
      intro: Math.round(state.introMs / 1000),
      shown: state.shown,
    };
    var json = JSON.stringify(d);
    while (json.length > DETAIL_MAX && (d.highlights.length || d.history.length)) {
      if (d.highlights.length) d.highlights.pop();
      else d.history.pop();
      json = JSON.stringify(d);
    }
    return json;
  }

  var sending = false;
  var tries = 0;
  function drop(p) {
    var i = queue.indexOf(p);
    if (i >= 0) queue.splice(i, 1);
  }
  function send(keepalive) {
    if (!queue.length || sending) return;
    var p = queue[0];
    sending = true;
    function after() {
      sending = false;
      keep();
    }
    page.call('submission.save', p, !!keepalive).then(
      function () {
        drop(p);
        tries = 0;
        after();
        send(false);
      },
      function (e) {
        // No connection or a busy server: try again. A refused record is dropped.
        var again =
          !e.code || e.code === 'rate_limited' || e.code === 'server_error' || e.code === 'busy';
        if (!again) drop(p);
        after();
        if (!again) send(false);
        else if (++tries <= 5) setTimeout(send, 20000);
      },
    );
  }

  document.addEventListener('ih:check', function (e) {
    sync();
    checkWho();
    data().questions.forEach(record);
    var score = e.detail.score;
    // the same go marked again (the key shown, an answer accepted) is not another check
    var again = Boolean(e.detail.again && state.checks.length);
    if (again) state.checks[state.checks.length - 1][1] = score;
    else state.checks.push([seconds(), score]);
    if (state.checks.length > 20) state.checks.splice(1, 1);
    state.done = true;
    var p = {
      url: page.url,
      title: page.title.slice(0, 200),
      attempt: state.attempt,
      values: JSON.stringify(page.values()),
      correct: score,
      total: data().total,
      activeSec: Math.min(86400, seconds()),
      detail: detail(),
    };
    var w = page.who();
    if (w && !w.signedIn) p.name = w.name;
    else if (!w && !page.signedIn()) p.name = page.storedName();
    // A later check of the same go replaces one still waiting.
    var waiting = queue.filter(function (x) {
      return x.attempt === p.attempt;
    })[0];
    if (again && (!waiting || waiting.again)) p.again = true;
    queue = queue.filter(function (x) {
      return x.attempt !== p.attempt;
    });
    queue.push(p);
    if (queue.length > 10) queue.shift();
    tries = 0;
    keep();
    send(false);
  });
  // "Show answers" before the first check is worth knowing.
  document.addEventListener('ih:show', function () {
    sync();
    if (!state.checks.length && state.shown === null) {
      state.shown = seconds();
      keep();
    }
  });
  // "Clear answers": the next go is a new record.
  document.addEventListener('ih:reset', function () {
    sync();
    var who = state.who;
    state = fresh();
    state.who = who;
    keep();
  });

  // For pages that answer by clicking or dragging, and for the mock tests, which hand the record
  // over with the answers instead of at "Check answers".
  window.IHTrack = {
    changed: changed,
    // Has the exercise on the screen been checked since it was last cleared?
    checked: function () {
      sync();
      checkWho();
      return state.checks.length > 0;
    },
    collect: function () {
      sync();
      checkWho();
      data().questions.forEach(record);
      keep();
      return { attempt: state.attempt, activeSec: Math.min(86400, seconds()), detail: detail() };
    },
  };

  send(false); // left over from last time

  // Saving new words after the exercise. A mock test has it on its answers page only (ih-redo.js).
  if (!page.test) {
    var words = document.createElement('script');
    words.src = '/portal/ih-words.js';
    document.head.appendChild(words);
  }
})();
