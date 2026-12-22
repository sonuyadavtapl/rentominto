  /* Reveals the hero even if a CDN script fails to load. */
  requestAnimationFrame(function () { requestAnimationFrame(function () { var h = document.querySelector('.hero'); if (h) { h.classList.add('is-ready'); } }); });

(function ($) {
  'use strict';
  if (!$) { document.documentElement.classList.add('failsafe'); return; }

  /* ======================================================================
     1. Settings: edit these once
     ====================================================================== */
  var CONFIG = {
    brand: 'RentoMinto',
    phone: '+919372942347',
    whatsapp: '919372942347',            // country code + number, no "+"
    // Google Apps Script web-app URL (doPost) to log enquiries in Google Sheets.
    // Fields sent: need, name, phone, city, model, space, duration, message, pace, weight,
    // form, page, referrer, submitted_at, utm_source/medium/campaign/term/content, gclid, fbclid.
    // Leave empty and the form sends the enquiry to WhatsApp instead.
    leadEndpoint: ''
  };

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $win = $(window), $doc = $(document), $body = $('body');

  /* ======================================================================
     2. Helpers
     ====================================================================== */
  window.dataLayer = window.dataLayer || [];
  function track(event, params) { window.dataLayer.push($.extend({ event: event }, params || {})); }
  function waUrl(text) { return 'https://wa.me/' + CONFIG.whatsapp + (text ? '?text=' + encodeURIComponent(text) : ''); }
  function scrollMode() { return reduceMotion ? 'auto' : 'smooth'; }
  function hpText(hp) { return hp.toFixed(1); }
  function fmtPhone(d) { return d.slice(0, 5) + ' ' + d.slice(5); }
  function pad(n, len, ch) { var s = String(n); while (s.length < len) { s = ch + s; } return s; }
  var NB = ' ';

  /* Every product card carries its own data, so the HTML stays the single source of truth. */
  var ALL = $('.tm-card').map(function (i) {
    var d = this.dataset, $img = $(this).find('.tm-media img');
    return {
      el: this, order: i, model: d.model, name: d.name, kind: d.kind, tags: (d.tags || '').split(' ').filter(Boolean),
      hp: parseFloat(d.hp) || 0, hpNote: d.hpNote || '', kg: +d.kg || 0, smax: parseFloat(d.smax) || 0, len: +d.len || 0, wid: +d.wid || 0,
      feature: d.feature || '', walkOnly: d.walkOnly === '1', why: d.why || '',
      img: 'img/products/' + d.model + '.webp', thumb: 'img/products/' + d.model + '-600.webp', alt: $img.attr('alt')
    };
  }).get();
  var MODELS = ALL.filter(function (m) { return m.kind === 'treadmill' && m.kg; });
  function findModel(code) { for (var i = 0; i < ALL.length; i++) { if (ALL[i].model === code) { return ALL[i]; } } return null; }
  function modelLabel(code) { var m = findModel(code); return m ? m.model + ' ' + m.name : code; }
  function kindWord(code) { return { TR: 'treadmill', CY: 'cycle', EL: 'cross trainer' }[String(code).slice(0, 2)] || 'machine'; }
  function maxOf(key) { return Math.max.apply(null, MODELS.map(function (m) { return m[key]; })); }

  /* Filter counts and the forms' equipment lists are read from the cards,
     so pasting in a new card is all it takes to add a machine. */
  $('.js-chips').each(function () {
    var $cardsIn = $($(this).attr('data-grid')).children('.tm-card');
    $(this).find('.chip').each(function () {
      var f = this.getAttribute('data-filter');
      if (f === 'fit') { return; }
      $(this).find('.count').text($cardsIn.filter(function () { return f === 'all' || (' ' + (this.getAttribute('data-tags') || '') + ' ').indexOf(' ' + f + ' ') > -1; }).length);
    });
  });
  $('[data-count-of]').each(function () {
    var $grid = $($(this).attr('data-count-of'));
    if ($grid.length) { $(this).text($grid.children('.tm-card').length); }
  });
  var hasAllKinds = $('.tm-card[data-kind="treadmill"]').length && $('.tm-card[data-kind="cycle"]').length && $('.tm-card[data-kind="cross"]').length;
  if (hasAllKinds) {
    $('.js-lead-form select[name="model"]').each(function () {
      var $sel = $(this).empty().append($('<option>').val('Help me choose').text('Help me choose'));
      [['treadmill', 'Treadmills'], ['cycle', 'Cycles'], ['cross', 'Cross trainers']].forEach(function (g) {
        var items = ALL.filter(function (m) { return m.kind === g[0]; });
        if (!items.length) { return; }
        var $grp = $('<optgroup>').attr('label', g[1]);
        items.forEach(function (m) { $grp.append($('<option>').val(m.model).text(m.model + ' ' + m.name)); });
        $sel.append($grp);
      });
    });
  }

  /* ======================================================================
     3. WhatsApp + call links, tracking
     ====================================================================== */
  var DEFAULT_WA = 'Hi ' + CONFIG.brand + ', I would like to rent fitness equipment. Please share the options and rent.';
  $('.js-wa').each(function () {
    var model = this.getAttribute('data-wa-model');
    var text = this.getAttribute('data-wa-text') ||
      (model ? 'Hi ' + CONFIG.brand + ', I am interested in renting the ' + modelLabel(model) + '. Please share the rent and availability.' : DEFAULT_WA);
    this.href = waUrl(text); this.target = '_blank'; this.rel = 'noopener';
  });
  $doc.on('click', '.js-wa, .js-success-wa, .js-city-wa', function () {
    track('whatsapp_click', { location: this.getAttribute('data-track') || 'form-success', model: this.getAttribute('data-wa-model') || '' });
  });
  $doc.on('click', 'a[href^="tel:"]', function () { track('call_click', { location: this.getAttribute('data-track') || 'page' }); });

  /* ======================================================================
     4. Header, reading progress, active nav, rental steps
     ====================================================================== */
  var header = document.querySelector('.site-header');
  var progressEl = document.querySelector('.progress-line');
  var stepsEl = document.querySelector('.js-steps');
  var stepItems = stepsEl ? Array.prototype.slice.call(stepsEl.querySelectorAll('.step')) : [];
  var ticking = false;
  function updateSteps() {
    if (!stepsEl) { return; }
    var r = stepsEl.getBoundingClientRect(), vh = window.innerHeight;
    var p = reduceMotion ? 1 : Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (vh * 0.25 + r.height)));
    stepsEl.style.setProperty('--progress', p.toFixed(3));
    var h = stepsEl.offsetHeight || 1;
    stepItems.forEach(function (s) { s.classList.toggle('is-reached', p > 0 && p >= (s.offsetTop / h)); });
  }
  function onScroll() {
    if (ticking) { return; }
    ticking = true;
    requestAnimationFrame(function () {
      var y = window.pageYOffset || document.documentElement.scrollTop;
      if (header) { header.classList.toggle('is-scrolled', y > 8); }
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (progressEl) { progressEl.style.setProperty('--p', max > 0 ? Math.min(1, y / max).toFixed(4) : 0); }
      updateSteps();
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
  var $hashLinks = $('.main-nav > a[href^="#"]');
  if ('IntersectionObserver' in window && $hashLinks.length) {
    var navIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) { return; }
        var id = e.target.id;
        var map = { finder: 'home', categories: 'home', treadmills: '', cycles: '', 'cross-trainers': '', 'gym-setup': '', service: '' };
        var targetHref = (id in map) ? (map[id] ? '#' + map[id] : '') : '#' + id;
        $hashLinks.removeClass('is-active').removeAttr('aria-current');
        if (targetHref) {
          $hashLinks.filter('[href="' + targetHref + '"]').addClass('is-active').attr('aria-current', 'true');
        }
        $('#navEquip .nav-drop-btn').toggleClass('is-active', !map[id] && id in map);
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $('#home, #finder, #about, #cities, #categories, #treadmills, #cycles, #cross-trainers, #gym-setup, #service, #faq, #enquiry').each(function () { navIO.observe(this); });
  }
  /* Accessible click / keyboard toggle for Equipment dropdown */
  var $drop = $('#navEquip'), $dropBtn = $drop.find('.nav-drop-btn');
  function closeDrop() { $drop.removeClass('is-open'); $dropBtn.attr('aria-expanded', 'false'); }
  $dropBtn.on('click', function (e) {
    e.stopPropagation();
    var open = !$drop.hasClass('is-open');
    $drop.toggleClass('is-open', open);
    $dropBtn.attr('aria-expanded', String(open));
  });
  $drop.on('click', '.nav-drop-item', closeDrop);
  $doc.on('click', function (e) { if (!$(e.target).closest('#navEquip').length) { closeDrop(); } });
  $doc.on('keydown', function (e) { if (e.key === 'Escape') { closeDrop(); } });
  var menuEl = document.getElementById('menu');
  if (menuEl) {
    $(menuEl).on('click', '.offcanvas-nav a', function (e) {
      var href = this.getAttribute('href') || '';
      if (href.charAt(0) !== '#') { return; }
      var target = document.querySelector(href);
      if (!target) { return; }
      e.preventDefault();
      menuEl.addEventListener('hidden.bs.offcanvas', function () { target.scrollIntoView({ behavior: scrollMode(), block: 'start' }); }, { once: true });
      bootstrap.Offcanvas.getOrCreateInstance(menuEl).hide();
    });
    $(menuEl).on('click', '.js-menu-quote', function () {
      menuEl.addEventListener('hidden.bs.offcanvas', function () { openQuote('', 'rent', 'menu'); }, { once: true });
      bootstrap.Offcanvas.getOrCreateInstance(menuEl).hide();
    });
  }

  /* ======================================================================
     5. Hero city rotator
     ====================================================================== */
  var rot = document.querySelector('.js-rot'), rotIdx = 0, rotTimer = 0, heroVisible = true;
  var rotCount = rot ? rot.children.length : 0;
  function rotTick() {
    rotIdx = (rotIdx + 1) % rotCount;
    rot.style.transform = 'translateY(' + (-rotIdx) + 'em)';
  }
  /* Shrink the city line just enough that the longest name fits the column. */
  function fitRot() {
    if (!rot) { return; }
    var box = rot.parentNode; box.style.fontSize = '';
    var cs = getComputedStyle(box), avail = box.clientWidth - (parseFloat(cs.paddingRight) || 0), widest = 0;
    Array.prototype.forEach.call(rot.children, function (s) { var r = document.createRange(); r.selectNodeContents(s); widest = Math.max(widest, r.getBoundingClientRect().width); });
    if (avail > 0 && widest > avail) { box.style.fontSize = (parseFloat(cs.fontSize) * avail / widest).toFixed(2) + 'px'; }
  }
  fitRot();
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(fitRot); }
  $win.on('resize', fitRot);
  function rotStart() { if (rot && !reduceMotion && !rotTimer && heroVisible && !document.hidden) { rotTimer = setInterval(rotTick, 2600); } }
  function rotStop() { clearInterval(rotTimer); rotTimer = 0; }

  /* ======================================================================
     6. Seven-segment LED display
     ====================================================================== */
  var SEG_MAP = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
  var SEG_POLY = {
    a: '5,3.5 8.5,0 31.5,0 35,3.5 31.5,7 8.5,7', b: '36.5,5 40,8.5 40,31 36.5,34.5 33,31 33,8.5',
    c: '36.5,37.5 40,41 40,63.5 36.5,67 33,63.5 33,41', d: '5,68.5 8.5,65 31.5,65 35,68.5 31.5,72 8.5,72',
    e: '3.5,37.5 7,41 7,63.5 3.5,67 0,63.5 0,41', f: '3.5,5 7,8.5 7,31 3.5,34.5 0,31 0,8.5', g: '5,36 8.5,32.5 31.5,32.5 35,36 31.5,39.5 8.5,39.5'
  };
  var DIGIT_SVG = '<svg class="seg-digit" viewBox="0 0 40 72" aria-hidden="true">' +
    'abcdefg'.split('').map(function (k) { return '<polygon class="s" data-s="' + k + '" points="' + SEG_POLY[k] + '"/>'; }).join('') + '</svg>';
  var DOT_SVG = '<svg class="seg-sep" viewBox="0 0 8 72" aria-hidden="true"><circle class="s on" cx="4" cy="68.5" r="3.6"/></svg>';
  var COLON_SVG = '<svg class="seg-sep" viewBox="0 0 8 72" aria-hidden="true"><circle class="s on" cx="4" cy="22" r="3.6"/><circle class="s on" cx="4" cy="50" r="3.6"/></svg>';
  function buildSeg(el) {
    if (!el) { return; }
    var fmt = el.getAttribute('data-format') || 'dd', html = '';
    for (var i = 0; i < fmt.length; i++) { var ch = fmt.charAt(i); html += ch === 'd' ? DIGIT_SVG : (ch === ':' ? COLON_SVG : DOT_SVG); }
    el.innerHTML = html;
    el._digits = $(el).find('.seg-digit').map(function () {
      var parts = {}; $(this).find('polygon').each(function () { parts[this.getAttribute('data-s')] = this; }); return parts;
    }).get();
    el._last = null;
  }
  function setSeg(el, str) {
    if (!el || el._last === str) { return; }
    el._last = str;
    for (var i = 0; i < el._digits.length; i++) {
      var on = SEG_MAP[str.charAt(i)] || '', parts = el._digits[i];
      for (var k in parts) { if (parts.hasOwnProperty(k)) { parts[k].classList.toggle('on', on.indexOf(k) > -1); } }
    }
  }

  /* ======================================================================
     7. Console: belt engine, readouts, treadmill finder
     ====================================================================== */
  var segSpeed = document.getElementById('segSpeed'), segTime = document.getElementById('segTime');
  var segDist = document.getElementById('segDist'), segWeight = document.getElementById('segWeight');
  [segSpeed, segTime, segDist, segWeight].forEach(buildSeg);

  function byCompactThenCapacity(a, b) {
    var ca = (a.walkOnly ? 0 : a.tags.indexOf('compact') > -1 ? 1 : 2), cb = (b.walkOnly ? 0 : b.tags.indexOf('compact') > -1 ? 1 : 2);
    return ca - cb || a.kg - b.kg || a.order - b.order;
  }
  function byCapacity(a, b) { return a.kg - b.kg || a.hp - b.hp || a.order - b.order; }
  function byPower(a, b) { return b.hp - a.hp || b.len - a.len || a.order - b.order; }
  var PACE = {
    walk: { speed: 5, lean: '0deg', word: 'walking', sort: byCompactThenCapacity, ok: function () { return true; } },
    jog: { speed: 8, lean: '-4deg', word: 'jogging', sort: byCapacity, ok: function (m) { return !m.walkOnly && m.smax >= 12 && m.hp >= 4 && m.len >= 1200; } },
    run: { speed: 12, lean: '-8deg', word: 'running', sort: byPower, ok: function (m) { return !m.walkOnly && m.smax >= 16 && m.hp >= 5 && m.len >= 1250; } }
  };
  var state = { pace: 'walk', weight: 70, running: true, touched: false, matches: [], best: null, word: '' };
  var heroEl = document.querySelector('.hero'), machineEl = document.querySelector('.machine');
  var strip = document.querySelector('.deck-strip');
  var PX_PER_KMH = 12;
  var engine = { speed: 0, offset: 0, elapsed: 0, dist: 0, last: 0, raf: 0, half: 0, visible: true, booted: false };

  function speedDigits(v) { return pad(pad(Math.round(v * 10), 2, '0'), 3, ' '); }
  function renderReadouts() {
    var secs = Math.floor(engine.elapsed);
    setSeg(segSpeed, speedDigits(engine.speed));
    setSeg(segTime, pad(Math.floor(secs / 60) % 100, 2, '0') + pad(secs % 60, 2, '0'));
    setSeg(segDist, pad(Math.floor(engine.dist * 100) % 1000, 3, '0'));
  }
  function renderStatic() { setSeg(segSpeed, speedDigits(PACE[state.pace].speed)); setSeg(segTime, '0000'); setSeg(segDist, '000'); }
  function measureStrip() { engine.half = strip ? strip.scrollHeight / 2 : 0; }
  function frame(t) {
    var dt = engine.last ? Math.min(0.05, (t - engine.last) / 1000) : 0;
    engine.last = t;
    var target = state.running ? PACE[state.pace].speed : 0;
    engine.speed += (target - engine.speed) * (1 - Math.exp(-dt * 2.4));
    if (Math.abs(target - engine.speed) < 0.01) { engine.speed = target; }
    if (state.running) { engine.elapsed += dt; }
    engine.dist += engine.speed * dt / 3600;
    if (engine.half) {
      engine.offset = (engine.offset + engine.speed * PX_PER_KMH * dt) % engine.half;
      strip.style.transform = 'translate3d(0,' + (engine.offset - engine.half).toFixed(2) + 'px,0)';
    }
    renderReadouts();
    engine.raf = requestAnimationFrame(frame);
  }
  function startEngine() { if (reduceMotion || engine.raf || !engine.booted || !engine.visible || document.hidden) { return; } engine.last = 0; engine.raf = requestAnimationFrame(frame); }
  function stopEngine() { if (engine.raf) { cancelAnimationFrame(engine.raf); engine.raf = 0; } }

  var $weight = $('#weight');
  function paintWeight() {
    if (!$weight.length) { return; }
    var el = $weight[0], min = +el.min, max = +el.max;
    el.style.setProperty('--fill', ((state.weight - min) / (max - min) * 100).toFixed(2) + '%');
    el.setAttribute('aria-valuetext', state.weight + ' kg');
    setSeg(segWeight, pad(state.weight, 3, ' '));
  }
  function bootConsole() {
    if (!machineEl || !segSpeed) { return; }
    measureStrip(); paintWeight();
    if (reduceMotion) { engine.booted = true; renderStatic(); return; }
    [segSpeed, segTime, segDist, segWeight].forEach(function (el) { setSeg(el, '8888'); });
    setTimeout(function () { [segSpeed, segTime, segDist].forEach(function (el) { setSeg(el, '    '); }); paintWeight(); }, 700);
    setTimeout(function () { engine.booted = true; startEngine(); }, 1000);
  }
  if ('IntersectionObserver' in window) {
    if (machineEl) {
      new IntersectionObserver(function (entries) {
        engine.visible = entries[0].isIntersecting;
        if (engine.visible) { startEngine(); } else { stopEngine(); }
      }).observe(machineEl);
    }
    if (heroEl) {
      new IntersectionObserver(function (entries) {
        heroVisible = entries[0].isIntersecting;
        if (heroVisible) { rotStart(); } else { rotStop(); }
      }).observe(heroEl);
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stopEngine(); rotStop(); } else { startEngine(); rotStart(); }
  });
  $win.on('resize', measureStrip);

  var $beltBtn = $('.js-belt-toggle');
  if (reduceMotion) { $beltBtn.prop('hidden', true); }
  $beltBtn.on('click', function () {
    if (!machineEl) { return; }
    state.running = !state.running;
    machineEl.classList.toggle('is-paused', !state.running);
    $beltBtn.attr('aria-label', state.running ? 'Pause the belt' : 'Start the belt').find('.bi').attr('class', state.running ? 'bi bi-pause-fill' : 'bi bi-play-fill');
    track('belt_toggle', { running: state.running });
  });

  var $match = $('.js-result-match'), $none = $('.js-result-none'), resultImg = document.querySelector('.js-result-img');
  function swap($el) { if (reduceMotion || !$el.length) { return; } $el.removeClass('is-swapping'); void $el[0].offsetWidth; $el.addClass('is-swapping'); }
  function whyText(m) {
    if (m.why) { return m.why.replace(/ (kg|HP)/g, NB + '$1'); }
    var area = m.len ? ', a ' + m.len + NB + '×' + NB + m.wid + NB + 'mm running area' : '';
    if (state.pace === 'run' && m.hp === maxOf('hp')) {
      return 'The most powerful here: ' + hpText(m.hp) + NB + 'HP peak' + area + ', rated for ' + m.kg + NB + 'kg.';
    }
    return 'Rated for ' + m.kg + NB + 'kg, with a ' + hpText(m.hp) + NB + 'HP peak motor' + area + (m.smax ? ' and speeds up to ' + m.smax + NB + 'km/h.' : '.');
  }
  function renderResult(animate) {
    if (!$match.length && !$none.length) { return; }
    var best = state.best;
    if (!best) { $match.prop('hidden', true); $none.prop('hidden', false); if (animate) { swap($none); } return; }
    $none.prop('hidden', true); $match.prop('hidden', false);
    $match.find('.js-result-kicker').text('Best fit for ' + PACE[state.pace].word);
    $match.find('.js-result-model').text(best.model + ' ' + best.name);
    $match.find('.js-result-why').text(whyText(best));
    $match.find('.js-result-rent').attr('data-model', best.model).text('Rent the ' + best.model);
    var n = state.matches.length;
    $match.find('.js-show-matches').text(n > 1 ? 'See all ' + n + ' that fit' : 'See it in the line-up');
    if (resultImg && resultImg.getAttribute('data-model') !== best.model) { resultImg.setAttribute('data-model', best.model); resultImg.src = best.thumb; }
    if (animate) { swap($match.find('.js-result-body')); }
  }
  function flagCards() {
    MODELS.forEach(function (m) {
      var isMatch = state.touched && state.matches.indexOf(m) > -1, isBest = state.touched && state.best === m;
      $(m.el).find('.js-flag').toggleClass('is-on', isMatch).toggleClass('is-best', isBest).attr('aria-hidden', String(!isMatch))
        .find('span').text(isBest ? 'Best fit' : 'Fits you');
      m.el.classList.toggle('is-best', isBest);
    });
  }
  function updateFinder(animate) {
    if (!MODELS.length) { return; }
    var rule = PACE[state.pace];
    var matches = MODELS.filter(function (m) { return m.kg >= state.weight && rule.ok(m); }).sort(rule.sort);
    var best = matches[0] || null;
    var changed = best !== state.best || matches.length !== state.matches.length || rule.word !== state.word;
    state.matches = matches; state.best = best; state.word = rule.word;
    if (changed) { renderResult(animate); }
    flagCards();
    $('.js-fit-count').text(matches.length);
    var tmChips = document.querySelector('.js-chips[data-grid="#treadmillGrid"]');
    if (tmChips && tmChips._active === 'fit') { applyFilter(tmChips, 'fit'); }
  }
  var finderEl = document.getElementById('finder');
  $('input[name="pace"]').on('change', function () {
    state.pace = this.value; state.touched = true;
    if (heroEl) { heroEl.style.setProperty('--lean', PACE[state.pace].lean); }
    if (finderEl) { finderEl.style.setProperty('--lean', PACE[state.pace].lean); }
    if (reduceMotion) { renderStatic(); }
    updateFinder(true);
    track('finder_pace', { pace: state.pace });
  });
  $weight.on('input', function () { state.weight = +this.value; state.touched = true; paintWeight(); updateFinder(true); })
    .on('change', function () { track('finder_weight', { weight: state.weight }); });
  $doc.on('click', '.js-show-matches', function (e) {
    var tmSection = document.getElementById('treadmills');
    if (!tmSection) { return; }
    e.preventDefault(); state.touched = true; flagCards();
    applyFilter(document.querySelector('.js-chips[data-grid="#treadmillGrid"]'), 'fit');
    tmSection.scrollIntoView({ behavior: scrollMode(), block: 'start' });
    track('finder_see_matches', { count: state.matches.length });
  });

  /* ======================================================================
     8. Filters, spec bars, swipe tracks
     ====================================================================== */
  function paintTrack(grid) {
    var bar = document.querySelector('.tm-progress[data-for="#' + grid.id + '"] i');
    if (!bar) { return; }
    var sw = grid.scrollWidth, cw = grid.clientWidth;
    if (!sw || sw <= cw + 1) { bar.style.width = '100%'; bar.style.transform = 'none'; return; }
    var vis = cw / sw;
    bar.style.width = (vis * 100).toFixed(2) + '%';
    bar.style.transform = 'translateX(' + ((grid.scrollLeft / (sw - cw)) * (1 / vis - 1) * 100).toFixed(2) + '%)';
  }
  function applyFilter(group, f) {
    if (!group) { return; }
    group._active = f;
    var grid = document.querySelector(group.getAttribute('data-grid'));
    $(group).find('.chip').each(function () { this.setAttribute('aria-pressed', String(this.getAttribute('data-filter') === f)); });
    var shown = 0;
    $(grid).children('.tm-card').each(function () {
      var m = findModel(this.getAttribute('data-model'));
      var show = f === 'all' || (f === 'fit' ? state.matches.indexOf(m) > -1 : (m && m.tags.indexOf(f) > -1));
      var $c = $(this).stop(true, true);
      if (show) { shown++; if ($c.css('display') === 'none') { $c.fadeIn(reduceMotion ? 0 : 280); } }
      else if ($c.css('display') !== 'none') { $c.fadeOut(reduceMotion ? 0 : 160); }
    });
    if (grid.id === 'treadmillGrid') { $('.js-empty').prop('hidden', shown > 0); }
    if (grid.scrollLeft) { grid.scrollTo({ left: 0, behavior: scrollMode() }); }
    setTimeout(function () { paintTrack(grid); }, 340);
  }
  $('.js-chips').on('click', '.chip', function () {
    var group = this.parentNode, f = this.getAttribute('data-filter');
    if (f === 'fit') { state.touched = true; flagCards(); }
    applyFilter(group, f);
    track('filter_click', { grid: group.getAttribute('data-grid'), filter: f });
  });
  $('.js-grid').each(function () {
    var grid = this;
    grid.addEventListener('scroll', function () { requestAnimationFrame(function () { paintTrack(grid); }); }, { passive: true });
    paintTrack(grid);
  });
  $win.on('resize', function () { $('.js-grid').each(function () { paintTrack(this); }); });

  var $cards = $('.tm-card');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var barIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-visible'); barIO.unobserve(e.target); } });
    }, { threshold: 0.3 });
    $cards.each(function () { barIO.observe(this); });
  } else { $cards.addClass('is-visible'); }

  /* ======================================================================
     9. Compare up to three treadmills
     ====================================================================== */
  var picks = [], tray = document.getElementById('compareTray'), $hint = $('.js-tray-hint'), hintTimer = 0;
  function showHint(text) { clearTimeout(hintTimer); $hint.text(text); hintTimer = setTimeout(function () { $hint.text(''); }, 2600); }
  function renderTray() {
    if (!tray) { return; }
    var n = picks.length;
    tray.classList.toggle('is-open', n > 0); $body.toggleClass('has-tray', n > 0);
    $('.js-compare-picks').html(picks.map(function (p) {
      return '<span class="pick">' + p + '<button type="button" class="js-unpick" data-model="' + p + '" aria-label="Remove ' + p + ' from compare"><i class="bi bi-x-lg" aria-hidden="true"></i></button></span>';
    }).join(''));
    $('.js-compare-open').prop('disabled', n < 2).text(n < 2 ? 'Pick one more' : 'Compare ' + n);
  }
  $doc.on('change', '.js-compare', function () {
    var code = this.value;
    if (this.checked) {
      if (picks.length >= 3) { this.checked = false; showHint('Compare up to 3 at a time'); return; }
      if (picks.indexOf(code) < 0) { picks.push(code); }
    } else { picks = picks.filter(function (p) { return p !== code; }); }
    renderTray();
  });
  $doc.on('click', '.js-unpick', function () {
    var code = this.getAttribute('data-model');
    $('.js-compare').filter(function () { return this.value === code; }).prop('checked', false).trigger('change');
  });
  $('.js-compare-clear').on('click', function () { $('.js-compare').prop('checked', false); picks = []; renderTray(); });
  function buildCompareTable() {
    var list = picks.map(findModel).filter(Boolean);
    function row(label, show, value) {
      var vals = value ? list.map(value) : [], top = value ? Math.max.apply(null, vals) : null;
      var allSame = value ? vals.every(function (v) { return v === vals[0]; }) : true;
      return '<tr><th scope="row">' + label + '</th>' + list.map(function (m, i) {
        var best = !allSame && vals[i] === top && top > 0;
        return '<td' + (best ? ' class="is-best"' : '') + '>' + show(m) + (best ? '<span class="visually-hidden"> (highest)</span>' : '') + '</td>';
      }).join('') + '</tr>';
    }
    var head = '<thead><tr><th scope="col"><span class="visually-hidden">Specification</span></th>' + list.map(function (m) {
      return '<th scope="col"><img class="ct-img" src="' + m.thumb + '" alt=""><span class="ct-model">' + m.model + '</span><span class="ct-name">' + m.name + '</span></th>';
    }).join('') + '</tr></thead>';
    var body = '<tbody>' +
      row('Motor', function (m) { return hpText(m.hp) + NB + 'HP' + (m.hpNote ? ' ' + m.hpNote : ''); }, function (m) { return m.hp; }) +
      row('Max user weight', function (m) { return m.kg + NB + 'kg'; }, function (m) { return m.kg; }) +
      row('Running area', function (m) { return m.len ? m.len + NB + '×' + NB + m.wid + NB + 'mm' : '–'; }, function (m) { return m.len * m.wid; }) +
      row('Top speed', function (m) { return m.smax ? m.smax + NB + 'km/h' : 'Walking speeds'; }, function (m) { return m.smax; }) +
      row('Highlight', function (m) { return m.feature; }) + '</tbody>';
    var foot = '<tfoot><tr><td></td>' + list.map(function (m) {
      return '<td><button class="btn btn-red btn-sm js-compare-rent" type="button" data-model="' + m.model + '">Rent the ' + m.model + '</button></td>';
    }).join('') + '</tr></tfoot>';
    $('.js-compare-table').toggleClass('is-3', list.length > 2).html(head + body + foot);
  }
  var compareEl = document.getElementById('compareModal');
  if (compareEl) {
    $('.js-compare-open').on('click', function () {
      if (picks.length < 2) { return; }
      buildCompareTable(); bootstrap.Modal.getOrCreateInstance(compareEl).show();
      track('compare_open', { models: picks.join(',') });
    });
    $doc.on('click', '.js-compare-rent', function () {
      var code = this.getAttribute('data-model');
      compareEl.addEventListener('hidden.bs.modal', function () { openQuote(code, 'rent', 'compare'); }, { once: true });
      bootstrap.Modal.getOrCreateInstance(compareEl).hide();
    });
  }

  /* ======================================================================
     10. Photo zoom
     ====================================================================== */
  var zoomEl = document.getElementById('zoomModal'), zoomCode = '';
  if (zoomEl) {
    $doc.on('click', '.js-zoom', function () {
      var m = findModel($(this).closest('.tm-card').attr('data-model'));
      if (!m) { return; }
      zoomCode = m.model;
      $('.js-zoom-img').attr({ src: m.img, alt: m.alt });
      $('#zoomTitle').text(m.model);
      $('.js-zoom-cap').html('<strong>' + m.model + '</strong>' + m.name);
      $('.js-zoom-rent').text('Rent this ' + kindWord(m.model));
      bootstrap.Modal.getOrCreateInstance(zoomEl).show();
      track('photo_zoom', { model: m.model });
    });
    $('.js-zoom-rent').on('click', function () {
      zoomEl.addEventListener('hidden.bs.modal', function () { openQuote(zoomCode, 'rent', 'zoom'); }, { once: true });
      bootstrap.Modal.getOrCreateInstance(zoomEl).hide();
    });
  }

  /* ======================================================================
     11. Gym setup tabs
     ====================================================================== */
  var $tabs = $('.setup-tab'), $cta = $('.js-setup-cta');
  function setupText(space) { return 'Hi ' + CONFIG.brand + ', I would like to plan a gym setup for ' + space + '. Please suggest equipment and share a quote.'; }
  function selectTab(tab, focus) {
    $tabs.attr({ 'aria-selected': 'false', tabindex: '-1' });
    $(tab).attr({ 'aria-selected': 'true', tabindex: '0' });
    if (focus) { tab.focus(); }
    $('.setup-panel').removeClass('is-active').attr('hidden', true);
    var panel = document.getElementById(tab.getAttribute('aria-controls'));
    panel.hidden = false; void panel.offsetWidth; panel.classList.add('is-active');
    $cta.attr('href', waUrl(setupText(tab.getAttribute('data-space'))));
  }
  $tabs.on('click', function () { selectTab(this, false); track('setup_tab', { space: this.id.replace('tab-', '') }); });
  $('.setup-tabs').on('keydown', function (e) {
    var keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(e.key in keys) && e.key !== 'Home' && e.key !== 'End') { return; }
    e.preventDefault();
    var i = $tabs.index(document.activeElement), n = $tabs.length;
    var next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + keys[e.key] + n) % n;
    selectTab($tabs[next], true);
  });
  if ($tabs.length) { selectTab($tabs[0], false); }
  $cta.on('click', function () { track('whatsapp_click', { location: 'gym-setup' }); });
  $doc.on('click', '.setup-cap a', function (e) {
    var href = this.getAttribute('href') || '';
    if (href.charAt(0) !== '#') { return; }
    var card = document.querySelector(href);
    if (!card) { return; }
    e.preventDefault();
    var grid = card.parentNode, group = document.querySelector('.js-chips[data-grid="#' + grid.id + '"]');
    if (group && group._active && group._active !== 'all') { applyFilter(group, 'all'); }
    card.scrollIntoView({ behavior: scrollMode(), block: 'center', inline: 'center' });
    card.classList.remove('is-pulse'); void card.offsetWidth; card.classList.add('is-pulse');
  });
  /* Pulse linked product card when arriving via cross-page hash (e.g. treadmills.html#tr-005) */
  if (window.location.hash) {
    var hashCard = document.querySelector(window.location.hash);
    if (hashCard && hashCard.classList.contains('tm-card')) {
      setTimeout(function () {
        hashCard.scrollIntoView({ behavior: scrollMode(), block: 'center' });
        hashCard.classList.remove('is-pulse'); void hashCard.offsetWidth; hashCard.classList.add('is-pulse');
      }, 280);
    }
  }

  /* ======================================================================
     12. Service booking
     ====================================================================== */
  $('.js-service').on('submit', function (e) {
    e.preventDefault();
    var f = this, eq = $(f).find('[name="svc-eq"]:checked').val(), need = $(f).find('[name="svc-need"]:checked').val(), city = $(f).find('[name="svc-city"]').val();
    var text = ['Hi ' + CONFIG.brand + ', I would like to book a service.', 'Equipment: ' + eq, 'Need: ' + need];
    if (city) { text.push('City: ' + city); }
    window.open(waUrl(text.join('\n')), '_blank', 'noopener');
    track('service_booking', { equipment: eq, need: need, city: city || '' });
  });

  /* ======================================================================
     13. Quote modal
     ====================================================================== */
  var quoteEl = document.getElementById('quoteModal'), pending = null;
  function openQuote(code, need, source) {
    if (!quoteEl) { window.location.href = 'contact.html'; return; }
    pending = { model: code || '', need: need || 'rent', source: source || 'script' };
    bootstrap.Modal.getOrCreateInstance(quoteEl).show();
  }
  if (quoteEl) {
    quoteEl.addEventListener('show.bs.modal', function (e) {
      var t = e.relatedTarget;
      var code = (t && t.getAttribute('data-model')) || (pending && pending.model) || '';
      var need = (t && t.getAttribute('data-need')) || (pending && pending.need) || 'rent';
      var source = (t && t.getAttribute('data-source')) || (pending && pending.source) || 'button';
      pending = null;
      var $f = $(quoteEl).find('.js-lead-form');
      resetForm($f);
      $f.find('[name="need"][value="' + need + '"]').prop('checked', true);
      $f.find('select[name="model"]').val(code || 'Help me choose');
      syncNeed($f);
      $(quoteEl).find('.js-quote-for').html(code
        ? 'For the <strong>' + modelLabel(code) + '</strong>. We’ll confirm availability and rent.'
        : 'Tell us what you need and we’ll suggest the right machine.');
      track('quote_open', { model: code || 'none', source: source });
    });
    quoteEl.addEventListener('shown.bs.modal', function () { $(quoteEl).find('input[name="name"]').trigger('focus'); });
  }

  /* ======================================================================
     14. Lead forms: validation, attribution, Sheets or WhatsApp
     ====================================================================== */
  var ATTR = (function () {
    var keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
    var params = new URLSearchParams(window.location.search), fresh = {}, stored = {};
    keys.forEach(function (k) { if (params.get(k)) { fresh[k] = params.get(k); } });
    try { stored = JSON.parse(window.sessionStorage.getItem('om_attribution') || '{}'); } catch (err) { stored = {}; }
    var attr = Object.keys(fresh).length ? fresh : stored;
    try { window.sessionStorage.setItem('om_attribution', JSON.stringify(attr)); } catch (err) { /* storage unavailable */ }
    return attr;
  })();
  var usingEndpoint = !!CONFIG.leadEndpoint;
  $('.js-submit').html(usingEndpoint ? 'Send enquiry' : '<i class="bi bi-whatsapp" aria-hidden="true"></i>Send enquiry on WhatsApp');
  $('.js-form-note').text(usingEndpoint ? 'We’ll call or WhatsApp you on this number.' : 'Opens WhatsApp with your details filled in.');

  function syncNeed($f) {
    var need = $f.find('[name="need"]:checked').val() || 'rent';
    $f.find('[data-show-for]').each(function () { this.hidden = this.getAttribute('data-show-for').split(' ').indexOf(need) < 0; });
  }
  $doc.on('change', '.js-lead-form [name="need"]', function () { syncNeed($(this).closest('.js-lead-form')); });
  function cleanPhone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) { d = d.slice(2); }
    if (d.length === 11 && d.charAt(0) === '0') { d = d.slice(1); }
    return d;
  }
  function mark($input, ok) { $input.toggleClass('is-invalid', !ok); if (ok) { $input.removeAttr('aria-invalid'); } else { $input.attr('aria-invalid', 'true'); } return ok; }
  function validate($f) {
    var $name = $f.find('[name="name"]'), $phone = $f.find('[name="phone"]'), $city = $f.find('[name="city"]');
    var ok = [mark($name, $.trim($name.val()).length >= 2), mark($phone, /^[6-9]\d{9}$/.test(cleanPhone($phone.val()))), mark($city, !!$city.val())];
    var bad = $f.find('.is-invalid').first(); if (bad.length) { bad.trigger('focus'); }
    return ok.indexOf(false) < 0;
  }
  $doc.on('input change', '.js-lead-form .is-invalid', function () { mark($(this), true); });
  var NEED_LABEL = { rent: 'Rent equipment', setup: 'Gym setup', service: 'Service, repair or AMC' };
  function collect($f) {
    var need = $f.find('[name="need"]:checked').val() || 'rent';
    return $.extend({
      need: NEED_LABEL[need], name: $.trim($f.find('[name="name"]').val()), phone: cleanPhone($f.find('[name="phone"]').val()),
      city: $f.find('[name="city"]').val() || '', model: need === 'setup' ? '' : ($f.find('[name="model"]').val() || 'Help me choose'),
      space: need === 'setup' ? ($f.find('[name="space"]').val() || '') : '', duration: need === 'rent' ? ($f.find('[name="duration"]:checked').val() || '') : '',
      message: $.trim($f.find('[name="message"]').val() || ''), pace: state.touched ? PACE[state.pace].word : '', weight: state.touched ? String(state.weight) : '',
      form: $f.attr('data-form') || '', page: window.location.href.split('#')[0], referrer: document.referrer || '', submitted_at: new Date().toISOString()
    }, ATTR);
  }
  function leadMessage(d) {
    var intro = { 'Rent equipment': 'I would like to rent fitness equipment.', 'Gym setup': 'I would like to plan a gym setup.', 'Service, repair or AMC': 'I need service, repair or AMC for my equipment.' }[d.need];
    var lines = ['Hi ' + CONFIG.brand + ', ' + intro, 'Name: ' + d.name, 'Mobile: +91 ' + fmtPhone(d.phone), 'City: ' + d.city];
    if (d.space) { lines.push('Space: ' + d.space); }
    if (d.model) { lines.push((d.need === 'Rent equipment' ? 'Machine: ' : 'Equipment: ') + (d.model === 'Help me choose' ? 'Please help me choose' : modelLabel(d.model))); }
    if (d.duration) { lines.push('Rental period: ' + d.duration); }
    if (d.need === 'Rent equipment' && d.pace) { lines.push('Mostly ' + d.pace + ', heaviest user about ' + d.weight + ' kg'); }
    if (d.message) { lines.push('Note: ' + d.message); }
    return lines.join('\n');
  }
  function showSuccess($f, d, saved) {
    var first = d.name.split(/\s+/)[0], $s = $f.find('.js-form-success');
    $s.find('.js-success-title').text(saved ? 'Thanks, ' + first + '. Enquiry received.' : 'Almost done, ' + first + '.');
    $s.find('.js-success-text').text(saved ? 'Our team will call you on +91 ' + fmtPhone(d.phone) + '. Want a quicker reply? Message us on WhatsApp.' : 'WhatsApp has opened with your details. Tap send and our team will reply there.');
    $s.find('.js-success-wa').attr('href', waUrl(leadMessage(d))).find('span').text(saved ? 'Chat on WhatsApp' : 'Open WhatsApp again');
    $f.find('.js-form-fields').prop('hidden', true);
    $s.prop('hidden', false).attr('tabindex', '-1'); $s[0].focus();
  }
  function resetForm($f) {
    $f[0].reset();
    $f.find('.is-invalid').each(function () { mark($(this), true); });
    $f.find('.js-form-error, .js-form-success').prop('hidden', true);
    $f.find('.js-form-fields').prop('hidden', false);
    syncNeed($f);
  }
  $('.js-lead-form').each(function () { syncNeed($(this)); });
  $doc.on('submit', '.js-lead-form', function (e) {
    e.preventDefault();
    var $f = $(this);
    $f.find('.js-form-error').prop('hidden', true);
    if (!validate($f)) { track('lead_form_error', { form: $f.attr('data-form') }); return; }
    var data = collect($f);
    if (usingEndpoint) {
      var $btn = $f.find('.js-submit').prop('disabled', true).text('Sending…');
      fetch(CONFIG.leadEndpoint, { method: 'POST', mode: 'no-cors', body: new URLSearchParams(data) })
        .then(function () { track('generate_lead', { form: data.form, need: data.need, model: data.model, method: 'form' }); showSuccess($f, data, true); })
        .catch(function () { $f.find('.js-form-error').prop('hidden', false); })
        .then(function () { $btn.prop('disabled', false).text('Send enquiry'); });
    } else {
      window.open(waUrl(leadMessage(data)), '_blank', 'noopener');
      track('generate_lead', { form: data.form, need: data.need, model: data.model, method: 'whatsapp' });
      showSuccess($f, data, false);
    }
  });
  $doc.on('click', '.js-form-reset', function () { var $f = $(this).closest('.js-lead-form'); resetForm($f); $f.find('[name="name"]').trigger('focus'); });

  /* ======================================================================
     15. Start
     ====================================================================== */
  /* Mark app ready so CSS failsafe never cancels live scroll animations */
  document.documentElement.classList.add('app-ready');

  /* ======================================================================
     16. Hero Ken Burns slider, smooth anchor scrolling & scroll animations
     ====================================================================== */
  var $heroSlides = $('.hero-slide'), $heroDots = $('.hero-dot'), $heroStage = $('.hero-slides');
  var heroIdx = 0, heroTimer = 0, heroSwapTimer = 0, heroDipTimer = 0;
  function showSlide(n) {
    if (!$heroSlides.length) { return; }
    var nextIdx = (n + $heroSlides.length) % $heroSlides.length;
    if (nextIdx === heroIdx) { return; }
    heroIdx = nextIdx;
    $heroDots.removeClass('is-active').attr('aria-selected', 'false').eq(heroIdx).addClass('is-active').attr('aria-selected', 'true');

    if (reduceMotion) {
      $heroSlides.removeClass('is-active is-leaving').eq(heroIdx).addClass('is-active');
      return;
    }

    // Trigger smooth cinematic dip-to-black overlay and swap slide right at peak darkness
    clearTimeout(heroSwapTimer);
    clearTimeout(heroDipTimer);
    $heroStage.removeClass('is-dipping');
    void $heroStage[0].offsetWidth;
    $heroStage.addClass('is-dipping');

    heroSwapTimer = setTimeout(function () {
      var $next = $heroSlides.eq(heroIdx);
      $heroSlides.removeClass('is-active');
      var img = $next.find('img')[0];
      if (img) {
        var cls = img.className;
        img.className = '';
        void img.offsetWidth;
        img.className = cls;
      }
      $next.addClass('is-active');
    }, 480);

    heroDipTimer = setTimeout(function () {
      $heroStage.removeClass('is-dipping');
    }, 1080);
  }
  function sliderStart() {
    if (reduceMotion || heroTimer || $heroSlides.length < 2 || document.hidden) { return; }
    heroTimer = setInterval(function () { showSlide(heroIdx + 1); }, 5000);
  }
  function sliderStop() { clearInterval(heroTimer); heroTimer = 0; }
  $('.js-hero-prev').on('click', function () { showSlide(heroIdx - 1); sliderStop(); sliderStart(); });
  $('.js-hero-next').on('click', function () { showSlide(heroIdx + 1); sliderStop(); sliderStart(); });
  $heroDots.on('click', function () { showSlide(+this.getAttribute('data-to')); sliderStop(); sliderStart(); });
  $('.hero-slider').on('focusin', sliderStop).on('focusout', sliderStart);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { sliderStop(); } else { sliderStart(); } });
  sliderStart();

  /* Official Lenis smooth scrolling (100% same library as silentevents.in) */
  var lenis = null;
  if (typeof window.Lenis === 'function' && !reduceMotion) {
    lenis = new window.Lenis({
      duration: 1.25,
      easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 2
    });
    function lenisRaf(time) {
      lenis.raf(time);
      requestAnimationFrame(lenisRaf);
    }
    requestAnimationFrame(lenisRaf);

    /* Keep Bootstrap modals, offcanvas drawers & scrollable menus native */
    $('.modal, .offcanvas').on('show.bs.modal show.bs.offcanvas', function () { lenis.stop(); })
      .on('hidden.bs.modal hidden.bs.offcanvas', function () { lenis.start(); });
    $('.modal-body, .nav-drop-menu, textarea').attr('data-lenis-prevent', '');
  }

  /* Smooth anchor scrolling (offsets fixed header height cleanly) */
  $doc.on('click', 'a[href^="#"]', function (e) {
    var id = this.getAttribute('href');
    if (!id || id === '#' || this.hasAttribute('data-bs-toggle')) { return; }
    var target = document.querySelector(id);
    if (!target || target.closest('.setup-cap')) { return; }
    e.preventDefault();
    var hOffset = header ? -(header.offsetHeight + 12) : 0;
    if (lenis) {
      lenis.scrollTo(target, { offset: hOffset });
    } else {
      var top = Math.max(0, target.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop) + hOffset);
      window.scrollTo({ top: top, behavior: scrollMode() });
    }
  });

  /* Subtle parallax drift on sub-page fixed hero background */
  var pageHeroBg = document.querySelector('.page-hero-bg');
  if (pageHeroBg && !reduceMotion) {
    var bgTick = false;
    var updateHeroParallax = function () {
      if (bgTick) { return; }
      bgTick = true;
      requestAnimationFrame(function () {
        var y = window.pageYOffset || document.documentElement.scrollTop;
        if (y < 700) { pageHeroBg.style.transform = 'translate3d(0,' + (-y * 0.06).toFixed(1) + 'px,0)'; }
        bgTick = false;
      });
    };
    window.addEventListener('scroll', updateHeroParallax, { passive: true });
    updateHeroParallax();
  }

  /* Auto-tag directional scroll animations + staggered grid delays across all 10 pages */
  function tagAnim(selector, type, staggerMs) {
    $(selector).each(function (i) {
      if (this.hasAttribute('data-anim')) { return; }
      var dir = typeof type === 'function' ? type(i, this) : type;
      this.setAttribute('data-anim', dir);
      if (staggerMs) { this.style.setProperty('--anim-d', ((i % 6) * staggerMs) + 'ms'); }
    });
  }
  tagAnim('.about-se .row > div', function (i) { return i % 2 === 0 ? 'left' : 'right'; }, 80);
  tagAnim('.contact-layout > div', function (i) { return i === 0 ? 'left' : 'right'; }, 100);
  tagAnim('.steps .step', function (i) { return i % 2 === 0 ? 'left' : 'right'; }, 60);
  tagAnim('.cat-card', function (i) { return i % 2 === 0 ? 'left' : 'right'; }, 70);
  tagAnim('.city-card', 'zoom', 55);
  tagAnim('.why-item', 'up', 70);
  tagAnim('.svc-card', 'up', 70);
  tagAnim('.tm-card', 'up', 55);
  tagAnim('.setup-points li', 'up', 70);
  tagAnim('.finder-highlights li', 'up', 70);
  tagAnim('.faq .accordion-item', 'up', 45);
  tagAnim('.cta-band .row > div', 'up', 90);
  tagAnim('.section-divider, .tm-head, .setup-head', 'up', 0);

  var $animEls = $('.reveal, [data-anim]');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var animIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          animIO.unobserve(e.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });
    $animEls.each(function () { animIO.observe(this); });
  } else {
    $animEls.addClass('is-in');
  }

  $('.js-city-wa').each(function () {
    this.href = waUrl('Hi ' + CONFIG.brand + ', do you deliver in ' + this.getAttribute('data-city') + '? I would like to rent fitness equipment.');
    this.target = '_blank'; this.rel = 'noopener';
  });
  $('.js-year').text(new Date().getFullYear());
  updateFinder(false);
  setTimeout(bootConsole, reduceMotion ? 0 : 450);
  setTimeout(rotStart, reduceMotion ? 0 : 1600);

})(window.jQuery);
