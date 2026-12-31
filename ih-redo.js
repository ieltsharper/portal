/* IELTS Harper – one part of a mock test again, after the results are open:
     reading.html?review=redo&part=2       only the answers that were wrong are empty; try them again
     listening.html?review=answers&part=1  the student's answers, each with right/wrong and the key
   Loaded by ih-mock.js. The marking it starts from is the one the results page was given
   (ih-results.js keeps it in this browser). Nothing is sent and the test's score does not change. */
(function () {
  'use strict';

  // The same comparison as the portal's marking (mockBank.ts).
  function norm(s) {
    return String(s)
      .normalize('NFC')
      .toLowerCase()
      .replace(/[’‘'`]/g, '')
      .replace(/[£%]/g, '')
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.,;:!?"“”()-]+|[\s.,;:!?"“”()-]+$/g, '');
  }
  var EITHER = / \(either order\)$/;
  // How many of `given` (one answer per question number) the key `right` accepts.
  function points(given, right) {
    if (!EITHER.test(right)) {
      var accepted = right.split(' / ').map(norm);
      return given[0] && accepted.indexOf(norm(given[0])) >= 0 ? 1 : 0;
    }
    var left = right.replace(EITHER, '').split(', ').map(norm);
    return given.reduce(function (n, g) {
      var i = g ? left.indexOf(norm(g)) : -1;
      if (i < 0) return n;
      left.splice(i, 1);
      return n + 1;
    }, 0);
  }
  window.IHRedoCheck = { norm: norm, points: points };

  var page = window.IHPage;
  var mock = window.IHMock;
  if (!page || !mock) return;

  var mode = mock.review === 'redo' ? 'redo' : 'answers';
  var part = +(/[?&]part=([1-9])/.exec(location.search) || [0, 1])[1];
  var section = document.body.getAttribute('data-section');
  var NAME = section === 'listening' ? 'Listening Part ' + part : 'Reading Passage ' + part;
  var folder = location.pathname.replace(/[^/]*$/, '');

  function el(tag, text, cls) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function one(selector) {
    return document.querySelector(selector);
  }
  function each(list, run) {
    Array.prototype.forEach.call(list, run);
  }
  function link(text, href, cls) {
    var a = el('a', text, cls || 'btn');
    a.href = href;
    a.style.textDecoration = 'none'; // the site underlines links; these are buttons
    return a;
  }
  function button(text, run, cls) {
    var b = el('button', text, cls || 'btn');
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  }

  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/portal/ih-track.css';
  document.head.appendChild(css);

  function saved() {
    try {
      var s = JSON.parse(localStorage.getItem('ih-redo:' + folder));
      return s && s.name === mock.name() ? s.sections[section] : null;
    } catch {
      return null; // storage blocked, or nothing kept
    }
  }
  var marking = saved();
  var partEl = one('.part[data-part="' + part + '"]');
  if (!marking || !partEl) {
    var say = one('#gate-who');
    // The rules of the real test would only confuse here.
    each(say.parentNode.children, function (node) {
      if (node !== say && !/^H[1-3]$/.test(node.tagName)) node.hidden = true;
    });
    say.textContent = 'Hãy mở trang kết quả trước, rồi bấm nút ở phần bạn muốn làm lại. ';
    say.appendChild(link('Mở trang kết quả', 'results.html', 'btn btn-primary'));
    return;
  }

  var byNumber = {};
  marking.forEach(function (i) {
    byNumber[i.q] = i;
  });
  function item(n) {
    return document.getElementById('item-q' + n);
  }
  var questions = page.data.questions.filter(function (q) {
    var at = item(q.ns[0]);
    return (
      at &&
      partEl.contains(at) &&
      q.ns.every(function (n) {
        return byNumber[n];
      })
    );
  });
  function wasWrong(q) {
    return q.ns.some(function (n) {
      return !byNumber[n].ok;
    });
  }
  function keyOf(q) {
    return byNumber[q.ns[0]].right;
  }
  function label(q) {
    return 'Câu ' + q.id.replace('-', '–');
  }
  function controls(q) {
    return page.controls(q);
  }
  function lock(q, locked) {
    each(controls(q), function (c) {
      c.disabled = locked;
    });
  }
  // What is on the page now, one entry per question number.
  function typed(q) {
    var list = controls(q);
    var first = list[0];
    if (!first) return [''];
    var ticked = Array.prototype.filter.call(list, function (c) {
      return c.checked;
    });
    if (first.type === 'radio') return [ticked.length ? ticked[0].value : ''];
    if (first.type === 'checkbox') {
      return q.ns.map(function (n, i) {
        return ticked[i] ? ticked[i].value : '';
      });
    }
    return [first.value.trim()];
  }
  function clear(q) {
    each(controls(q), function (c) {
      if (c.type === 'radio' || c.type === 'checkbox') c.checked = false;
      else c.value = '';
    });
  }

  // One line under a question.
  function mark(q, text, kind) {
    var at = item(q.ns[0]);
    var old = at.querySelector('.ih-mark');
    if (old) old.remove();
    if (text) at.appendChild(el('span', label(q) + ': ' + text, 'ih-mark ' + kind));
  }
  // The numbers in the bottom bar: green right, red wrong, outlined still to do.
  function chip(q, state) {
    q.ns.forEach(function (n) {
      var b = one('.nav-btn[data-nav="' + n + '"]');
      if (!b) return;
      b.classList.remove('ih-good', 'ih-bad', 'ih-todo', 'answered');
      if (state) b.classList.add(state);
    });
  }

  // ---- The page: this part only, with its own buttons ----
  var values = {};
  questions.forEach(function (q) {
    if (mode === 'redo' && wasWrong(q)) return;
    q.ns.forEach(function (n) {
      if (byNumber[n].given) values[n] = byNumber[n].given;
    });
  });
  mock.show(values);
  var tab = one('.part-tab[data-part="' + part + '"]');
  if (tab) tab.click();
  each(document.querySelectorAll('.pg'), function (g) {
    var t = g.querySelector('.part-tab');
    g.hidden = !t || t.getAttribute('data-part') !== String(part);
  });

  document.body.classList.add('ih-redo');
  var title = one('.toolbar-title');
  title.textContent = NAME + ' · ' + (mode === 'redo' ? 'Làm lại câu sai' : 'Đáp án chi tiết');
  if (section === 'listening') {
    var audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.src = 'audio/part' + part + '.mp3';
    audio.className = 'ih-audio';
    title.parentNode.insertBefore(audio, title.nextSibling);
  }
  var status = el('p', '', 'ih-redo-status');
  status.setAttribute('role', 'status');
  var actions = one('.toolbar .actions');
  actions.parentNode.insertBefore(status, actions);
  function address(kind) {
    return '?review=' + kind + '&part=' + part;
  }

  var anyWrong = questions.some(wasWrong);
  if (mode === 'answers') showAnswers();
  else startRedo();
  actions.appendChild(link('Về trang kết quả', 'results.html'));

  function showAnswers() {
    var right = 0;
    var total = 0;
    questions.forEach(function (q) {
      var got = q.ns.filter(function (n) {
        return byNumber[n].ok;
      }).length;
      var all = got === q.ns.length;
      right += got;
      total += q.ns.length;
      lock(q, true);
      var blank = q.ns.every(function (n) {
        return !byNumber[n].given;
      });
      var verdict = all
        ? 'đúng ✓'
        : q.ns.length > 1
          ? 'đúng ' + got + '/' + q.ns.length
          : 'sai ✗' + (blank ? ' (bỏ trống)' : '');
      mark(q, verdict + ' · đáp án: ' + keyOf(q), all ? 'right' : 'wrong');
      chip(q, all ? 'ih-good' : 'ih-bad');
    });
    status.textContent = 'Đúng ' + right + '/' + total;
    if (anyWrong) actions.appendChild(link('Làm lại câu sai', address('redo'), 'btn btn-primary'));
    explanations();
    page.finished = true; // for ih-words.js: new words can be saved from here
    var words = el('script');
    words.src = '/portal/ih-words.js';
    document.head.appendChild(words);
  }

  // Written explanations exist for two tests only.
  function explanations() {
    if (page.test === 'ielts8-prep-mock') {
      var pdf = link('Giải thích (PDF)', 'explanations/' + section + '-explanations.pdf');
      pdf.target = '_blank';
      pdf.rel = 'noopener';
      actions.appendChild(pdf);
      return;
    }
    if (page.test !== 'ielts11-mock-2' || section !== 'reading') return;
    fetch('explanations.html')
      .then(function (r) {
        if (!r.ok) throw new Error('no explanations');
        return r.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        questions.forEach(function (q) {
          q.ns.forEach(function (n) {
            var from = doc.getElementById('e' + n);
            var at = item(n) || item(q.ns[0]);
            if (!from || !at) return;
            var box = el('details', '', 'ih-explain');
            box.appendChild(el('summary', 'Giải thích câu ' + n));
            each(from.childNodes, function (node) {
              box.appendChild(document.importNode(node, true));
            });
            // A gap sits inside a sentence: the explanation goes after the sentence.
            var block = at.classList.contains('gap') ? at.closest('p, li, td, div') : null;
            (block || at).appendChild(box);
          });
        });
      })
      .catch(function () {
        // the answers are shown without them
      });
  }

  function startRedo() {
    var redo = questions.filter(wasWrong);
    var open = []; // still to be answered right
    var checkButton = button('Kiểm tra', check, 'btn btn-primary');
    var showButton = button('Hiện đáp án', reveal);
    var againButton = button('Làm lại từ đầu', again);
    var numbers = redo.reduce(function (n, q) {
      return n + q.ns.length;
    }, 0);

    questions.forEach(function (q) {
      if (wasWrong(q)) return;
      lock(q, true);
      mark(q, 'đã đúng ✓', 'right');
      chip(q, 'ih-good');
    });
    if (redo.length) {
      actions.appendChild(checkButton);
      actions.appendChild(showButton);
      actions.appendChild(againButton);
    }
    actions.appendChild(link('Xem đáp án chi tiết', address('answers')));

    function again() {
      open = redo.slice();
      open.forEach(function (q) {
        clear(q);
        lock(q, false);
        mark(q, '', '');
        item(q.ns[0]).classList.add('ih-todo');
        chip(q, 'ih-todo');
      });
      checkButton.disabled = false;
      showButton.disabled = true;
      status.textContent = redo.length
        ? 'Làm lại ' + numbers + ' câu, rồi bấm Kiểm tra'
        : 'Phần này bạn không sai câu nào';
      var first = open[0] && item(open[0].ns[0]);
      if (first) first.scrollIntoView({ block: 'center' });
    }

    function solved(q) {
      lock(q, true);
      item(q.ns[0]).classList.remove('ih-todo');
    }

    function check() {
      open = open.filter(function (q) {
        var given = typed(q);
        var got = points(given, keyOf(q));
        if (got === q.ns.length) {
          solved(q);
          mark(q, 'đúng ✓', 'right');
          chip(q, 'ih-good');
          return false;
        }
        var blank = !given.some(Boolean);
        var verdict = blank
          ? 'chưa làm'
          : q.ns.length > 1
            ? 'đúng ' + got + '/' + q.ns.length + ', thử lại'
            : 'chưa đúng ✗, thử lại';
        mark(q, verdict, 'wrong');
        chip(q, 'ih-todo');
        return true;
      });
      var left = open.reduce(function (n, q) {
        return n + q.ns.length;
      }, 0);
      showButton.disabled = !open.length;
      checkButton.disabled = !open.length;
      status.textContent = open.length
        ? 'Đúng ' + (numbers - left) + '/' + numbers + ' câu làm lại'
        : 'Bạn đã làm đúng hết ' + numbers + ' câu ✓';
    }

    function reveal() {
      open.forEach(function (q) {
        solved(q);
        mark(q, 'đáp án: ' + keyOf(q), 'wrong');
        chip(q, 'ih-bad');
      });
      open = [];
      checkButton.disabled = true;
      showButton.disabled = true;
      status.textContent = 'Đã hiện đáp án';
    }

    // The bar at the bottom follows what is typed (the test's own script only counts during a test).
    function follow(e) {
      var t = e.target;
      var id = page.idOf(t);
      open.forEach(function (q) {
        if (q.id !== id) return;
        // A "choose TWO" question takes two ticks at most.
        var ticked = Array.prototype.filter.call(controls(q), function (c) {
          return c.checked;
        });
        if (t.type === 'checkbox' && ticked.length > q.ns.length) t.checked = false;
        q.ns.forEach(function (n, i) {
          var b = one('.nav-btn[data-nav="' + n + '"]');
          if (b) b.classList.toggle('answered', Boolean(typed(q)[i]));
        });
      });
    }
    one('#qpane').addEventListener('input', follow);
    one('#qpane').addEventListener('change', follow);
    one('#qpane').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.type === 'text' && !checkButton.disabled) check();
    });

    again();
  }
})();
