/* IELTS Harper – "Check my results" on a mock test: how the student did the test, under the score.
   Loaded by the site's results.html. It waits for the site's own script to show the score (so nothing
   appears before the results are open), then asks the portal for the student's own record of each
   part: time by question group, answers changed, highlights, and a link to the test as they left it.
   The portal gives a record only to the account that sent it or to the browser that did the test.

   It also lists the test's parts, each to be done again or read with the key (ih-redo.js). */
(function () {
  'use strict';

  var API_URL =
    'https://script.google.com/macros/s/AKfycbwKm1zvqca2-WO20f49M4mNW2qn9Aq4uxJZ3_bnQrErWPL5TN4jHycXZUQBDJ1W7wWg/exec';
  var SECTIONS = ['listening', 'reading'];
  var LABEL = { listening: 'Listening', reading: 'Reading' };
  var TYPE = {
    tfng: 'True / False / Not Given',
    ynng: 'Yes / No / Not Given',
    headings: 'Matching headings',
    information: 'Which paragraph',
    features: 'Matching features',
    endings: 'Sentence endings',
    mcq: 'Multiple choice',
    multi: 'Choose more than one',
    completion: 'Completion',
    short: 'Short answer',
    map: 'Map or diagram',
    other: 'Other',
  };

  // The site's folder says which test it is.
  function testOf(path) {
    var n = /\/IELTS-11-MOCK-TEST-(\d+)\//.exec(path);
    if (n) return 'ielts11-mock-' + n[1];
    var m = /\/IELTS-8-Preparation-Mock-Test(-2)?\//.exec(path);
    return m ? 'ielts8-prep-mock' + (m[1] || '') : '';
  }

  var test = testOf(location.pathname);
  var score = document.getElementById('res-body');
  if (!test || !score) return;

  function get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // storage blocked
    }
  }
  // The attempts this browser recorded: ih-track.js keeps one under each test page's address.
  function attempts() {
    var folder = location.pathname.replace(/[^/]*$/, '');
    var ids = [];
    SECTIONS.forEach(function (section) {
      [folder + section + '.html', folder + section].forEach(function (path) {
        try {
          var id = JSON.parse(get('ih-track:' + path)).state.attempt;
          if (/^[a-z0-9]{16,40}$/.test(id)) ids.push(id);
        } catch {
          // nothing recorded at this address
        }
      });
    });
    return ids;
  }

  function el(tag, text, cls) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) parent.appendChild(arguments[i]);
    return parent;
  }
  function clock(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }
  function questions(g) {
    return g.label || (g.from === g.to ? String(g.from) : g.from + '–' + g.to);
  }
  function place(where) {
    if (where === 'passage') return 'Passage';
    return /^\d/.test(where) ? 'Questions ' + where : where;
  }

  function times(groups) {
    var table = el('table', '', 'res-table');
    var head = el('tr');
    ['Questions', 'Type', 'Time', 'Correct'].forEach(function (name) {
      add(head, el('th', name));
    });
    var body = el('tbody');
    groups.forEach(function (g) {
      add(
        body,
        add(
          el('tr'),
          el('td', questions(g)),
          el('td', TYPE[g.type] || TYPE.other),
          el('td', clock(g.sec)),
          el('td', g.correct + '/' + g.total),
        ),
      );
    });
    return add(table, add(el('thead'), head), body);
  }

  function changes(history) {
    var changed = history.filter(function (a) {
      return a.steps.length > 1;
    });
    if (!changed.length) return el('p', 'You did not change any answer.', 'note');
    var list = el('ul');
    changed.forEach(function (a) {
      var steps = a.steps
        .map(function (s) {
          return (s[1] || '(blank)') + ' (' + clock(s[0]) + ')';
        })
        .join(' → ');
      add(
        list,
        add(el('li'), el('strong', (/^\d/.test(a.n) ? 'Q' : '') + a.n + ': '), el('span', steps)),
      );
    });
    return list;
  }

  function highlights(items) {
    if (!items.length) return el('p', 'You did not highlight anything.', 'note');
    var list = el('ul');
    items.forEach(function (h) {
      var row = add(el('li'), el('strong', place(h.where) + ': '), el('mark', h.text));
      if (h.note) add(row, el('span', ' — Note: ' + h.note));
      add(list, row);
    });
    return list;
  }

  function partView(part) {
    var d = part.detail;
    var card = el('section', '', 'q-group res-card');
    var facts = add(
      el('ul'),
      el('li', 'Time working: ' + clock(part.activeSec)),
      el('li', 'Time before you touched a question: ' + clock(d.intro)),
      el(
        'li',
        d.away
          ? 'Left the page ' + d.away + ' time(s) (' + clock(d.awaySec) + ' in all)'
          : 'Did not leave the page',
      ),
    );
    var see = el('a', 'See the test with your answers', 'btn btn-primary');
    see.href = part.section + '.html?review=' + part.id;
    see.target = '_blank';
    see.rel = 'noopener';
    add(card, el('h2', LABEL[part.section]));
    if (part.reply) {
      var reply = el('p', part.reply);
      reply.style.whiteSpace = 'pre-wrap';
      add(card, el('h3', 'Nhận xét của giáo viên'), reply);
    }
    return add(
      card,
      facts,
      add(el('p'), see),
      el('h3', 'Time by question group'),
      times(d.groups),
      el('h3', 'Answers you changed'),
      changes(d.history),
      el('h3', 'Highlights and notes'),
      highlights(d.highlights),
    );
  }

  var box = el('div');
  score.parentNode.insertBefore(box, score.nextSibling);

  function show(parts) {
    box.textContent = '';
    add(box, el('h2', 'How you did the test'));
    if (!parts.length) {
      add(
        box,
        el(
          'p',
          'There is no record of how you did this test: it was taken before this was recorded, or on another device.',
          'note',
        ),
      );
      return;
    }
    add(box, el('p', 'Times are estimates made by the page.', 'note'));
    parts.forEach(function (part) {
      add(box, partView(part));
    });
  }

  function load() {
    var name = String(get('ih-reading:name') || '').trim();
    add(box, el('p', 'Loading how you did the test…', 'note'));
    fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      credentials: 'omit',
      body: JSON.stringify({
        action: 'mocktest.work',
        token: get('portal.session'),
        payload: { test: test, name: name, ids: attempts() },
      }),
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (env) {
        if (!env.ok) throw new Error(env.error && env.error.message);
        show(env.data.parts);
      })
      .catch(function () {
        box.textContent = '';
        add(
          box,
          el(
            'p',
            'How you did the test could not be loaded. Reload this page to try again.',
            'note',
          ),
        );
      });
  }

  // ---- One part again ----
  // The marking the site's script has just shown, read from its tables: ih-redo.js works from it.
  function marking() {
    var out = {};
    Array.prototype.forEach.call(score.querySelectorAll('section.res-card'), function (card) {
      var h = card.querySelector('h2');
      var section = h ? h.textContent.toLowerCase() : '';
      if (!LABEL[section]) return;
      out[section] = Array.prototype.map.call(card.querySelectorAll('tbody tr'), function (tr) {
        var td = tr.children;
        return {
          q: +td[0].textContent,
          given: td[1].querySelector('.blank') ? '' : td[1].textContent,
          right: td[2].textContent,
          ok: tr.className === 'right',
        };
      });
    });
    return out;
  }

  function partRow(section, part, items) {
    var n = part.n;
    var here = items.filter(function (i) {
      return i.q >= part.from && i.q <= part.to;
    });
    var wrong = here.filter(function (i) {
      return !i.ok;
    }).length;
    function go(text, kind, cls) {
      var a = el('a', text, cls);
      a.href = section + '.html?review=' + kind + '&part=' + n;
      return a;
    }
    var name = (section === 'listening' ? 'Part ' : 'Passage ') + n;
    return add(
      el('tr'),
      el('td', part.title ? name + ' · ' + part.title : name),
      el('td', here.length - wrong + '/' + here.length),
      add(
        el('td'),
        wrong
          ? go('Làm lại câu sai (' + wrong + ')', 'redo', 'btn btn-primary')
          : el('span', 'Không sai câu nào ✓', 'note'),
      ),
      add(el('td'), go('Xem đáp án chi tiết', 'answers', 'btn')),
    );
  }

  // Which questions each part has, and a passage's title, as the test page itself says.
  function partsOf(section) {
    return fetch(section + '.html')
      .then(function (r) {
        if (!r.ok) throw new Error('no page');
        return r.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        return Array.prototype.map.call(doc.querySelectorAll('.pg'), function (g) {
          var n = +g.querySelector('.part-tab').getAttribute('data-part');
          var title = doc.querySelector('.part[data-part="' + n + '"] article h1');
          return {
            n: n,
            from: +g.getAttribute('data-from'),
            to: +g.getAttribute('data-to'),
            title: title ? title.textContent : '',
          };
        });
      });
  }

  function again() {
    var sections = marking();
    var names = SECTIONS.filter(function (s) {
      return sections[s] && sections[s].length;
    });
    if (!names.length) return;
    try {
      var folder = location.pathname.replace(/[^/]*$/, '');
      var name = String(get('ih-reading:name') || '')
        .normalize('NFC')
        .replace(/\s+/g, ' ')
        .trim();
      localStorage.setItem('ih-redo:' + folder, JSON.stringify({ name: name, sections: sections }));
    } catch {
      return; // storage blocked: the part pages would have nothing to work from
    }
    var css = el('link');
    css.rel = 'stylesheet';
    css.href = '/portal/ih-track.css';
    document.head.appendChild(css);
    var card = el('section', '', 'q-group res-card');
    add(
      card,
      el('h2', 'Làm lại từng phần'),
      el('p', 'Chỉ để luyện tập: điểm bài thi của bạn không thay đổi.', 'note'),
    );
    score.insertBefore(card, score.firstChild.nextSibling);
    Promise.all(names.map(partsOf))
      .then(function (lists) {
        lists.forEach(function (parts, i) {
          var table = el('table', '', 'res-table ih-again');
          var body = el('tbody');
          parts.forEach(function (part) {
            add(body, partRow(names[i], part, sections[names[i]]));
          });
          add(card, el('h3', LABEL[names[i]]), add(table, body));
        });
      })
      .catch(function () {
        add(card, el('p', 'Không tải được danh sách phần. Hãy tải lại trang.', 'note'));
      });
  }

  var started = false;
  var watch = new MutationObserver(start);
  function start() {
    if (started || !score.firstChild) return;
    started = true;
    watch.disconnect();
    again();
    load();
  }
  watch.observe(score, { childList: true });
  start();
})();
