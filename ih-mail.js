// "Send my result to the teacher" for the practice and test pages. A page calls ihMail(options)
// where it used to call fetch() on a mail-forwarding service with a key written in the page: the
// same options (a FormData or a JSON body) go to the portal server, which e-mails the teacher.
// The answer looks like the old one: status 200 and { success: true } when it was received.
(function () {
  'use strict';
  var API_URL =
    'https://script.google.com/macros/s/AKfycbwKm1zvqca2-WO20f49M4mNW2qn9Aq4uxJZ3_bnQrErWPL5TN4jHycXZUQBDJ1W7wWg/exec';
  // Settings of the old mail service that are not part of the message.
  var SKIP = { access_key: true, redirect: true, ccemail: true };

  function fieldsOf(body) {
    var out = [];
    function add(name, value) {
      if (SKIP[name] || value === undefined || value === null || out.length >= 60) return;
      var text = typeof value === 'string' ? value : JSON.stringify(value);
      out.push({ name: String(name).slice(0, 100), value: text.slice(0, 40000) });
    }
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      body.forEach(function (value, name) {
        if (typeof value === 'string') add(name, value);
      });
    } else {
      var data = typeof body === 'string' ? JSON.parse(body) : body || {};
      Object.keys(data).forEach(function (name) {
        add(name, data[name]);
      });
    }
    return out;
  }

  function answer(status, success, message) {
    var data = { success: success, message: message };
    return {
      ok: success,
      status: status,
      json: function () {
        return Promise.resolve(data);
      },
    };
  }

  function post(request, retry) {
    return fetch(API_URL, {
      method: 'POST',
      // text/plain needs no CORS preflight, which Apps Script cannot answer.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: request,
      redirect: 'follow',
      credentials: 'omit',
    })
      .then(function (res) {
        return res.json();
      })
      .then(function (out) {
        if (out.ok) return answer(200, true, 'Sent');
        // Many students finishing at once: try once more before saying it failed.
        if (out.error.code === 'busy' && retry) {
          return new Promise(function (done) {
            setTimeout(done, 3000);
          }).then(function () {
            return post(request, false);
          });
        }
        var status = out.error.code === 'rate_limited' ? 429 : 400;
        return answer(status, false, out.error.message);
      });
  }

  // A network failure rejects, as fetch does.
  window.ihMail = function (options) {
    return new Promise(function (resolve) {
      resolve(
        JSON.stringify({
          action: 'page.mail',
          payload: { page: location.pathname.slice(0, 300), fields: fieldsOf(options.body) },
        }),
      );
    }).then(function (request) {
      return post(request, true);
    });
  };
})();
