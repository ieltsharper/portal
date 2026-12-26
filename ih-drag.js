/* Gap fills with a word box: drag a word from the box into the gap, or tap the word and then the gap.
   The page's own <select> stays in place, out of sight, and still holds the answer, so marking,
   saving, trying again and sending work exactly as before. */
(function () {
  "use strict";
  if (window.ihDrag) return;
  window.ihDrag = true;
  var SHEET = (document.currentScript && document.currentScript.src || "https://ieltsharper.github.io/portal/ih-drag.js").replace(/\.js(\?.*)?$/, ".css$1");

  var BOX_ITEMS = ".option-list dl > div, .option-list li, .box > .w, ul.legend > li, ul.reflist > li, .qblock ul.opts > li, td.ihd-word, th.ihd-word";
  var INSTRUCTIONS = ".instr, #questionInstructions, .qinst";
  var BLOCKS = "section.q-group, .qblock";
  var FIXED = /^(true|false|not given|yes|no)$/i;
  var picked = null; /* the word tapped and waiting for a gap: {state, value} */
  var drag = null;
  var justDragged = false;
  var states = [];

  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function all(sel, root) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function make(tag, cls, text) {
    var el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  }

  /* a style sheet beside this script, not a <style> element: the reading and mock pages refuse those */
  function style() {
    var el = document.createElement("link");
    el.rel = "stylesheet";
    el.href = SHEET;
    document.head.appendChild(el);
  }

  /* the part of the page that one instruction and one word box belong to */
  function groupOf(select) {
    /* a summary may have its own title, so the question block comes first; a block never
       borrows the instruction of the one above it */
    var block = select.closest(BLOCKS);
    if (block) return block;
    for(var a = select.parentElement; a && !/^(BODY|MAIN|HTML)$/.test(a.tagName); a = a.parentElement) {
      if (a.querySelector(":scope > h3") || a.querySelector(INSTRUCTIONS)) return a;
    }
    return null;
  }
  function instructionText(group) {
    var parts = all(INSTRUCTIONS, group);
    var head = group.querySelector(":scope > h3");
    if (head) parts.push(head);
    return clean(parts.map(function (p) { return p.textContent; }).join(" "));
  }
  function choices(select) {
    return Array.prototype.slice.call(select.options).filter(function (o) { return o.value !== ""; });
  }
  /* some word boxes are tables: every cell is a letter and its words */
  function markCells(group) {
    all("table", group).forEach(function (table) {
      if (table.querySelector("select, input")) return;
      var cells = all("td, th", table).filter(function (c) { return clean(c.textContent); });
      if (cells.length > 2 && cells.every(function (c) { return /^[A-Z][.)]\s+\S/.test(clean(c.textContent)); })) {
        cells.forEach(function (c) { c.classList.add("ihd-word"); });
      }
    });
  }
  function boxItems(group) {
    markCells(group);
    /* the choices of a multiple-choice question are not a word box */
    return all(BOX_ITEMS, group).filter(function (item) { return !item.querySelector("input, select"); });
  }
  /* "complete the summary / paragraph / flow chart ..." with a list of words to choose from */
  function wanted(group, selects) {
    var text = instructionText(group);
    if (!/complet/i.test(text) || /ending/i.test(text)) return false;
    var values = selects.reduce(function (acc, s) {
      return acc.concat(choices(s).map(function (o) { return clean(o.textContent); }));
    }, []);
    if (!values.length || values.every(function (v) { return FIXED.test(v); })) return false;
    var words = values.some(function (v) { return v.length > 2; });
    var box = boxItems(group)[0];
    return words ? !!box || /box|list|words|phrase/i.test(text) : !!box;
  }

  function itemKey(item) {
    var mark = item.querySelector("dt, b");
    if (mark) return clean(mark.textContent);
    var text = clean(item.textContent), letter = /^([A-Z])[.)]\s/.exec(text);
    return letter ? letter[1] : text;
  }
  function itemLabel(item) {
    var dt = item.querySelector("dt"), dd = item.querySelector("dd");
    return dt && dd ? clean(dt.textContent) + " " + clean(dd.textContent) : clean(item.textContent);
  }

  function setup(group, selects) {
    var values = [];
    var names = {};
    selects.forEach(function (s) {
      choices(s).forEach(function (o) {
        if (!(o.value in names)) { values.push(o.value); names[o.value] = clean(o.textContent); }
      });
    });
    var answers = selects.map(function (s) { return s.getAttribute("data-ans"); }).filter(Boolean);
    var state = {
      group: group, slots: [], chips: [], labels: {},
      reuse: /more than once/i.test(instructionText(group)) ||
        answers.some(function (a, i) { return answers.indexOf(a) !== i; }),
    };

    var found = {};
    boxItems(group).forEach(function (item) {
      var key = itemKey(item), whole = clean(item.textContent);
      values.forEach(function (v) {
        if (!found[v] && (v === key || v === whole || names[v] === whole)) found[v] = item;
      });
    });
    var complete = values.every(function (v) { return found[v]; });

    var anchor;
    if (complete) {
      values.forEach(function (v) {
        state.labels[v] = itemLabel(found[v]);
        addChip(state, found[v], v);
      });
      anchor = found[values[0]].closest(".option-list, .box, ul.legend, ul.reflist, ul.opts, .tablewrap, table") || found[values[0]];
    } else {
      var bank = make("div", "ihd-bank");
      values.forEach(function (v) {
        state.labels[v] = names[v];
        var chip = make("button", "", names[v]);
        chip.type = "button";
        bank.appendChild(chip);
        addChip(state, chip, v);
      });
      var first = selects[0];
      while (first.parentElement !== group) first = first.parentElement;
      group.insertBefore(bank, first);
      /* the line that only spells the same words out again is put away (hidden, not removed) */
      all(":scope > .opts, p", group).forEach(function (line) {
        if (line.tagName === "P" && !/^word list\s*:/i.test(clean(line.textContent))) return;
        if (!line.querySelector("button, input, select")) line.classList.add("ihd-hidden");
      });
      anchor = bank;
    }
    anchor.parentNode.insertBefore(
      make("p", "ihd-hint"), anchor);
    return state;
  }

  function addChip(state, el, value) {
    el.classList.add("ihd-chip");
    if (el.tagName !== "BUTTON") { el.setAttribute("role", "button"); el.tabIndex = 0; }
    el.setAttribute("aria-pressed", "false");
    var chip = { el: el, value: value };
    state.chips.push(chip);
    el.addEventListener("pointerdown", function (e) { begin(e, state, value, null); });
    el.addEventListener("click", function () {
      if (justDragged || holderLocked(state, value)) return;
      picked = picked && picked.state === state && picked.value === value ? null : { state: state, value: value };
      paint();
    });
    el.addEventListener("keydown", function (e) {
      if (el.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
    });
  }

  function enhance(select, state) {
    select.setAttribute("data-ihd", "1");
    select.classList.add("ihd-src");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    var button = make("button", "ihd-slot");
    button.type = "button";
    select.parentNode.insertBefore(button, select);
    var slot = { select: select, button: button, state: state };
    button.ihd = slot;
    state.slots.push(slot);

    /* the page sets answers from its own code too (restore, reset), so follow every change */
    ["value", "selectedIndex"].forEach(function (name) {
      var base = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, name);
      Object.defineProperty(select, name, {
        configurable: true,
        get: function () { return base.get.call(this); },
        set: function (v) { base.set.call(this, v); paint(); },
      });
    });
    select.focus = function (o) { button.focus(o); };
    select.scrollIntoView = function (o) { button.scrollIntoView(o); };
    select.addEventListener("change", paint);
    new MutationObserver(paint).observe(select, { attributes: true, attributeFilter: ["class", "disabled"] });
    var wrap = select.parentElement;
    new MutationObserver(paint).observe(wrap, { attributes: true, attributeFilter: ["class"] });

    button.addEventListener("focus", function () {
      select.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    button.addEventListener("pointerdown", function (e) {
      if (select.value && !locked(slot)) begin(e, state, select.value, slot);
    });
    button.addEventListener("click", function (e) {
      e.preventDefault();
      if (justDragged || locked(slot)) return;
      if (picked && picked.state === state) { place(state, picked.value, slot); picked = null; }
      else if (select.value) put(slot, "");
      paint();
    });
    button.addEventListener("keydown", function (e) {
      if ((e.key === "Delete" || e.key === "Backspace") && !locked(slot)) { e.preventDefault(); put(slot, ""); }
    });
  }

  function locked(slot) { return slot.select.matches(":disabled"); }
  function holderLocked(state, value) {
    return !state.reuse && state.slots.some(function (s) { return s.select.value === value && locked(s); });
  }
  function put(slot, value) {
    if (slot.select.value === value) return;
    slot.select.value = value;
    slot.select.dispatchEvent(new Event("input", { bubbles: true }));
    slot.select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  /* a word goes into a gap; unless it may be used twice it leaves the gap it was in */
  function place(state, value, slot) {
    if (locked(slot) || holderLocked(state, value)) return;
    if (!choices(slot.select).some(function (o) { return o.value === value; })) return;
    if (!state.reuse) state.slots.forEach(function (s) {
      if (s !== slot && s.select.value === value) put(s, "");
    });
    put(slot, value);
  }

  function paint() {
    states.forEach(function (state) {
      var used = {};
      state.slots.forEach(function (slot) {
        var select = slot.select, button = slot.button, value = select.value;
        if (value) used[value] = true;
        var marks = Array.prototype.filter.call(select.classList, function (c) { return c !== "gap" && c !== "ihd-src"; });
        var over = button.classList.contains("ihd-over") ? " ihd-over" : "";
        var cls = ["ihd-slot"].concat(value ? ["ihd-full"] : [], marks).join(" ") + over;
        if (button.className !== cls) button.className = cls;
        var label = value ? state.labels[value] || value : "";
        if (button.textContent !== label) button.textContent = label;
        button.disabled = select.disabled;
        button.setAttribute("aria-label", (select.getAttribute("aria-label") || "Gap") + ": " + (label || "empty"));
      });
      state.chips.forEach(function (chip) {
        var on = !!(picked && picked.state === state && picked.value === chip.value);
        chip.el.classList.toggle("ihd-used", !state.reuse && !!used[chip.value]);
        chip.el.classList.toggle("ihd-picked", on);
        chip.el.setAttribute("aria-pressed", String(on));
      });
    });
  }

  /* ---- dragging, with the mouse or a finger ---- */
  function begin(e, state, value, from) {
    if (e.button > 0 || holderLocked(state, value) && !from) return;
    drag = { state: state, value: value, from: from, id: e.pointerId, x: e.clientX, y: e.clientY, ghost: null, over: null };
  }
  /* dragging a word must not select text on the way, or the highlighter would mark it */
  document.addEventListener("selectstart", function (e) { if (drag) e.preventDefault(); }, true);
  function slotAt(x, y) {
    var el = document.elementFromPoint(x, y);
    var button = el && el.closest ? el.closest(".ihd-slot") : null;
    var slot = button && button.ihd;
    return slot && slot.state === drag.state && !locked(slot) ? slot : null;
  }
  function hover(slot) {
    if (drag.over && drag.over !== slot) drag.over.button.classList.remove("ihd-over");
    drag.over = slot;
    if (slot) slot.button.classList.add("ihd-over");
  }
  /* near the top or bottom edge the page, or the scrolling panel under the pointer, moves on */
  function autoScroll() {
    if (!drag || !drag.ghost) return;
    var y = drag.y, step = 0, under = document.elementFromPoint(drag.x, y), box = null;
    for (var a = under; a && a !== document.body; a = a.parentElement) {
      if (a.scrollHeight > a.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(a).overflowY)) { box = a; break; }
    }
    var area = box ? box.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    if (y < area.top + 60) step = -10;
    else if (y > area.bottom - 60) step = 10;
    if (step) {
      if (box) box.scrollTop += step; else window.scrollBy(0, step);
      hover(slotAt(drag.x, y));
    }
    requestAnimationFrame(autoScroll);
  }
  window.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 7) return;
      drag.ghost = make("div", "ihd-ghost", drag.state.labels[drag.value] || drag.value);
      document.body.appendChild(drag.ghost);
      requestAnimationFrame(autoScroll);
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.ghost.style.left = e.clientX + "px";
    drag.ghost.style.top = e.clientY + "px";
    hover(slotAt(e.clientX, e.clientY));
    e.preventDefault();
  }, { passive: false });
  function finish(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    if (d.ghost) {
      var target = cancelled ? null : slotAt(e.clientX, e.clientY);
      hover(null);
      d.ghost.remove();
      if (target && d.from && target !== d.from) {
        var other = target.select.value;
        put(d.from, other);
        put(target, d.value);
      } else if (target && !d.from) {
        place(d.state, d.value, target);
      } else if (!target && d.from && !cancelled) {
        put(d.from, "");
      }
      picked = null;
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 50);
    }
    drag = null;
    paint();
  }
  window.addEventListener("pointerup", function (e) { finish(e, false); });
  window.addEventListener("pointercancel", function (e) { finish(e, true); });

  /* ---- find the gap fills, now and whenever the page draws new ones ---- */
  function scan() {
    states = states.filter(function (st) {
      st.slots = st.slots.filter(function (s) { return s.select.isConnected; });
      return st.slots.length > 0;
    });
    var groups = [], lists = [];
    all("select:not([data-ihd])", document.body).forEach(function (select) {
      var group = groupOf(select);
      if (!group) return;
      var i = groups.indexOf(group);
      if (i < 0) { groups.push(group); lists.push([select]); } else lists[i].push(select);
    });
    groups.forEach(function (group, i) {
      if (!wanted(group, lists[i])) return;
      all(":scope .ihd-bank, :scope .ihd-hint", group).forEach(function (old) { old.remove(); });
      var state = setup(group, lists[i]);
      states.push(state);
      lists[i].forEach(function (select) { enhance(select, state); });
    });
    paint();
  }

  function start() {
    style();
    scan();
    var queued = false;
    new MutationObserver(function (changes) {
      if (queued) return;
      var fresh = changes.some(function (c) {
        return Array.prototype.some.call(c.addedNodes, function (n) {
          return n.nodeType === 1 && (n.tagName === "SELECT" || n.querySelector("select:not([data-ihd])"));
        });
      });
      if (!fresh) return;
      queued = true;
      setTimeout(function () { queued = false; scan(); }, 0);
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener("reset", function () { setTimeout(paint, 0); }, true);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
