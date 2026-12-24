/* IELTS Harper – work tracking for the Listening test pages (Listening Tests, Materials, Themed).
   The page's own test.js hands over window.IHListen and loads this script:
     { numbers, value(n), right(n), show(values), storedName(), review }
   and dispatches 'ih:check' { score, again }, 'ih:show' and 'ih:reset' as the student works. This
   script reads the questions from the page, hands window.IHPage to ih-track.js (see there) and loads it.
   No libraries. */
(function () {
  'use strict';

  var listen = window.IHListen;
  var book = document.getElementById('qbook');
  if (!listen || !book || window.IHPage) return;

  var API_URL =
    'https://script.google.com/macros/s/AKfycbwKm1zvqca2-WO20f49M4mNW2qn9Aq4uxJZ3_bnQrErWPL5TN4jHycXZUQBDJ1W7wWg/exec';

  function all(selector, root) {
    return Array.prototype.slice.call((root || book).querySelectorAll(selector));
  }
  function stored(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return ''; // storage blocked: as if nothing was kept
    }
  }
  function call(action, payload, keepalive) {
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: action,
        token: stored('portal.session') || null,
        payload: payload || {},
      }),
      redirect: 'follow',
      credentials: 'omit',
      keepalive: !!keepalive,
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (env) {
        if (env.ok) return env.data;
        var e = new Error(env.error.message);
        e.code = env.error.code;
        throw e;
      });
  }

  // ---- The questions: one for each number, and one for each "choose two" or "choose three" ----
  function idOfNumbers(ns) {
    return ns.length > 1 ? ns[0] + '-' + ns[ns.length - 1] : String(ns[0]);
  }
  function numbersOf(list) {
    return list.getAttribute('data-nums').split(',').map(Number);
  }
  var lists = all('ul[data-nums]');
  var questions = [];
  var done = {};
  listen.numbers.forEach(function (n) {
    if (done[n]) return;
    var list = lists.filter(function (ul) {
      return numbersOf(ul).indexOf(n) >= 0;
    })[0];
    var ns = list ? numbersOf(list) : [n];
    ns.forEach(function (x) {
      done[x] = true;
    });
    var controls = list ? all('input', list) : all('[data-q="' + n + '"]');
    if (!controls.length) return;
    questions.push({ id: idOfNumbers(ns), ns: ns, controls: controls });
  });

  // ---- The groups of questions: the page's question boxes ----
  var keys = new Map(); // question box → the group's key
  var found = [];
  all('.qblock').forEach(function (block) {
    var mine = questions.filter(function (q) {
      return block.contains(q.controls[0]);
    });
    if (!mine.length) return;
    var from = mine[0].ns[0];
    var last = mine[mine.length - 1].ns;
    var to = last[last.length - 1];
    var key = from === to ? String(from) : from + '-' + to;
    keys.set(block, key);
    found.push({ key: key, from: from, to: to, type: typeOf(block) });
  });
  // From the answer controls, then the instructions. Some boxes are a picture of the printed page.
  function typeOf(block) {
    if (block.querySelector('ul[data-nums]')) return 'multi';
    var text = all('.qinst', block)
      .map(function (p) {
        return p.textContent;
      })
      .join(' ')
      .replace(/\s+/g, ' ')
      .toLowerCase();
    if (/label/.test(text) && /\b(map|plan|diagram)\b/.test(text)) return 'map';
    if (block.classList.contains('qblock-img'))
      return block.querySelector('select') ? 'map' : 'completion';
    if (block.querySelector('input[type="radio"]')) return 'mcq';
    if (/answer the questions/.test(text)) return 'short';
    if (/complete|fill in/.test(text) && !/correct letter/.test(text)) return 'completion';
    if (block.querySelector('select') || /\bletters?\b|match|choose/.test(text)) return 'features';
    return 'completion';
  }
  function groupOf(el) {
    var block = el.closest && el.closest('.qblock');
    return (block && keys.get(block)) || '';
  }

  // ---- Who is working (test.js asks a visitor for a name) ----
  var account = ''; // the portal account's name, once confirmed
  var expired = false;
  function who() {
    if (account) return { name: account, signedIn: true };
    var name = !stored('portal.session') || expired ? listen.storedName() : '';
    return name ? { name: name, signedIn: false } : null;
  }

  window.IHPage = {
    url: 'https://ieltsharper.github.io' + location.pathname.replace(/\.html$/, ''),
    title: document.title.replace(/\s*[–-]\s*IELTS Harper.*$/, ''),
    data: { questions: questions, total: listen.numbers.length },
    review: listen.review,
    call: call,
    who: who,
    storedName: listen.storedName,
    signedIn: function () {
      return !expired && !!stored('portal.session');
    },
    values: function () {
      var out = {};
      listen.numbers.forEach(function (n) {
        out[n] = listen.value(n);
      });
      return out;
    },
    value: function (q) {
      if (q.ns.length === 1) return listen.value(q.ns[0]);
      return q.ns.map(listen.value).filter(Boolean);
    },
    points: function (q) {
      return q.ns.filter(listen.right).length;
    },
    groups: function () {
      return found;
    },
    groupOf: groupOf,
    idOf: function (el) {
      var list = el.closest && el.closest('ul[data-nums]');
      if (list) return idOfNumbers(numbersOf(list));
      return el.getAttribute('data-q') || '';
    },
    controls: function (q) {
      return q.controls;
    },
    lockButtons: ['btn-check', 'btn-answers', 'btn-reset'],
    noteFor: function (q, p) {
      var wrap = q.controls[0].closest('[data-w]');
      if (!wrap) return;
      (wrap.querySelector('[data-fb="' + q.ns[0] + '"]') || wrap).appendChild(p);
    },
    // A recording that is playing counts as work, even with no mouse or key for a while.
    busy: function () {
      return Array.prototype.some.call(document.querySelectorAll('audio'), function (a) {
        return !a.paused;
      });
    },
    whereOf: function (root) {
      var area = document.querySelector('[data-ih-root="' + root + '"]');
      if (!area) return '';
      return area.id === 'tape-body' ? 'Tapescript' : groupOf(area);
    },
    show: function (values) {
      listen.show(values);
    },
  };

  var tracker = document.createElement('script');
  tracker.src = '/portal/ih-track.js';
  document.head.appendChild(tracker);

  if (!listen.review && stored('portal.session')) {
    call('auth.me').then(
      function (d) {
        account = d.user.name;
      },
      function (e) {
        if (e.code) expired = true; // with no code there is no connection: the server will decide
      },
    );
  }
})();
