/* IELTS Harper – lets ih-track.js record how a mock test was done (time, answers changed, highlights).
   The test page's script (mock.js) sets window.IHMock and loads this file:
     { review, name(), token(), api, total, answers(), active(), playing(), show(values), ready() }
   Nothing is sent from here while the student works: mock.js hands the record over together with the
   answers. With ?review=<id> the answers are put back on the page, marked by the portal: for a teacher,
   or for the student who did it once the results are open. ?review=redo and ?review=answers (with
   &part=N) are a student's own look at one part, done by ih-redo.js. ?review=preview is the teacher's
   preview of the test itself. */
(function () {
  'use strict';

  var mock = window.IHMock;
  if (!mock) return;

  // The site's folder says which test it is.
  var test = (function () {
    var n = /\/IELTS-11-MOCK-TEST-(\d+)\//.exec(location.pathname);
    if (n) return 'ielts11-mock-' + n[1];
    var m = /\/IELTS-8-Preparation-Mock-Test(-2)?\//.exec(location.pathname);
    return m ? 'ielts8-prep-mock' + (m[1] || '') : '';
  })();

  // ---- The questions on the page ----
  var questions = [];
  var seen = {};
  Array.prototype.forEach.call(
    document.querySelectorAll('#qpane [data-q], #qpane [data-multi]'),
    function (el) {
      var id = el.getAttribute('data-q') || el.getAttribute('data-multi');
      if (seen[id]) return;
      seen[id] = true;
      var r = id.split('-');
      var ns = [];
      for (var n = +r[0]; n <= +(r[1] || r[0]); n++) ns.push(n);
      questions.push({ id: id, ns: ns, kind: r.length > 1 ? 'multi' : 'one' });
    },
  );
  questions.sort(function (x, y) {
    return x.ns[0] - y.ns[0];
  });

  function item(n) {
    return document.getElementById('item-q' + n);
  }

  // The portal's marking, under each question (the page itself has no answer key).
  // A "choose TWO" question has two numbers and gets one line.
  function showMarks(marks) {
    var byNumber = {};
    marks.forEach(function (m) {
      byNumber[m.q] = m;
    });
    questions.forEach(function (q) {
      var at = item(q.ns[0]);
      var mine = q.ns
        .map(function (n) {
          return byNumber[n];
        })
        .filter(Boolean);
      if (!at || !mine.length) return;
      var got = mine.filter(function (m) {
        return m.ok;
      }).length;
      var all = got === mine.length;
      var head = 'Câu ' + q.id.replace('-', '–');
      var verdict = q.ns.length > 1 ? ': đúng ' + got + '/' + mine.length : ': sai ✗';
      var tag = document.createElement('span');
      tag.className = 'ih-mark ' + (all ? 'right' : 'wrong');
      tag.textContent = head + (all ? ': đúng ✓' : verdict + ' · đáp án: ' + mine[0].right);
      at.appendChild(tag);
    });
  }

  window.IHPage = {
    test: test,
    url: 'https://ieltsharper.github.io' + location.pathname.replace(/\.html$/, ''),
    title: document.title,
    data: { questions: questions, total: mock.total },
    review: mock.review,
    call: function (action, payload, keepalive) {
      return fetch(mock.api, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        redirect: 'follow',
        credentials: 'omit',
        keepalive: !!keepalive,
        body: JSON.stringify({ action: action, token: mock.token(), payload: payload }),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (env) {
          if (env.ok) return env.data;
          var e = new Error(env.error && env.error.message);
          e.code = env.error && env.error.code;
          throw e;
        });
    },
    // A student looking back at their own part (the teacher uses submission.get).
    ownWork: function (id) {
      return window.IHPage.call('mocktest.work', { test: test, name: mock.name(), ids: [id] }).then(
        function (data) {
          var part = data.parts.filter(function (x) {
            return x.id === id;
          })[0];
          if (!part) throw new Error('không có bài làm này trên tài khoản hoặc máy của bạn.');
          return part;
        },
      );
    },
    who: function () {
      return { name: mock.name(), signedIn: !!mock.token() };
    },
    storedName: mock.name,
    signedIn: function () {
      return !!mock.token();
    },
    values: mock.answers,
    value: function (q) {
      var given = mock.answers();
      if (q.ns.length === 1) return given[q.id] || '';
      return q.ns.map(function (n) {
        return given[n] || '';
      });
    },
    points: function () {
      return 0; // counted by the portal
    },
    idOf: function (el) {
      return el.getAttribute('data-q') || el.getAttribute('data-multi') || '';
    },
    controls: function (q) {
      var attr = q.kind === 'multi' ? 'data-multi' : 'data-q';
      return document.querySelectorAll('#qpane [' + attr + '="' + q.id + '"]');
    },
    lockButtons: ['submit-btn'],
    noteFor: function (q, p) {
      var at = item(q.ns[0]);
      if (at) at.appendChild(p);
    },
    // No time is counted before the test starts or after it is sent.
    paused: function () {
      return !mock.active();
    },
    busy: mock.playing,
    show: function (values, record) {
      mock.show(values);
      showMarks(record.marks || []);
    },
  };

  var script = document.createElement('script');
  // One part again, or its answers, after the results are open: nothing is recorded there.
  // ?review=preview is the teacher reading the test before choosing it (ih-preview.js).
  script.src =
    mock.review === 'preview'
      ? '/portal/ih-preview.js'
      : /^(redo|answers)$/.test(mock.review)
        ? '/portal/ih-redo.js'
        : '/portal/ih-track.js';
  script.onload = script.onerror = function () {
    if (mock.ready) mock.ready();
  };
  document.head.appendChild(script);
})();
