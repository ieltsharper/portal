/* IELTS Harper – work tracking for the practice pages by question type, which have their own markup.
   A page adds only <script src="/portal/ih-practice.js" defer></script>. This script reads the page,
   hands window.IHPage to ih-track.js (see there), tells it when answers are checked or cleared, and
   asks a visitor without a portal sign-in for a name where the page does not ask for one itself.
   With ?review=<id> (teacher only) a student's answers are put back on the page and nothing is sent.
   No libraries. */
/* global EXERCISES, KIND, answers, studentAnswers, currentEx, isRight, collect, render, normalize,
   buildNav, renderExercise, submitAll, drafts */
/* global cur:writable, saved:writable */
(function () {
  'use strict';

  var API_URL =
    'https://script.google.com/macros/s/AKfycbwKm1zvqca2-WO20f49M4mNW2qn9Aq4uxJZ3_bnQrErWPL5TN4jHycXZUQBDJ1W7wWg/exec';
  var NAME_KEY = 'ih-reading:name';
  var DONE_KEY = 'ih-done:' + location.pathname;

  var repo = location.pathname.split('/').filter(function (s) {
    return s.indexOf('IELTS-') === 0;
  })[0];
  if (!repo || window.IHPage) return;
  var found = /[?&]review=([a-z0-9]{1,64})/.exec(location.search);
  var REVIEW = found ? found[1] : '';

  function $(id) {
    return document.getElementById(id);
  }
  function all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }
  function make(tag, text, cls) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function stored(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return ''; // storage blocked: as if nothing was kept
    }
  }
  function store(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      // storage blocked: not kept
    }
  }
  function cleanName(s) {
    return String(s || '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  }
  function nameOk(n) {
    return n.length >= 2 && /\p{L}/u.test(n) && !/[<>]/.test(n);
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

  // ---- Telling the tracker ----
  var page; // what ih-track.js reads
  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail: detail }));
  }
  function checked() {
    var score = page.data.questions.reduce(function (n, q) {
      return n + page.points(q);
    }, 0);
    if (page.forgets) store(DONE_KEY, '1');
    emit('ih:check', { score: score });
  }
  function cleared() {
    store(DONE_KEY, '');
    emit('ih:reset');
  }
  // After the page's own handler for this button.
  function onClick(id, run) {
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#' + id)) run();
    });
  }
  function checkedValues(box) {
    return all('input:checked', box).map(function (x) {
      return x.value;
    });
  }

  // For unsent(): has the student answered anything that has not been checked or submitted?
  function anyAnswer(p) {
    return p.data.questions.some(function (q) {
      return p.value(q).length > 0;
    });
  }

  // ---- IELTS Master Reading: many exercises on one page, one record each ----
  function master() {
    var passagePane = $('passagePane');
    var pane = $('exercise');
    function item() {
      return EXERCISES[cur];
    }
    function count(e) {
      if (KIND === 'mcq') return e.questions.length;
      return KIND === 'gap' ? e.key.length : e.items.length;
    }
    function typeOf(e) {
      if (/Diagram-labelling/.test(repo)) return 'map';
      if (/Matching-features/.test(repo)) return 'features';
      if (/Matching-headings/.test(repo)) return 'headings';
      if (/Matching-information/.test(repo)) return 'information';
      if (/sentence-endings/.test(repo)) return 'endings';
      if (KIND === 'sa') return 'short';
      if (KIND === 'gap') return 'completion';
      if (KIND === 'tfng') return (e.choices || []).indexOf('YES') >= 0 ? 'ynng' : 'tfng';
      if (KIND === 'mcq') return e.key.every(Array.isArray) ? 'multi' : 'mcq';
      return 'other';
    }
    function box(q) {
      return pane.querySelector('[data-i="' + q.id.slice(1) + '"]');
    }
    if (!REVIEW) {
      onClick('checkBtn', function () {
        if ($('checkBtn').style.display === 'none') checked();
      });
      onClick('retryBtn', cleared);
    }
    return {
      get title() {
        return document.title + ' – Exercise ' + item().id;
      },
      get data() {
        var e = item();
        var questions = [];
        for (var i = 0; i < count(e); i++) {
          questions.push({
            id: 'i' + i,
            ns: [i + 1],
            kind: KIND === 'mcq' && Array.isArray(e.key[i]) ? 'multi' : 'choice',
            group: String(e.id),
          });
        }
        return { questions: questions, total: questions.length };
      },
      groups: function () {
        var e = item();
        return [
          {
            key: String(e.id),
            from: 1,
            to: count(e),
            label: 'Exercise ' + e.id,
            type: typeOf(e),
          },
        ];
      },
      stateKey: function () {
        return String(item().id);
      },
      unsent: function () {
        var kept = typeof drafts === 'undefined' ? {} : drafts; // exercises left without a check
        var here = String(item().id);
        return (
          Object.keys(kept).some(function (id) {
            return id !== here;
          }) ||
          ($('checkBtn').style.display !== 'none' &&
            collect().some(function (a) {
              return a.length > 0;
            }))
        );
      },
      groupOf: function (el) {
        return el.closest && el.closest('#exercise, #passagePane') ? String(item().id) : '';
      },
      idOf: function (el) {
        if (!el.matches('input, select, textarea') || !pane.contains(el)) return '';
        var b = el.closest('[data-i]');
        return b ? 'i' + b.getAttribute('data-i') : '';
      },
      value: function (q) {
        var b = box(q);
        if (!b) return '';
        if (b.querySelector('input[type="checkbox"]')) return checkedValues(b);
        if (b.querySelector('input[type="radio"]')) return checkedValues(b)[0] || '';
        var control = b.querySelector('input, select');
        return control ? control.value.trim() : '';
      },
      points: function (q) {
        var i = +q.id.slice(1);
        return isRight(item(), i, collect()[i]) ? 1 : 0;
      },
      values: function () {
        return { ex: String(item().id), a: collect() };
      },
      controls: function (q) {
        var b = box(q);
        return b ? all('input, select', b) : [];
      },
      noteFor: function (q, p) {
        var b = box(q);
        if (b) b.appendChild(p);
      },
      lockButtons: ['checkBtn', 'retryBtn', 'prevBtn', 'nextBtn'],
      ownsScope: function (scope) {
        var scopeOf = window.IHAnnotate && window.IHAnnotate.scope;
        return !scopeOf || scope === scopeOf(passagePane) || scope === scopeOf(pane);
      },
      whereOf: function (root) {
        return root === 0 ? 'passage' : 'Exercise ' + item().id;
      },
      show: function (values) {
        var index = -1;
        EXERCISES.forEach(function (e, i) {
          if (String(e.id) === values.ex) index = i;
        });
        if (index < 0) return;
        saved = {};
        saved[EXERCISES[index].id] = { answers: values.a };
        cur = index;
        render();
        $('chips').style.pointerEvents = 'none';
      },
    };
  }

  // ---- The older pages: several passages on one page, "Submit Answers" marks them all ----
  function lettered() {
    var keys = Object.keys(answers);
    var field = $('studentName');
    function control(key) {
      return $('sel_' + key) || $('inp_' + key);
    }
    function blockIndex(el) {
      var block = el && el.closest('.exercise');
      if (block) return all('.exercise').indexOf(block);
      var passage = el && el.closest('.ih-passage');
      return passage ? all('.ih-passage').indexOf(passage) : -1;
    }
    function number(i) {
      var block = all('.exercise')[i];
      var title = block && block.querySelector('.exercise-title');
      var m = /Exercise\s*(\d+)/.exec(title ? title.textContent : '');
      return m ? m[1] : String(i + 1);
    }
    function typeOf(i) {
      if (/Gap-filling/.test(repo)) return 'completion';
      if (/MCQs/.test(repo)) return 'mcq';
      if (/Matching-headings/.test(repo)) return 'headings';
      if (/Matching-names/.test(repo)) return 'features';
      if (/sentence-endings/.test(repo)) return 'endings';
      if (/Short-answer/.test(repo)) return 'short';
      if (/Matching-information/.test(repo)) return 'information';
      return all('.exercise')[i].querySelector('option[value="YES"]') ? 'ynng' : 'tfng';
    }
    var questions = keys.map(function (k, i) {
      return { id: k, ns: [i + 1], kind: 'choice', group: 'x' + blockIndex(control(k)) };
    });
    if (!REVIEW) {
      onClick('submitBtn', function () {
        if ($('submitBtn').style.display === 'none') checked();
      });
      onClick('resetBtn', cleared);
    }
    return {
      forgets: true, // answers are gone after a reload
      ownName: function () {
        return field ? field.value : '';
      },
      unsent: function () {
        return $('submitBtn').style.display !== 'none' && anyAnswer(this);
      },
      title: document.title,
      data: { questions: questions, total: questions.length },
      label: function (q) {
        return q.id.replace('_', '.');
      },
      groups: function () {
        return all('.exercise')
          .map(function (block, i) {
            var mine = questions.filter(function (q) {
              return q.group === 'x' + i;
            });
            if (!mine.length) return null;
            return {
              key: 'x' + i,
              from: mine[0].ns[0],
              to: mine[mine.length - 1].ns[0],
              label: 'Exercise ' + number(i),
              type: typeOf(i),
            };
          })
          .filter(Boolean);
      },
      groupOf: function (el) {
        var i = el.closest ? blockIndex(el) : -1;
        return i < 0 ? '' : 'x' + i;
      },
      idOf: function (el) {
        var m = /^(?:sel|inp)_(.+)$/.exec(el.id || '');
        return m && keys.indexOf(m[1]) >= 0 ? m[1] : '';
      },
      value: function (q) {
        var c = control(q.id);
        return c ? c.value.trim() : '';
      },
      points: function (q) {
        var fb = $('fb_' + q.id);
        return fb && fb.classList.contains('correct') ? 1 : 0;
      },
      values: function () {
        var out = {};
        keys.forEach(function (k) {
          var c = control(k);
          out[k] = c ? c.value.trim() : '';
        });
        return out;
      },
      controls: function (q) {
        var c = control(q.id);
        return c ? [c] : [];
      },
      noteFor: function (q, p) {
        var fb = $('fb_' + q.id);
        if (fb) fb.parentNode.insertBefore(p, fb);
      },
      lockButtons: ['submitBtn', 'resetBtn'],
      whereOf: function (root) {
        var area = all('.exercise, .ih-passage')[root];
        if (!area) return 'passage';
        var kind = area.classList.contains('ih-passage') ? 'Passage ' : 'Exercise ';
        return kind + number(blockIndex(area));
      },
      // The page marks and shows the answers itself; its own e-mail to the teacher is held back.
      show: function (values, record) {
        keys.forEach(function (k) {
          var c = control(k);
          if (c) c.value = values[k] || '';
        });
        if (field) field.value = (record && record.name) || 'Review';
        if ($('studentClass')) $('studentClass').value = 'Review';
        submitAll();
        if ($('emailStatus')) $('emailStatus').style.display = 'none';
      },
    };
  }

  // ---- Summary completion: eleven passages shown one at a time, one record ----
  function summary() {
    var field = $('studentName');
    var questions = [];
    var notes = {};
    EXERCISES.forEach(function (ex, p) {
      ex.questions.forEach(function (q) {
        questions.push({
          id: 'q' + ex.id + '_' + q.num,
          ns: [questions.length + 1],
          kind: 'choice',
          group: String(ex.id),
          p: p,
          item: q,
        });
      });
    });
    function input(q) {
      if (q.p !== currentEx) return null;
      var el = $('blank-' + q.item.num);
      return el && $('questionContent').contains(el) ? el : null;
    }
    function value(q) {
      var el = input(q);
      if (el) return el.value.trim();
      return (studentAnswers[EXERCISES[q.p].id] || {})[q.item.num] || '';
    }
    function right(q) {
      var given = normalize(value(q));
      return q.item.answers.some(function (a) {
        return normalize(a) === given;
      });
    }
    // Review: marks on the passage now on the screen.
    function decorate() {
      var content = $('questionContent');
      all('.ih-changes, .ih-key', content).forEach(function (el) {
        el.remove();
      });
      questions.forEach(function (q) {
        var el = input(q);
        if (!el) return;
        var ok = right(q);
        el.disabled = true;
        el.style.background = ok ? '#dcfce7' : '#fee2e2';
        el.style.color = '#1f2937';
        if (!ok) {
          var key = make('small', ' (' + q.item.answers.join(' / ') + ')', 'ih-key');
          key.style.color = '#166534';
          el.parentNode.insertBefore(key, el.nextSibling);
        }
        if (notes[q.id]) content.appendChild(notes[q.id]);
      });
    }
    // Highlights are kept by the text they were made in: which passage has that text?
    function passageOf(scope) {
      var scopeOf = window.IHAnnotate && window.IHAnnotate.scope;
      if (!scopeOf) return '';
      function of(html, root) {
        var body = new DOMParser().parseFromString(html, 'text/html').body;
        body.setAttribute('data-ih-root', String(root));
        return scopeOf(body);
      }
      for (var i = 0; i < EXERCISES.length; i++) {
        var ex = EXERCISES[i];
        var asked = ex.questions.reduce(function (html, q) {
          return html.split('{{' + q.num + '}}').join('<input>');
        }, ex.summaryHtml);
        if (scope === of(ex.passage, 0) || scope === of(asked, 1)) return 'Passage ' + (i + 1);
      }
      return '';
    }
    if (!REVIEW) {
      onClick('submitBtn', function () {
        if (!$('scoreScreen').classList.contains('hidden')) checked();
      });
    } else {
      $('startScreen').classList.add('hidden');
    }
    return {
      forgets: true,
      ownName: function () {
        return field ? field.value : '';
      },
      unsent: function () {
        return $('scoreScreen').classList.contains('hidden') && anyAnswer(this);
      },
      title: document.title,
      data: { questions: questions, total: questions.length },
      label: function (q) {
        return 'P' + (q.p + 1) + ' Q' + q.item.num;
      },
      groups: function () {
        return EXERCISES.map(function (ex, p) {
          var mine = questions.filter(function (q) {
            return q.p === p;
          });
          return {
            key: String(ex.id),
            from: mine[0].ns[0],
            to: mine[mine.length - 1].ns[0],
            label: 'Passage ' + (p + 1),
            type: 'completion',
          };
        });
      },
      groupOf: function (el) {
        return el.closest && el.closest('#passagePane, #questionPane')
          ? String(EXERCISES[currentEx].id)
          : '';
      },
      idOf: function (el) {
        var num = el.getAttribute('data-qnum');
        return num && $('questionContent').contains(el)
          ? 'q' + EXERCISES[currentEx].id + '_' + num
          : '';
      },
      value: value,
      points: function (q) {
        return right(q) ? 1 : 0;
      },
      values: function () {
        var out = {};
        questions.forEach(function (q) {
          out[q.id] = value(q);
        });
        return out;
      },
      controls: function (q) {
        var el = input(q);
        return el ? [el] : [];
      },
      noteFor: function (q, p) {
        p.textContent = 'Câu ' + q.item.num + ' – ' + p.textContent;
        notes[q.id] = p;
        decorate();
      },
      lockButtons: ['submitBtn', 'clearHlBtn'],
      whereOf: function (root, scope) {
        return passageOf(scope) || 'passage';
      },
      show: function (values) {
        questions.forEach(function (q) {
          var id = EXERCISES[q.p].id;
          (studentAnswers[id] = studentAnswers[id] || {})[q.item.num] = values[q.id] || '';
        });
        var draw = renderExercise;
        window.renderExercise = function (i) {
          draw(i);
          decorate();
        };
        $('startScreen').classList.add('hidden');
        $('examScreen').classList.remove('hidden');
        buildNav();
        window.renderExercise(0);
      },
    };
  }

  // ---- Two single passages with their own layouts ----
  function single(groups, read, mark) {
    var total = groups[groups.length - 1].to;
    var questions = [];
    for (var n = 1; n <= total; n++) {
      questions.push({ id: 'q' + n, ns: [n], kind: 'choice' });
    }
    return {
      forgets: true,
      unsent: function () {
        return !$('checkBtn').disabled && anyAnswer(this);
      },
      title: document.title,
      data: { questions: questions, total: total },
      groups: function () {
        return groups;
      },
      value: function (q) {
        return read(q.ns[0]);
      },
      points: function (q) {
        var nav = $('nav' + q.ns[0]);
        return nav && nav.classList.contains(mark) ? 1 : 0;
      },
      values: function () {
        var out = {};
        questions.forEach(function (q) {
          out[q.id] = read(q.ns[0]);
        });
        return out;
      },
    };
  }
  function span(from, to, type) {
    return { key: from + '-' + to, from: from, to: to, type: type };
  }
  function radio(n) {
    return document.querySelector('input[name="q' + n + '"]:checked');
  }

  // Swine flu: nine gaps typed, four YES/NO/NOT GIVEN; marked after "Check answers" is confirmed.
  function swine() {
    function read(n) {
      if (n <= 9) return $('q' + n).value.trim();
      var r = radio(n);
      return r ? r.value : '';
    }
    var out = single([span(1, 9, 'completion'), span(10, 13, 'ynng')], read, 'correct');
    function controls(n) {
      return n <= 9 ? [$('q' + n)] : all('input[name="q' + n + '"]');
    }
    if (!REVIEW) {
      onClick('modalOk', checked);
      onClick('retryBtn', cleared);
    }
    out.groupOf = function (el) {
      if (!el.closest) return '';
      if (el.closest('#tfList')) return '10-13';
      return el.closest('[id^="qwrap"]') ? '1-9' : '';
    };
    out.idOf = function (el) {
      var id = el.type === 'radio' ? el.name : el.id;
      return /^q\d+$/.test(id || '') && el.tagName === 'INPUT' ? id : '';
    };
    out.controls = function (q) {
      return controls(q.ns[0]);
    };
    out.noteFor = function (q, p) {
      var wrap = $('qwrap' + q.ns[0]);
      if (wrap) wrap.appendChild(p);
    };
    out.lockButtons = ['checkBtn', 'retryBtn'];
    out.whereOf = function (root) {
      return root === 0 ? 'passage' : 'Questions';
    };
    out.show = function (values) {
      for (var n = 1; n <= 13; n++) {
        var v = values['q' + n] || '';
        if (n <= 9) $('q' + n).value = v;
        else {
          controls(n).forEach(function (r) {
            r.checked = r.value === v;
          });
        }
      }
      $('modalOk').click();
    };
    return out;
  }

  // "What are you laughing at?": letters for people, words put into four gaps, TRUE/FALSE/NOT GIVEN.
  function laughing() {
    function gap(n) {
      return n >= 7 && n <= 10;
    }
    function read(n) {
      if (gap(n))
        return $('gap' + n)
          .querySelector('.gv')
          .textContent.trim()
          .charAt(0);
      var r = radio(n);
      return r ? r.value : '';
    }
    var groups = [span(1, 6, 'features'), span(7, 10, 'completion'), span(11, 13, 'tfng')];
    var out = single(groups, read, 'ok');
    var last = {};
    // The gaps are filled by clicking or dragging: no "change" event, so compare after each.
    function gaps() {
      setTimeout(function () {
        for (var n = 7; n <= 10; n++) {
          var v = read(n);
          if (v === (last[n] || '')) continue;
          last[n] = v;
          if (window.IHTrack) window.IHTrack.changed('q' + n);
        }
      }, 0);
    }
    if (!REVIEW) {
      ['click', 'drop', 'keyup'].forEach(function (type) {
        document.addEventListener(type, gaps);
      });
      onClick('checkBtn', function () {
        if ($('checkBtn').disabled) checked();
      });
      onClick('retryBtn', function () {
        last = {};
        cleared();
      });
    }
    out.groupOf = function (el) {
      var section = el.closest && el.closest('.qgroup');
      var i = section ? all('.qgroup').indexOf(section) : -1;
      return i < 0 ? '' : groups[i].key;
    };
    out.idOf = function (el) {
      return el.type === 'radio' && /^q\d+$/.test(el.name) ? el.name : '';
    };
    out.controls = function (q) {
      var n = q.ns[0];
      return gap(n) ? [$('gap' + n)] : all('input[name="q' + n + '"]');
    };
    out.noteFor = function (q, p) {
      var n = q.ns[0];
      if (!gap(n)) return $('q' + n).appendChild(p);
      p.textContent = 'Câu ' + n + ' – ' + p.textContent;
      $('summary').parentNode.appendChild(p);
    };
    out.lockButtons = ['checkBtn', 'retryBtn'];
    out.whereOf = function (root) {
      return root === 0 ? 'passage' : 'Questions';
    };
    out.show = function (values) {
      // The page is locked by now, and a disabled control cannot be clicked.
      function open(el) {
        if (el) el.disabled = false;
        return el;
      }
      for (var n = 1; n <= 13; n++) {
        var v = String(values['q' + n] || '').replace(/[^A-Z ]/g, '');
        if (!v) continue;
        if (gap(n)) {
          var chip = document.querySelector('.chip[data-letter="' + v + '"]');
          open($('gap' + n)).click();
          if (chip) chip.click();
        } else {
          var r = document.querySelector('input[name="q' + n + '"][value="' + v + '"]');
          if (r) open(r).click();
        }
      }
      var ask = window.confirm;
      window.confirm = function () {
        return true;
      };
      open($('checkBtn')).click();
      window.confirm = ask;
    };
    return out;
  }

  function family() {
    if (typeof EXERCISES !== 'undefined') {
      if (typeof KIND !== 'undefined') return master;
      return typeof studentAnswers !== 'undefined' ? summary : null;
    }
    if (typeof answers !== 'undefined' && $('submitBtn')) return lettered;
    if ($('tfList') && $('modalOk')) return swine;
    if ($('passageBody') && $('questionsPanel')) return laughing;
    return null;
  }
  var build = family();
  if (!build) return;

  // While looking back, nothing may be sent by the page itself (the older pages e-mail results).
  if (REVIEW) {
    var send = window.fetch;
    window.fetch = function (url, options) {
      // The second test is ih-mail.js; the first, a page still cached from before it.
      var mails =
        String(url).indexOf('api.web3forms.com') >= 0 ||
        (options && String(options.body).indexOf('"action":"page.mail"') >= 0);
      if (mails) return Promise.reject(new Error('review'));
      return send.call(window, url, options);
    };
  }

  // ---- Who is working ----
  var account = ''; // the portal account's name, once confirmed
  var expired = false;
  var guest = '';
  var chip = null;

  function styles() {
    var css = make('link');
    css.rel = 'stylesheet';
    css.href = '/portal/ih-track.css';
    document.head.appendChild(css);
  }
  // Above a bar along the bottom of the page (the exercise or question numbers), not on top of it.
  function place() {
    var height = 0;
    var el = document.elementFromPoint(20, window.innerHeight - 4);
    if (el === chip || (el && chip.contains(el))) return;
    while (el && el !== document.body && el !== document.documentElement) {
      var box = el.getBoundingClientRect();
      if (box.height < 150 && box.bottom >= window.innerHeight - 2) height = box.height;
      el = el.parentElement;
    }
    chip.style.bottom = height + 8 + 'px';
  }
  function showName() {
    if (!chip) {
      chip = make('p', '', 'ih-who');
      document.body.appendChild(chip);
    }
    chip.textContent = 'Name: ' + guest + ' ';
    var change = make('button', 'Change');
    change.type = 'button';
    change.addEventListener('click', function () {
      askName(true);
    });
    chip.appendChild(change);
    // Once its stylesheet is in, and the chip sits where it will stay.
    chip.style.bottom = '';
    setTimeout(place, 300);
  }
  function askName(changing) {
    var back = make('div', '', 'ih-name');
    var form = make('form');
    form.setAttribute('role', 'dialog');
    form.setAttribute('aria-label', 'Your name');
    form.appendChild(make('h2', 'Before you start: what is your name?'));
    var field = make('input');
    field.type = 'text';
    field.maxLength = 40;
    field.autocomplete = 'name';
    field.setAttribute('aria-label', 'Your name');
    field.value = guest;
    form.appendChild(field);
    var problem = make('p', '', 'ih-name-problem');
    problem.setAttribute('role', 'alert');
    form.appendChild(problem);
    form.appendChild(
      make(
        'p',
        'Your teacher will see your answers and score, the time you spend on this page, the answers you change and what you highlight.',
      ),
    );
    var ok = make('button', changing ? 'Save' : 'Start');
    ok.type = 'submit';
    form.appendChild(ok);
    var link = make('a', 'Have a portal account? Sign in first.');
    link.href = '/portal/';
    form.appendChild(link);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = cleanName(field.value);
      if (!nameOk(name)) {
        problem.textContent = 'Please type your name (2–40 letters).';
        return;
      }
      guest = name;
      store(NAME_KEY, name);
      back.remove();
      showName();
    });
    back.appendChild(form);
    document.body.appendChild(back);
    field.focus();
  }
  // A page without a name field of its own asks a visitor who is not signed in.
  function askGuest() {
    if (page.ownName) return;
    styles();
    guest = cleanName(stored(NAME_KEY));
    if (nameOk(guest)) showName();
    else {
      guest = '';
      askName(false);
    }
  }

  page = build();
  page.url = 'https://ieltsharper.github.io/' + repo + '/';
  page.review = REVIEW;
  page.call = call;
  page.who = function () {
    if (account) return { name: account, signedIn: true };
    return guest ? { name: guest, signedIn: false } : null;
  };
  page.storedName = function () {
    return page.ownName ? cleanName(page.ownName()) : guest;
  };
  page.signedIn = function () {
    return !expired && !!stored('portal.session');
  };

  // These pages lose unchecked answers when they are left: let the browser ask first.
  if (!REVIEW) {
    window.addEventListener('beforeunload', function (e) {
      if (!page.unsent()) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }

  window.IHPage = page;
  var tracker = make('script');
  tracker.src = '/portal/ih-track.js';
  tracker.onload = function () {
    // A submitted go of a page that empties on reload: the next one is a new record.
    if (page.forgets && !REVIEW && stored(DONE_KEY)) cleared();
  };
  document.head.appendChild(tracker);

  if (!REVIEW) {
    if (!stored('portal.session')) askGuest();
    else {
      call('auth.me').then(
        function (d) {
          account = d.user.name;
        },
        function (e) {
          if (!e.code) return; // no connection: the server will use the sign-in when it can
          expired = true;
          askGuest();
        },
      );
    }
  }
})();
