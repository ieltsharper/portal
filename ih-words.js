/* IELTS Harper – the words of an exercise: the teacher's list for it, and saving new words once it
   is finished.
   Loaded by ih-track.js (practice pages) and by ih-redo.js (the answers of a released mock test).
   Uses window.IHPage { url, title, call(action, payload), signedIn(), finished } and
   IHTrack.checked(): the button is there only while the exercise on the screen has been checked,
   and goes away again with "Clear answers" or on another exercise that is still to be done.
   Select a word or phrase and press the button, or press it and type the word. The word, a meaning
   and the sentence around it go to the student's flashcards on the portal.
   The list ("Từ vựng trong bài") is there when the portal has one for the page and the student is
   signed in. Before the exercise it holds only words that give no answer away, and is offered
   where the student is practising, never in Test mode or a mock test; afterwards it holds all.
   No libraries. The only network requests go through IHPage.call. */
(function () {
  'use strict';

  var MAX = { word: 80, words: 8, meaning: 200, sentence: 300 };
  var OURS = '.ih-words, .ih-words-open';
  // Not part of the text: controls, the note icons, and this script's own panel.
  var NOT_TEXT = 'script, style, button, textarea, .ih-ni, .ih-tip, .ih-note, .ih-who, ' + OURS;
  // Set inside a sentence: marks and feedback, then question numbers and the letters of options
  // and paragraphs.
  var ADDED =
    '.ih-mark, .ih-changes, .fb, .fb-list, .fbs, .mark, .ih-explain, ' +
    '.gn, .qn, .qm, .qnum, .pnum, .lq-number, .opt-key, .p-letter';
  var BLOCK =
    'p, li, dd, dt, td, th, h1, h2, h3, h4, h5, h6, figcaption, blockquote, label, div, section, article, main, body';
  var LETTER = /[\p{L}\p{N}]/u;
  var SHORT = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|Prof|No|vs|etc|e\.g|i\.e|c|\p{Lu}(?:\.\p{Lu})*)\.$/u;

  // ---- The word and its sentence ----

  function squash(s) {
    return s.replace(/\s+/g, ' ').trim();
  }
  /* The text of a block and where each text node starts in it. A line break or a block inside it is
     a new line; a gap or a list to choose from is "…". */
  function textOf(block) {
    var text = '';
    var nodes = [];
    (function walk(node) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) {
          nodes.push({ node: n, at: text.length });
          text += n.nodeValue.replace(/\s/g, ' ');
        } else if (n.nodeType === 1) {
          if (n.matches('br')) text += '\n';
          else if (n.matches('select, input')) {
            if (!/^(radio|checkbox|hidden)$/.test(n.type)) text += '…';
          } else if (!n.matches(NOT_TEXT) && !n.matches(ADDED)) {
            var apart = n.matches(BLOCK);
            if (apart) text += '\n';
            walk(n);
            if (apart) text += '\n';
          }
        }
      });
    })(block);
    return { text: text, nodes: nodes };
  }
  // The part of this text node inside the range, or null.
  function part(range, node) {
    if (!range.intersectsNode(node)) return null;
    var a = node === range.startContainer ? range.startOffset : 0;
    var b = node === range.endContainer ? range.endOffset : node.nodeValue.length;
    return node.nodeValue.slice(a, b).trim() ? { a: a, b: b } : null;
  }
  function firstText(range) {
    var root = range.commonAncestorContainer;
    if (root.nodeType === 3) return part(range, root) && root;
    var walker = document.createTreeWalker(root, 4 /* text */, null);
    var n;
    while ((n = walker.nextNode())) if (part(range, n)) return n;
    return null;
  }
  /* The sentence around text[a, b), with that part in [brackets]; '' when there is nothing around it. */
  function sentenceAt(text, a, b) {
    var from = text.lastIndexOf('\n', a - 1) + 1;
    var to = text.indexOf('\n', b);
    if (to < 0) to = text.length;
    var ends = /[.!?]["”’')]*(?=\s+["“‘'(]*[\p{Lu}\p{N}])/gu;
    var line = text.slice(from, to);
    var start = from;
    var m;
    while ((m = ends.exec(line))) {
      var end = from + m.index + m[0].length;
      if (SHORT.test(line.slice(0, m.index + 1))) continue;
      if (end <= a) start = end;
      else if (end >= b) {
        to = end;
        break;
      }
    }
    var clean = function (s) {
      return s.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ');
    };
    var before = clean(text.slice(start, a)).replace(/^ /, '');
    var after = clean(text.slice(b, to)).replace(/ $/, '');
    var word = squash(text.slice(a, b));
    if (!LETTER.test(before + after)) return '';
    // Too long for a card: keep what is nearest to the word.
    var room = MAX.sentence - word.length - 2;
    if (before.length + after.length > room) {
      var left = Math.min(before.length, Math.max(Math.floor(room / 2), room - after.length));
      if (before.length > left)
        before = '…' + before.slice(before.length - left + 1).replace(/^\S*\s/, '');
      var right = room - before.length;
      if (after.length > right) after = after.slice(0, right - 1).replace(/\s\S*$/, '') + '…';
    }
    return before + '[' + word + ']' + after;
  }
  /* { word, sentence } for a selection, made whole words; null when it is not a word or phrase. */
  function pick(range) {
    var first = firstText(range);
    var home = first && first.parentElement;
    if (!home || home.closest(NOT_TEXT)) return null;
    if (range.toString().trim().split(/\s+/).length > MAX.words + 1) return null;
    var block = textOf(home.closest(BLOCK));
    var a = -1;
    var b = -1;
    block.nodes.forEach(function (n) {
      var p = part(range, n.node);
      if (!p) return;
      if (a < 0) a = n.at + p.a;
      b = n.at + p.b;
    });
    if (a < 0) return null;
    var text = block.text;
    var inWord = function (i) {
      return (
        LETTER.test(text.charAt(i)) ||
        (/['’-]/.test(text.charAt(i)) &&
          LETTER.test(text.charAt(i - 1)) &&
          LETTER.test(text.charAt(i + 1)))
      );
    };
    while (a < b && !LETTER.test(text.charAt(a))) a++;
    while (b > a && !LETTER.test(text.charAt(b - 1))) b--;
    if (a === b) return null;
    while (a > 0 && inWord(a - 1)) a--;
    while (b < text.length && inWord(b)) b++;
    var word = squash(text.slice(a, b));
    if (
      /[[\]\n…]/.test(text.slice(a, b)) ||
      !/\p{L}/u.test(word) ||
      word.length > MAX.word ||
      word.split(' ').length > MAX.words
    )
      return null;
    return { word: word, sentence: sentenceAt(text, a, b) };
  }
  window.IHWordsText = { pick: pick, sentenceAt: sentenceAt };

  var page = window.IHPage;
  if (!page || !page.call || (page.review && !page.finished)) return;

  function finished() {
    if (page.finished) return true;
    return !!(window.IHTrack && window.IHTrack.checked && window.IHTrack.checked());
  }

  // ---- The button ----

  function el(tag, text, cls) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, run, cls) {
    var b = el('button', text, cls);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  }

  var ready = false;
  var css = el('link');
  css.rel = 'stylesheet';
  css.href = '/portal/ih-words.css';
  css.onload = css.onerror = function () {
    ready = true;
    refresh();
  };
  document.head.appendChild(css);

  var picked = null;
  var pressed = null; // what was selected when the button was pressed: a tap may clear it
  var opener = button('', function () {
    openPanel(pressed || picked);
    pressed = null;
  });
  opener.className = 'ih-words-open';
  opener.hidden = true;
  opener.addEventListener('pointerdown', function () {
    pressed = picked;
  });
  opener.addEventListener('mousedown', function (e) {
    e.preventDefault(); // keep the selection
  });
  document.body.appendChild(opener);

  // ---- The teacher's words for this exercise ----

  var lists = {}; // the answers of the portal, by page and phase
  var listOpener = button('', openList, 'ih-words-open ih-words-list-open');
  listOpener.hidden = true;
  document.body.appendChild(listOpener);

  // Before the exercise: only where the student is practising.
  function mayLearn() {
    if (page.test || page.review || page.finished) return false;
    if (!document.body.hasAttribute('data-passage')) return true; // a page without modes
    var badge = document.querySelector('.mode-badge');
    return !!badge && /^Practice/.test(badge.textContent.trim());
  }
  /* Asks the portal once for each page and phase. A page without words has none in the other phase
     either. When it fails the button is just not there. */
  function listNow(done) {
    if (!page.url || !page.signedIn() || (!done && !mayLearn())) return null;
    if (lists[page.url] === 'none') return null;
    var key = page.url + (done ? '|done' : '|before');
    if (!(key in lists)) {
      var url = page.url;
      lists[key] = null;
      page.call('cards.exercise', { url: url, done: done }).then(
        function (r) {
          if (!r) lists[url] = 'none';
          else if (r.items.length) lists[key] = { key: key, url: url, done: done, words: r };
          refresh();
        },
        function () {},
      );
    }
    return lists[key];
  }
  var current = null; // the list that may be shown now

  function label() {
    var word = picked ? picked.word : '';
    if (word.length > 24) word = word.slice(0, 23) + '…';
    var text = word ? '+ Lưu “' + word + '”' : '+ Lưu từ mới';
    if (opener.textContent !== text) opener.textContent = text;
  }
  // Above a bar along the bottom of the page (questions, audio), not on top of it.
  function place(node, above) {
    var height = 0;
    // The page itself does not scroll, only parts of it: scrollHeight would count those too.
    var fixedPage = document.body.getBoundingClientRect().height <= window.innerHeight + 2;
    var stack = document.elementsFromPoint
      ? document.elementsFromPoint(window.innerWidth - 40, window.innerHeight - 4)
      : [];
    stack.forEach(function (e) {
      if (e.closest(OURS) || e === document.body || e === document.documentElement) return;
      var box = e.getBoundingClientRect();
      if (box.height >= 150 || box.bottom < window.innerHeight - 2) return;
      if (fixedPage || /fixed|sticky/.test(getComputedStyle(e).position))
        height = Math.max(height, window.innerHeight - box.top);
    });
    node.style.bottom = height + 12 + (above || 0) + 'px';
  }
  function refresh() {
    var done = finished();
    var show = ready && done;
    current = ready ? listNow(done) : null;
    if (panel && (panelList ? panelList !== current : !show)) return closePanel();
    opener.hidden = !show || !!panel;
    if (!opener.hidden) {
      label();
      place(opener);
    }
    listOpener.hidden = !current || !!panel;
    if (!listOpener.hidden) {
      var text = done
        ? 'Từ vựng trong bài (' + current.words.items.length + ')'
        : 'Học từ trước khi làm (' + current.words.items.length + ')';
      if (listOpener.textContent !== text) listOpener.textContent = text;
      place(listOpener, opener.hidden ? 0 : 54);
    }
  }
  document.addEventListener('selectionchange', function () {
    var s = window.getSelection();
    var range = s && s.rangeCount && !s.isCollapsed ? s.getRangeAt(0) : null;
    picked = range && !opener.hidden ? pick(range) : null;
    label();
  });
  // The page's own scripts mark and clear; a page with many exercises also changes without an event.
  ['ih:check', 'ih:reset'].forEach(function (type) {
    document.addEventListener(type, function () {
      setTimeout(refresh, 0);
    });
  });
  window.addEventListener('resize', refresh);
  setInterval(refresh, 1000);

  // ---- The panel ----

  var POS = {
    noun: 'danh từ',
    uncount: 'danh từ không đếm được',
    plural: 'danh từ số nhiều',
    verb: 'động từ',
    'phrasal verb': 'cụm động từ',
    adj: 'tính từ',
    adv: 'trạng từ',
    phrase: 'cụm từ',
    prep: 'giới từ',
    conj: 'liên từ',
  };
  var panel = null;
  var panelList = null; // the list it shows; null when it is the form for a new word

  function closePanel() {
    if (!panel) return;
    var inside = panel.contains(document.activeElement);
    var back = panelList ? listOpener : opener;
    panel.remove();
    if (panelList && panelList.stale) delete lists[panelList.key];
    panel = panelList = null;
    refresh();
    if (inside && !back.hidden) back.focus();
  }
  function posText(pos) {
    return pos
      .map(function (p) {
        return POS[p] || p;
      })
      .join(', ');
  }
  // A sentence with its word in [brackets], the word in bold.
  function sentenceLine(sentence) {
    var cut = /^([^[]*)\[(.*)\]([^\]]*)$/.exec(sentence);
    var line = el('p', cut[1]);
    line.lang = 'en';
    line.appendChild(el('strong', cut[2]));
    line.appendChild(document.createTextNode(cut[3]));
    return line;
  }
  function link(text, href) {
    var a = el('a', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  /* An empty panel with this title; fill(body, box) puts the content in. */
  function makePanel(title, fill) {
    var box = (panel = el('section', '', 'ih-words'));
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', title);
    box.addEventListener('keydown', function (e) {
      e.stopPropagation(); // not for the page's own keys
      if (e.key === 'Escape') closePanel();
    });
    var head = el('div', '', 'ih-words-head');
    head.appendChild(el('h2', title));
    var close = button('×', closePanel, 'ih-words-close');
    close.setAttribute('aria-label', 'Đóng');
    head.appendChild(close);
    var body = el('div', '', 'ih-words-body');
    box.appendChild(head);
    box.appendChild(body);
    document.body.appendChild(box);
    opener.hidden = listOpener.hidden = true;
    place(box);
    fill(body, box);
    if (!box.contains(document.activeElement)) close.focus();
  }

  function openPanel(from) {
    if (panel) return;
    pending = from;
    makePanel('Lưu từ mới', function (body, box) {
      if (page.signedIn()) form(from, body, box);
      else needsLogin(body, again);
    });
  }
  function again() {
    var from = pending;
    closePanel();
    openPanel(from);
  }

  // ---- The list ----

  var WHY = { question: 'Cần cho câu hỏi', academic: 'Từ học thuật', topic: 'Từ theo chủ đề' };

  function openList() {
    if (panel || !current) return;
    var list = (panelList = current);
    var title = list.done ? 'Từ vựng trong bài' : 'Học từ trước khi làm bài';
    makePanel(title, function (body, box) {
      box.classList.add('ih-words-wide');
      drawList(list, body, box, '');
    });
  }

  function drawList(list, body, box, news) {
    var words = list.words;
    var boxes = [];
    body.textContent = '';
    if (words.status !== 'approved')
      body.appendChild(el('p', 'Bản nháp: học viên chưa thấy danh sách này.', 'ih-words-note'));
    if (words.later)
      body.appendChild(
        el(
          'p',
          'Còn ' + words.later + ' từ liên quan đến đáp án, sẽ hiện sau khi bạn làm xong bài.',
          'ih-words-note',
        ),
      );
    var tools = el('div', '', 'ih-words-tools');
    var hide = button(
      'Ẩn nghĩa',
      function () {
        var on = !box.classList.contains('ih-words-hide');
        box.classList.toggle('ih-words-hide', on);
        rows.querySelectorAll('.ih-words-shown').forEach(function (n) {
          n.classList.remove('ih-words-shown');
        });
        hide.textContent = on ? 'Hiện tất cả nghĩa' : 'Ẩn nghĩa';
      },
      'ih-words-link',
    );
    box.classList.remove('ih-words-hide');
    tools.appendChild(hide);
    body.appendChild(tools);

    var rows = el('ul', '', 'ih-words-list');
    words.items.forEach(function (item) {
      var row = el('li');
      var head = el(words.canSave ? 'label' : 'div', '', 'ih-words-word');
      if (words.canSave && (!item.saved || item.noSentence)) {
        var tick = el('input');
        tick.type = 'checkbox';
        tick.checked = item.noSentence;
        tick.addEventListener('change', count);
        boxes.push({ tick: tick, word: item.word });
        head.appendChild(tick);
      }
      var name = el('span');
      var word = el('strong', item.word);
      word.lang = 'en';
      name.appendChild(word);
      var pos = posText(item.pos);
      name.appendChild(
        document.createTextNode((item.ipa ? ' ' + item.ipa : '') + (pos ? ' (' + pos + ')' : '')),
      );
      head.appendChild(name);
      row.appendChild(head);
      row.appendChild(
        button(
          'Xem nghĩa',
          function () {
            row.classList.add('ih-words-shown');
          },
          'ih-words-link ih-words-peek',
        ),
      );
      row.appendChild(el('p', item.meaning, 'ih-words-meaning'));
      if (item.example) {
        var line = sentenceLine(item.example);
        line.className = 'ih-words-example';
        row.appendChild(line);
      }
      row.appendChild(
        el(
          'p',
          (WHY[item.why] || '') +
            (item.noSentence ? ' · Đã lưu, chưa có câu ví dụ' : item.saved ? ' · Đã lưu' : ''),
          'ih-words-why',
        ),
      );
      rows.appendChild(row);
    });
    body.appendChild(rows);

    var foot = el('div', '', 'ih-words-foot');
    body.appendChild(foot);
    var problem = el('p', '', 'ih-words-problem');
    problem.setAttribute('role', 'alert');
    var status = el('p', news);
    status.setAttribute('role', 'status');
    foot.appendChild(status);
    foot.appendChild(problem);
    if (news) foot.appendChild(link('Học các từ đã lưu', '/portal/#/flashcards/study'));
    if (!boxes.length) {
      if (words.canSave && !news) status.textContent = 'Bạn đã lưu hết các từ này.';
      return;
    }
    if (boxes.length > 1)
      tools.appendChild(
        button(
          'Chọn tất cả',
          function () {
            var all = chosen().length < boxes.length;
            boxes.forEach(function (b) {
              b.tick.checked = all;
            });
            count();
          },
          'ih-words-link',
        ),
      );
    var save = button('', send, 'ih-words-main');
    foot.appendChild(save);
    count();

    function chosen() {
      return boxes
        .filter(function (b) {
          return b.tick.checked;
        })
        .map(function (b) {
          return b.word;
        });
    }
    function count() {
      var n = chosen().length;
      save.disabled = !n;
      save.textContent = n ? 'Lưu ' + n + ' từ vào Thẻ từ vựng' : 'Chọn từ để lưu';
      if (boxes.length > 1)
        tools.lastChild.textContent = n === boxes.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả';
    }
    function send() {
      var picks = chosen();
      problem.textContent = '';
      save.disabled = true;
      save.textContent = 'Đang lưu…';
      boxes.forEach(function (b) {
        b.tick.disabled = true;
      });
      page.call('cards.exercise.save', { url: list.url, done: list.done, words: picks }).then(
        function (r) {
          // The other phase shows what is saved too: ask again when it comes.
          delete lists[list.url + (list.done ? '|before' : '|done')];
          if (!r.full)
            words.items.forEach(function (item) {
              if (picks.indexOf(item.word) < 0) return;
              item.saved = true;
              item.noSentence = false;
            });
          if (panel !== box) return;
          if (r.full) {
            // Which ones had room is only known to the portal.
            list.stale = true;
            body.textContent = '';
            var p = el(
              'p',
              'Đã lưu ' +
                r.added +
                ' từ. Còn ' +
                r.full +
                ' từ chưa lưu được vì danh sách đã đầy. Hãy xoá bớt từ trong Thẻ từ vựng.',
            );
            p.setAttribute('role', 'status');
            body.appendChild(p);
            body.appendChild(link('Xem các từ đã lưu', '/portal/#/flashcards/mine'));
            return;
          }
          drawList(
            list,
            body,
            box,
            r.added
              ? 'Đã lưu ' + r.added + ' từ. Các từ này sẽ xuất hiện trong phần từ mới.'
              : 'Đã cập nhật các từ đã lưu.',
          );
          body.querySelector('.ih-words-foot a').focus();
        },
        function (e) {
          if (panel !== box) return;
          if (e.code === 'unauthorized')
            return needsLogin(body, function () {
              closePanel();
              openList();
            });
          boxes.forEach(function (b) {
            b.tick.disabled = false;
          });
          count();
          problem.textContent =
            e.code === 'not_found'
              ? 'Danh sách từ này vừa được gỡ xuống.'
              : 'Chưa lưu được. Hãy kiểm tra mạng rồi bấm lưu lần nữa.';
        },
      );
    }
  }

  function needsLogin(body, again) {
    body.textContent = '';
    var p = el('p', 'Hãy đăng nhập portal để lưu từ vào Thẻ từ vựng, rồi quay lại trang này. ');
    p.appendChild(link('Mở trang đăng nhập', '/portal/'));
    body.appendChild(p);
    body.appendChild(button('Đã đăng nhập', again, 'ih-words-second'));
  }
  var pending = null; // the word to go on with after signing in

  function form(from, body, box) {
    var sentence = from ? from.sentence : '';
    var f = el('form');
    f.noValidate = true;
    function field(text, max, lang) {
      var l = el('label', text);
      var input = el('input');
      input.type = 'text';
      input.maxLength = max;
      input.lang = lang;
      input.autocomplete = 'off';
      l.appendChild(input);
      f.appendChild(l);
      return input;
    }
    var word = field('Từ hoặc cụm từ', MAX.word, 'en');
    word.spellcheck = false;
    word.autocapitalize = 'off';
    word.value = from ? from.word : '';
    var hints = el('div', '', 'ih-words-hints');
    hints.setAttribute('role', 'status');
    f.appendChild(hints);
    var meaning = field('Nghĩa tiếng Việt', MAX.meaning, 'vi');
    if (sentence) {
      var quote = el('div', '', 'ih-words-sentence');
      quote.appendChild(sentenceLine(sentence));
      quote.appendChild(
        button(
          'Không lưu câu này',
          function () {
            sentence = '';
            quote.remove();
            meaning.focus();
          },
          'ih-words-link',
        ),
      );
      f.appendChild(quote);
    }
    var problem = el('p', '', 'ih-words-problem');
    problem.setAttribute('role', 'alert');
    f.appendChild(problem);
    var save = el('button', 'Lưu từ', 'ih-words-main');
    save.type = 'submit';
    f.appendChild(save);
    body.textContent = '';
    body.appendChild(f);

    function failed(e) {
      if (panel !== box) return true;
      if (e.code === 'unauthorized') {
        pending = { word: word.value, sentence: sentence };
        needsLogin(body, again);
        return true;
      }
      if (e.code === 'forbidden') {
        body.textContent = '';
        body.appendChild(el('p', 'Chỉ tài khoản học viên mới lưu được từ.'));
        return true;
      }
      return false;
    }

    // ---- What the portal knows about the word ----
    var filled = ''; // the meaning put in by a suggestion, not typed
    var asked = '';
    var timer = 0;
    function look() {
      var w = squash(word.value);
      if (w === asked) return;
      asked = w;
      hints.textContent = '';
      if (!/\p{L}/u.test(w)) return;
      page.call('cards.own.find', { word: w }).then(
        function (found) {
          if (panel !== box || asked !== w) return;
          found.saved.forEach(function (s) {
            hints.appendChild(el('p', 'Đã lưu trước đó: ' + s.word + ' – ' + s.meaning));
          });
          found.suggestions.forEach(function (s) {
            var pos = posText(s.pos);
            hints.appendChild(
              button(
                s.word + (pos ? ' (' + pos + ')' : '') + ': ' + s.meaning,
                function () {
                  word.value = asked = s.word;
                  meaning.value = filled = s.meaning;
                  save.focus();
                },
                'ih-words-hint',
              ),
            );
          });
          var best = found.suggestions[0];
          if (
            best &&
            best.word.toLowerCase() === w.toLowerCase() &&
            (!meaning.value.trim() || meaning.value === filled)
          )
            meaning.value = filled = best.meaning;
        },
        function (e) {
          // Without suggestions the word can still be saved.
          if (asked === w) failed(e);
        },
      );
    }
    word.addEventListener('input', function () {
      // A meaning that came with another word does not belong to this one.
      if (filled && meaning.value === filled) meaning.value = '';
      filled = '';
      clearTimeout(timer);
      timer = setTimeout(look, 500);
    });

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (save.disabled) return;
      var w = squash(word.value);
      var m = squash(meaning.value);
      problem.textContent = '';
      if (!/\p{L}/u.test(w) || /[[\]]/.test(w) || w.split(' ').length > MAX.words) {
        problem.textContent = 'Hãy nhập một từ hoặc cụm từ, nhiều nhất ' + MAX.words + ' từ.';
        return word.focus();
      }
      if (!m) {
        problem.textContent = 'Hãy nhập nghĩa của từ.';
        return meaning.focus();
      }
      save.disabled = true;
      save.textContent = 'Đang lưu…';
      page
        .call('cards.own.save', {
          word: w,
          meaning: m,
          example: sentence,
          url: page.url || '',
          title: squash(page.title || '').slice(0, 200),
        })
        .then(
          function (r) {
            if (panel === box) saved(r, body);
          },
          function (err) {
            if (failed(err)) return;
            save.disabled = false;
            save.textContent = 'Lưu từ';
            problem.textContent =
              err.code === 'conflict'
                ? 'Danh sách từ đã đầy. Hãy xoá bớt từ trong Thẻ từ vựng.'
                : err.code === 'invalid'
                  ? 'Từ này chưa lưu được. Hãy kiểm tra lại từ và nghĩa.'
                  : 'Chưa lưu được. Hãy kiểm tra mạng rồi bấm lưu lần nữa.';
          },
        );
    });

    if (word.value) {
      look();
      meaning.focus();
    } else word.focus();
  }

  function saved(r, body) {
    pending = null;
    body.textContent = '';
    var p = el(
      'p',
      r.added
        ? 'Đã lưu “' + r.word.word + '”. Từ này sẽ xuất hiện trong phần từ mới của Thẻ từ vựng.'
        : '“' + r.word.word + '” đã có trong danh sách từ.',
    );
    p.setAttribute('role', 'status');
    body.appendChild(p);
    body.appendChild(link('Xem các từ đã lưu', '/portal/#/flashcards/mine'));
    var done = button('Xong', closePanel, 'ih-words-main');
    body.appendChild(done);
    done.focus();
  }

  refresh();
})();
