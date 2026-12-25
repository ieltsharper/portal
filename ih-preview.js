/* IELTS Harper – the teacher's preview of a mock test (?review=preview), loaded by ih-mock.js.
   All parts can be read and the recordings played as often as wanted; there is no clock, nothing is
   saved and nothing can be sent. Only for a teacher signed in to the portal on this browser. */
(function () {
  'use strict';

  var page = window.IHPage;
  var mock = window.IHMock;
  if (!page || !mock) return;

  var who = document.getElementById('gate-who');
  if (who) who.textContent = 'Đang mở bản xem trước…';

  function el(tag, props, text) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      node.setAttribute(k, props[k]);
    });
    if (text) node.textContent = text;
    return node;
  }

  function open() {
    mock.show({});
    ['submit-btn', 'check-wrap', 'audio-state'].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) node.style.display = 'none';
    });
    var answered = document.querySelector('.toolbar .answered');
    if (answered) answered.style.display = 'none';

    var listening = document.body.getAttribute('data-section') === 'listening';
    var actions = document.querySelector('.toolbar .actions');
    if (actions) {
      actions.appendChild(
        el('span', { class: 'answered' }, 'Xem trước – không tính giờ, không lưu'),
      );
      var other = el(
        'a',
        {
          class: 'btn btn-primary',
          href: (listening ? 'reading' : 'listening') + '.html?review=preview',
        },
        listening ? 'Xem Reading' : 'Xem Listening',
      );
      actions.appendChild(other);
    }

    var audio = document.getElementById('aud');
    var files = audio ? (audio.getAttribute('data-parts') || '').split(',') : [];
    var players = [];
    Array.prototype.forEach.call(
      document.querySelectorAll('#qpane .part[data-part]'),
      function (part) {
        var file = files[+part.getAttribute('data-part') - 1];
        if (!listening || !file) return;
        var player = el('audio', { controls: '', preload: 'metadata', src: file });
      // Set one by one: the mock page's security policy refuses a style attribute.
      player.style.display = 'block';
      player.style.width = '100%';
      player.style.margin = '8px 0 14px';
        player.addEventListener('play', function () {
          players.forEach(function (p) {
            if (p !== player) p.pause();
          });
        });
        players.push(player);
        var head = part.querySelector('.part-h');
        part.insertBefore(player, head ? head.nextSibling : part.firstChild);
      },
    );
  }

  // Only the staff may ask for the class list, so this tells a teacher from a student.
  page.call('library.classes').then(open, function () {
    if (who) who.textContent = 'Chỉ giáo viên đã đăng nhập portal trên máy này mới xem trước được.';
  });
})();
