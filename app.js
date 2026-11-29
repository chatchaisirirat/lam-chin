/* ล่ามจีน — แปลไทย ⇄ จีนด้วยเสียง  (ไม่มีเซิร์ฟเวอร์ของตัวเอง ทำงานในเบราว์เซอร์ทั้งหมด) */
(function () {
  'use strict';
  var VERSION = '1.0.0';

  /* ---------- helpers ---------- */
  function $(s) { return document.querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('lc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('lc.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function hasHan(s) { return /[㐀-鿿豈-﫿]/.test(s); }
  function hasThai(s) { return /[฀-๿]/.test(s); }
  function norm(s) {
    var t = String(s || '').replace(/[\s​.,!?！？。，、~…'"“”()（）/]/g, '');
    var prev;
    do { prev = t; t = t.replace(/(นะคะ|นะครับ|ค่ะ|คะ|ครับ|จ้ะ|จ๊ะ|จ้า|จ๋า|นะ|น้า)$/, ''); } while (t && t !== prev);
    return t;
  }
  function normZh(s) { return String(s || '').replace(/[\s，。！？、,.!?~…：:；;“”"'（）()]/g, ''); }
  function plainTh(s) { return String(s).replace(/\s*\(.*\)$/, '').replace(/(นะคะ|ค่ะ|คะ)$/, '').trim(); }
  function decode(s) { var t = document.createElement('textarea'); t.innerHTML = s; return t.value; }

  var IC = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    big: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>',
    starOn: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>',
    retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5"/></svg>'
  };

  /* ---------- settings & saved data ---------- */
  var ZH = {
    cn: { mm: 'zh-CN', lv: 'zh', ct: 'zh', tts: 'zh-CN', sr: 'zh-CN' },
    tw: { mm: 'zh-TW', lv: 'zh_HANT', ct: 'zh-Hant', tts: 'zh-TW', sr: 'zh-TW' },
    hk: { mm: 'zh-TW', lv: 'zh_HANT', ct: 'zh-Hant', tts: 'zh-HK', sr: 'zh-HK' }
  };
  var S = Object.assign({ rate: 0.9, autoZh: true, autoTh: true, zh: 'cn', email: '', engine: '' }, store.get('settings', {}));
  if (!ZH[S.zh]) S.zh = 'cn';
  function saveS() { store.set('settings', S); }
  var msgs = (store.get('msgs', []) || []).filter(function (m) { return m && m.status === 'done'; }).slice(-100);
  var saved = store.get('saved', []) || [];
  var tcache = store.get('tcache', {}) || {};
  var tkeys = Object.keys(tcache);
  function remember(k, v) {
    if (!(k in tcache)) tkeys.push(k);
    tcache[k] = v;
    while (tkeys.length > 400) delete tcache[tkeys.shift()];
    store.set('tcache', tcache);
  }
  function persist() { store.set('msgs', msgs.filter(function (m) { return m.status === 'done'; }).slice(-100)); }

  /* ---------- phrasebook ---------- */
  var CATS = window.PHRASES || [];
  var ALL = [], IDX_TH = {}, IDX_ZH = {};
  CATS.forEach(function (c) {
    c.items.forEach(function (it) {
      var p = { cat: c.id, listen: !!c.listen, th: it[0], zh: it[1], py: it[2] || '', rd: it[3] || '' };
      ALL.push(p);
      if (!p.listen) IDX_TH[norm(p.th)] = p;
    });
  });
  // คำที่ได้ยินบ่อยมาก่อน แล้วค่อยประโยคทั่วไป (ให้ความหมายแบบ "เด็กพูด" ชนะ)
  ALL.filter(function (p) { return !p.listen; }).forEach(function (p) { IDX_ZH[normZh(p.zh)] = p; });
  ALL.filter(function (p) { return p.listen; }).forEach(function (p) { IDX_ZH[normZh(p.zh)] = p; });

  /* ---------- translation ---------- */
  var LINGVA = ['https://lingva.ml', 'https://lingva.lunar.icu'];
  var devT = {};
  function fetchT(url, ms) {
    var c = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (c) c.abort(); }, ms);
    return fetch(url, { signal: c ? c.signal : undefined, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  function chunk(text, max) {
    var enc = new TextEncoder();
    if (enc.encode(text).length <= max) return [text];
    var parts = text.match(/[^。！？!?.\n]+[。！？!?.\n]*|[。！？!?.\n]+/g) || [text];
    var out = [], cur = '';
    parts.forEach(function (p) {
      if (enc.encode(cur + p).length <= max) { cur += p; return; }
      if (cur) out.push(cur);
      while (enc.encode(p).length > max) { var n = Math.floor(max / 3); out.push(p.slice(0, n)); p = p.slice(n); }
      cur = p;
    });
    if (cur) out.push(cur);
    return out;
  }
  function code(engine, lang) {
    if (lang === 'th' || lang === 'en') return lang;
    var z = ZH[S.zh];
    return engine === 'mymemory' ? z.mm : engine === 'lingva' ? z.lv : z.ct;
  }
  var ENG = {
    device: async function (text, from, to) {
      if (!('Translator' in self)) throw { code: 'na' };
      var o = { sourceLanguage: code('device', from), targetLanguage: code('device', to) };
      var a = await self.Translator.availability(o);
      if (a !== 'available') throw { code: 'na' };
      var k = o.sourceLanguage + '>' + o.targetLanguage;
      if (!devT[k]) devT[k] = await self.Translator.create(o);
      return await devT[k].translate(text);
    },
    mymemory: async function (text, from, to) {
      var pair = code('mymemory', from) + '|' + code('mymemory', to);
      var out = [];
      var parts = chunk(text, 480);
      for (var i = 0; i < parts.length; i++) {
        var u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(parts[i]) + '&langpair=' + encodeURIComponent(pair);
        if (S.email) u += '&de=' + encodeURIComponent(S.email);
        var r = await fetchT(u, 12000);
        if (r.status === 429) throw { code: 'quota' };
        if (!r.ok) throw { code: 'http' };
        var j = await r.json();
        var st = Number(j.responseStatus);
        var t = (j.responseData && j.responseData.translatedText) || '';
        if (st === 429 || j.quotaFinished === true || /MYMEMORY WARNING|USED ALL AVAILABLE/i.test(t)) throw { code: 'quota' };
        if (st !== 200 || !t || /^(INVALID |QUERY LENGTH|PLEASE SELECT)/i.test(t)) throw { code: 'bad' };
        out.push(decode(t).trim());
      }
      return out.join(to === 'th' ? ' ' : '');
    },
    lingva: async function (text, from, to) {
      var s = code('lingva', from), t = code('lingva', to);
      for (var i = 0; i < LINGVA.length; i++) {
        try {
          var r = await fetchT(LINGVA[i] + '/api/v1/' + s + '/' + t + '/' + encodeURIComponent(text), 9000);
          if (!r.ok) continue;
          var j = await r.json();
          if (j && j.translation) return String(j.translation);
        } catch (e) {}
      }
      throw { code: 'fail' };
    }
  };
  async function translate(text, from, to) {
    if (from === 'th' && to === 'zh' && S.zh === 'cn') {
      var p = IDX_TH[norm(text)];
      if (p) return { text: p.zh, py: p.py, rd: p.rd, via: 'phrase' };
    }
    if (from === 'zh' && to === 'th') {
      var q = IDX_ZH[normZh(text)];
      if (q) return { text: plainTh(q.th), via: 'phrase' };
    }
    var key = S.zh + '|' + from + '>' + to + '|' + text;
    if (tcache[key]) return { text: tcache[key], via: 'cache' };
    if (navigator.onLine === false) throw { code: 'offline' };
    var second = S.engine === 'lingva' ? 'lingva' : 'mymemory';
    var order = ['device', second, second === 'lingva' ? 'mymemory' : 'lingva'];
    var err = null, quota = false;
    for (var i = 0; i < order.length; i++) {
      try {
        var out = String((await ENG[order[i]](text, from, to)) || '').trim();
        if (out && out !== text.trim()) {
          remember(key, out);
          if (order[i] !== 'device' && S.engine !== order[i]) { S.engine = order[i]; saveS(); }
          return { text: out, via: order[i] };
        }
      } catch (e) {
        if (e && e.code === 'quota') quota = true;
        if (!e || e.code !== 'na') err = e;
      }
    }
    if (navigator.onLine === false) throw { code: 'offline' };
    throw quota ? { code: 'quota' } : (err || { code: 'fail' });
  }
  function errText(e) {
    var c = e && e.code;
    if (c === 'offline') return 'ไม่มีอินเทอร์เน็ต — ประโยคสำเร็จรูปยังใช้ได้';
    if (c === 'quota') return 'โควตาแปลฟรีของวันนี้หมดแล้ว ใช้ประโยคสำเร็จรูปไปก่อน หรือใส่อีเมลในตั้งค่าเพื่อเพิ่มโควตา';
    return 'แปลไม่สำเร็จ ลองกด “ลองใหม่” อีกครั้ง';
  }

  /* ---------- speaking (text-to-speech) ---------- */
  var synth = window.speechSynthesis || null;
  var voices = [];
  var speakingId = null;
  var warned = {};
  var UA = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(UA);
  function loadVoices() { try { voices = synth ? synth.getVoices() || [] : []; } catch (e) { voices = []; } }
  if (synth) {
    loadVoices();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', loadVoices);
    else synth.onvoiceschanged = loadVoices;
  }
  function vlang(v) { return String(v.lang || '').replace('_', '-').toLowerCase(); }
  function pickVoice(tag) {
    if (!voices.length) loadVoices();
    var t = tag.toLowerCase(), base = t.split('-')[0];
    var list = voices.filter(function (v) { return vlang(v) === t; });
    if (!list.length && base === 'zh') {
      var want = t === 'zh-hk' ? ['zh-hk', 'yue'] : t === 'zh-tw' ? ['zh-tw', 'zh-hant', 'cmn-hant'] : ['zh-cn', 'cmn', 'zh-hans', 'zh-sg'];
      list = voices.filter(function (v) { return want.some(function (w) { return vlang(v).indexOf(w) === 0; }); });
      if (!list.length && t !== 'zh-hk') list = voices.filter(function (v) { var l = vlang(v); return l.indexOf('zh') === 0 && !/hk|yue/.test(l); });
    } else if (!list.length) {
      list = voices.filter(function (v) { return vlang(v).indexOf(base) === 0; });
    }
    if (!list.length) return null;
    function score(v) { return (/google/i.test(v.name) ? 3 : 0) + (/premium|enhanced|natural|neural/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0); }
    return list.slice().sort(function (a, b) { return score(b) - score(a); })[0];
  }
  function ttsTag(lang, zv) { return lang === 'th' ? 'th-TH' : ZH[zv || S.zh].tts; }
  function setSpeaking(id) {
    speakingId = id;
    $('#stopv').hidden = !id;
    var on = document.querySelectorAll('[data-act="play"].on,[data-pa="play"].on');
    for (var i = 0; i < on.length; i++) on[i].classList.remove('on');
    if (id && id !== true) {
      var b = document.querySelector('[data-id="' + id + '"] [data-act="play"]');
      if (b) b.classList.add('on');
    }
  }
  function stopSpeaking() { try { if (synth) synth.cancel(); } catch (e) {} setSpeaking(null); }
  function speak(text, tag, id, onStatus) {
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') { toast('เครื่องนี้พูดออกเสียงไม่ได้ แต่อ่านคำแปลบนจอได้'); return; }
    if (rec) return;
    try { synth.cancel(); } catch (e) {}
    var u = new SpeechSynthesisUtterance(text);
    var v = pickVoice(tag);
    if (!v && voices.length && !onStatus && !warned[tag]) { warned[tag] = 1; voiceProblem(tag); }
    u.lang = v ? v.lang : tag;
    if (v) { try { u.voice = v; } catch (e) { u.lang = tag; } }
    u.rate = S.rate; u.pitch = 1; u.volume = 1;
    var started = false;
    u.onstart = function () { started = true; setSpeaking(id || true); if (onStatus) onStatus(v, true); };
    u.onend = function () { setSpeaking(null); };
    u.onerror = function (e) {
      setSpeaking(null);
      var er = e && e.error;
      if (er && er !== 'interrupted' && er !== 'canceled') voiceProblem(tag, onStatus);
    };
    // หลังไมค์เพิ่งปิด ให้เว้นจังหวะนิดหนึ่ง ไม่อย่างนั้นบางเครื่องจะกลืนเสียงพูดไป
    var wait = Date.now() - lastRecEnd < 900 ? 350 : 60;
    setTimeout(function () {
      try { if (synth.paused) synth.resume(); synth.speak(u); } catch (e) { voiceProblem(tag, onStatus); }
    }, wait);
    setTimeout(function () {
      if (!started && !synth.speaking) { if (!v) voiceProblem(tag, onStatus); else if (onStatus) onStatus(v, false); }
    }, 3000);
  }
  function voiceProblem(tag, onStatus) {
    if (onStatus) { onStatus(null, false); return; }
    toast((tag.indexOf('zh') === 0 ? 'ไม่มีเสียงภาษาจีน' : 'ไม่มีเสียงภาษาไทย') + 'ในเครื่อง — ดูวิธีแก้ในตั้งค่า', 4200);
  }
  // iPhone ต้อง "ปลดล็อก" เสียงด้วยการแตะครั้งแรก
  var unlocked = false;
  document.addEventListener('pointerdown', function () {
    if (unlocked || !synth || !isIOS) return;
    unlocked = true;
    try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) {}
  }, true);
  $('#stopv').addEventListener('click', stopSpeaking);

  /* ---------- listening (speech-to-text) ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var rec = null, recSide = null, recText = '', recErr = '', recTimer = 0, lastRecEnd = 0;
  function micUi() {
    var me = $('#micMe'), th = $('#micThem');
    me.classList.toggle('on', recSide === 'me');
    th.classList.toggle('on', recSide === 'them');
    me.setAttribute('aria-pressed', String(recSide === 'me'));
    th.setAttribute('aria-pressed', String(recSide === 'them'));
    me.querySelector('b').textContent = recSide === 'me' ? 'กำลังฟัง…' : 'ฉันพูดไทย';
    me.querySelector('small').textContent = recSide === 'me' ? 'พูดจบแล้วแตะอีกครั้ง' : 'แตะแล้วพูด';
    th.querySelector('b').textContent = recSide === 'them' ? '正在听…' : '说中文';
    th.querySelector('small').textContent = recSide === 'them' ? '说完请再按一次' : 'ให้คนจีนพูด';
  }
  function live(text, side) {
    var el = $('#live');
    if (!side) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.className = 'live ' + side;
    if (text) { el.textContent = text; return; }
    el.innerHTML = side === 'me' ? 'พูดได้เลย…<small>พูดภาษาไทย แล้วหยุดรอสักครู่</small>' : '<span lang="zh">请说话…</span><small>ให้คนจีนพูดใส่มือถือได้เลย</small>';
  }
  function listen(side) {
    if (rec) { try { rec.stop(); } catch (e) {} return; }
    if (!SR) {
      toast(side === 'me' ? 'เครื่องนี้ใช้ไมค์ในแอปไม่ได้ — แตะช่องพิมพ์ แล้วกดรูปไมค์บนแป้นพิมพ์แทน' : '请用键盘上的麦克风说话 · ให้กดไมค์บนแป้นพิมพ์แทน', 4500);
      $('#inp').focus();
      return;
    }
    stopSpeaking();
    var r;
    try { r = new SR(); } catch (e) { toast('เปิดไมค์ไม่ได้ ลองใหม่อีกครั้ง'); return; }
    r.lang = side === 'me' ? 'th-TH' : ZH[S.zh].sr;
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    rec = r; recSide = side; recText = ''; recErr = '';
    r.onresult = function (e) {
      var s = '';
      for (var i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
      recText = s;
      live(s, side);
    };
    r.onerror = function (e) { recErr = (e && e.error) || 'error'; };
    r.onend = function () {
      clearTimeout(recTimer);
      lastRecEnd = Date.now();
      var s = recSide, text = recText.trim(), err = recErr;
      rec = null; recSide = null;
      micUi(); live('');
      if (text) { send(s, text); return; }
      if (err === 'not-allowed' || err === 'service-not-allowed') { openSheet('helpMic'); toast('ยังไม่ได้อนุญาตให้ใช้ไมค์', 3500); }
      else if (err === 'network') toast('ฟังเสียงไม่ได้ ต้องต่ออินเทอร์เน็ต');
      else if (err === 'language-not-supported') toast('เครื่องนี้ฟังภาษานี้ไม่ได้ ลองพิมพ์แทน');
      else if (err === 'audio-capture') toast('ไม่พบไมโครโฟน หรือมีแอปอื่นใช้อยู่');
      else if (err !== 'aborted') toast(s === 'me' ? 'ไม่ได้ยินเสียง ลองแตะแล้วพูดใหม่อีกครั้ง' : '没听清楚，请再说一次 · ไม่ได้ยิน ให้พูดใหม่');
    };
    try { r.start(); } catch (e) { rec = null; recSide = null; micUi(); toast('เปิดไมค์ไม่ได้ ลองใหม่อีกครั้ง'); return; }
    recTimer = setTimeout(function () { try { r.stop(); } catch (e) {} }, 25000);
    micUi(); live('', side);
  }
  $('#micMe').addEventListener('click', function () { listen('me'); });
  $('#micThem').addEventListener('click', function () { listen('them'); });

  /* ---------- conversation ---------- */
  var log = $('#log');
  function savedItem(m) { return m.to === 'zh' ? { th: m.orig, zh: m.tr, py: m.py, rd: m.rd } : { th: m.tr, zh: m.orig }; }
  function isSaved(zh) { for (var i = 0; i < saved.length; i++) if (saved[i].zh === zh) return true; return false; }
  function msgHTML(m) {
    var me = m.side === 'me';
    var head = me ? (m.from === 'en' ? 'ฉัน · อังกฤษ → จีน' : 'ฉันพูด · ไทย → จีน') : 'คนจีนพูด · 中文 → ไทย';
    var body;
    if (m.status === 'loading') body = '<p class="tr wait">กำลังแปล<span class="dots"></span></p>';
    else if (m.status === 'error') body = '<p class="tr err">' + esc(m.err) + '</p><div class="acts"><button class="act" data-act="retry">' + IC.retry + 'ลองใหม่</button></div>';
    else {
      var on = isSaved(savedItem(m).zh);
      body = '<p class="tr" lang="' + (m.to === 'zh' ? 'zh' : 'th') + '">' + esc(m.tr) + '</p>' +
        (m.py ? '<span class="py">' + esc(m.py) + '</span>' : '') +
        (m.rd ? '<span class="rd">อ่านว่า ' + esc(m.rd) + '</span>' : '') +
        '<div class="acts"><button class="act' + (speakingId === m.id ? ' on' : '') + '" data-act="play">' + IC.play + 'ฟัง</button>' +
        '<button class="act" data-act="big">' + IC.big + 'ขยาย</button>' +
        '<button class="act' + (on ? ' on' : '') + '" data-act="save">' + (on ? IC.starOn + 'บันทึกแล้ว' : IC.star + 'บันทึก') + '</button></div>';
    }
    return '<article class="msg ' + (me ? 'me' : 'them') + '" data-id="' + esc(m.id) + '"><div class="head">' + head + '</div>' +
      '<p class="orig" lang="' + (m.from === 'zh' ? 'zh' : m.from) + '">' + esc(m.orig) + '</p>' + body + '</article>';
  }
  function scrollEnd() { requestAnimationFrame(function () { log.scrollTop = log.scrollHeight; }); }
  function renderLog() {
    if (!msgs.length) {
      log.innerHTML = $('#helloTpl').innerHTML;
      var ib = log.querySelector('[data-act="install"]');
      if (ib) ib.hidden = !deferredPrompt;
      var it = log.querySelector('[data-ios]');
      if (it) it.hidden = !(isIOS && !standalone);
      return;
    }
    log.innerHTML = msgs.map(msgHTML).join('');
    scrollEnd();
  }
  function updateMsg(m) {
    var el = log.querySelector('[data-id="' + m.id + '"]');
    if (!el) { renderLog(); return; }
    var atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    el.outerHTML = msgHTML(m);
    if (atEnd || m === msgs[msgs.length - 1]) scrollEnd();
  }
  function send(side, text) {
    text = String(text || '').trim();
    if (!text) return;
    var from = side === 'them' ? 'zh' : (hasThai(text) || !/[a-z]/i.test(text) ? 'th' : 'en');
    var m = { id: uid(), side: side, from: from, to: side === 'them' ? 'th' : 'zh', zv: S.zh, orig: text, status: 'loading', t: Date.now() };
    msgs.push(m);
    if (msgs.length > 150) msgs = msgs.slice(-120);
    renderLog();
    run(m);
  }
  async function run(m) {
    m.status = 'loading';
    updateMsg(m);
    try {
      var r = await translate(m.orig, m.from, m.to);
      m.tr = r.text; m.py = r.py || ''; m.rd = r.rd || ''; m.via = r.via; m.status = 'done';
    } catch (e) {
      m.status = 'error'; m.err = errText(e);
    }
    updateMsg(m);
    persist();
    if (m.status === 'done' && ((m.to === 'zh' && S.autoZh) || (m.to === 'th' && S.autoTh))) speak(m.tr, ttsTag(m.to, m.zv), m.id);
  }
  function findMsg(el) {
    var a = el.closest('[data-id]');
    if (!a) return null;
    for (var i = 0; i < msgs.length; i++) if (msgs[i].id === a.getAttribute('data-id')) return msgs[i];
    return null;
  }
  log.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'test') { speak('你好，我是照顾孩子的阿姨。', ttsTag('zh')); setTimeout(function () { toast('ถ้าไม่มีเสียง ดูวิธีแก้ใน “วิธีใช้เพิ่มเติม”', 3500); }, 600); return; }
    if (act === 'install') { doInstall(); return; }
    if (act === 'help') { openSheet(); return; }
    var m = findMsg(b);
    if (!m) return;
    if (act === 'retry') run(m);
    else if (act === 'play') { if (speakingId === m.id) stopSpeaking(); else speak(m.tr, ttsTag(m.to, m.zv), m.id); }
    else if (act === 'big') {
      if (m.to === 'zh') showBig(m.tr, 'zh', m.py, m.orig, ttsTag('zh', m.zv));
      else showBig(m.tr, 'th', '', m.orig, 'th-TH');
    } else if (act === 'save') { toggleSave(savedItem(m)); updateMsg(m); }
  });

  /* ---------- typing ---------- */
  var inp = $('#inp');
  function autoGrow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight + 3, 132) + 'px'; }
  function sendTyped() {
    var t = inp.value.trim();
    if (!t) { inp.focus(); toast('พิมพ์ข้อความก่อน หรือกดปุ่มไมค์แล้วพูด'); return; }
    inp.value = ''; autoGrow();
    send(hasHan(t) ? 'them' : 'me', t);
  }
  inp.addEventListener('input', autoGrow);
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); sendTyped(); }
  });
  $('#send').addEventListener('click', sendTyped);

  /* ---------- saved phrases ---------- */
  function toggleSave(item) {
    var i = -1;
    for (var k = 0; k < saved.length; k++) if (saved[k].zh === item.zh) { i = k; break; }
    if (i >= 0) { saved.splice(i, 1); toast('เอาออกจาก “บันทึกไว้” แล้ว'); }
    else { saved.unshift({ th: item.th, zh: item.zh, py: item.py || '', rd: item.rd || '' }); toast('บันทึกแล้ว ดูได้ที่แท็บ “ประโยคสำเร็จรูป” → บันทึกไว้', 3200); }
    store.set('saved', saved);
    renderCats();
    if (!$('#phrases').hidden) renderPhrases();
  }

  /* ---------- phrases tab ---------- */
  var cat = store.get('cat', 'basic');
  var shown = [];
  function stripTone(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function renderCats() {
    var list = [{ id: 'saved', name: 'บันทึกไว้' }].concat(CATS.map(function (c) { return { id: c.id, name: c.name }; }));
    $('#cats').innerHTML = list.map(function (c) {
      return '<button role="tab" data-cat="' + c.id + '" aria-selected="' + (c.id === cat) + '">' + esc(c.name) +
        (c.id === 'saved' && saved.length ? '<span class="n">' + saved.length + '</span>' : '') + '</button>';
    }).join('');
  }
  function cardHTML(p, i) {
    var on = isSaved(p.zh);
    var main = p.listen
      ? '<span class="zh" lang="zh">' + esc(p.zh) + '</span><span class="py">' + esc(p.py) + '</span><span class="rd">อ่านว่า ' + esc(p.rd) + '</span><span class="mean">แปลว่า: ' + esc(p.th) + '</span>'
      : '<span class="th">' + esc(p.th) + '</span><span class="zh" lang="zh">' + esc(p.zh) + '</span>' +
        (p.py ? '<span class="py">' + esc(p.py) + '</span>' : '') + (p.rd ? '<span class="rd">อ่านว่า ' + esc(p.rd) + '</span>' : '');
    return '<article class="card' + (p.listen ? ' listen' : '') + '"><button class="say" data-pa="play" data-i="' + i + '" aria-label="ฟังเสียงภาษาจีน: ' + esc(p.th) + '">' + main + '</button>' +
      '<div class="acts"><button class="act" data-pa="play" data-i="' + i + '">' + IC.play + 'ฟัง</button>' +
      '<button class="act" data-pa="big" data-i="' + i + '">' + IC.big + 'ขยาย</button>' +
      '<button class="act' + (on && !p.saved ? ' on' : '') + '" data-pa="save" data-i="' + i + '">' + (p.saved ? IC.star + 'ลบ' : on ? IC.starOn + 'บันทึกแล้ว' : IC.star + 'บันทึก') + '</button></div></article>';
  }
  function renderPhrases() {
    var q = $('#q').value.trim();
    var items;
    var savedList = saved.map(function (s) { return { saved: true, th: s.th, zh: s.zh, py: s.py, rd: s.rd }; });
    if (q) {
      var qt = stripTone(q);
      var match = function (p) { return p.th.indexOf(q) >= 0 || p.zh.indexOf(q) >= 0 || (p.py && stripTone(p.py).indexOf(qt) >= 0); };
      items = savedList.filter(match).concat(ALL.filter(match));
    } else if (cat === 'saved') items = savedList;
    else {
      var c = CATS.filter(function (x) { return x.id === cat; })[0] || CATS[0];
      cat = c.id;
      items = ALL.filter(function (p) { return p.cat === c.id; });
    }
    shown = items;
    $('#plist').innerHTML = items.length ? items.map(cardHTML).join('') :
      '<p class="empty">' + (q ? 'ไม่พบประโยคนี้<br>ลองพิมพ์ในหน้า “คุย” เพื่อแปลได้เลย' : 'ยังไม่มีประโยคที่บันทึกไว้<br>กด “บันทึก” ใต้คำแปลในหน้า “คุย” เพื่อเก็บไว้ใช้ซ้ำ') + '</p>';
  }
  $('#cats').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-cat]');
    if (!b) return;
    cat = b.getAttribute('data-cat'); store.set('cat', cat);
    $('#q').value = '';
    renderCats(); renderPhrases();
    $('#plist').scrollTop = 0;
    b = $('#cats').querySelector('[data-cat="' + cat + '"]');
    if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  $('#q').addEventListener('input', renderPhrases);
  $('#plist').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pa]');
    if (!b) return;
    var p = shown[Number(b.getAttribute('data-i'))];
    if (!p) return;
    var a = b.getAttribute('data-pa');
    if (a === 'play') speak(p.zh, 'zh-CN');
    else if (a === 'big') showBig(p.zh, 'zh', p.py, (p.rd ? 'อ่านว่า ' + p.rd + ' · ' : '') + 'แปลว่า ' + p.th, 'zh-CN');
    else if (a === 'save') toggleSave(p);
  });

  /* ---------- big view ---------- */
  var bigSpeak = null, lastFocus = null;
  function showBig(main, lang, sub, small, tag) {
    lastFocus = document.activeElement;
    $('#bigMain').textContent = main;
    $('#bigMain').setAttribute('lang', lang);
    $('#bigSub').textContent = sub || '';
    $('#bigSub').hidden = !sub;
    $('#bigSmall').textContent = small || '';
    bigSpeak = function () { speak(main, tag); };
    $('#big').hidden = false;
    $('#bigClose').focus();
  }
  function closeBig() { $('#big').hidden = true; stopSpeaking(); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  $('#bigPlay').addEventListener('click', function () { if (bigSpeak) bigSpeak(); });
  $('#bigClose').addEventListener('click', closeBig);

  /* ---------- tabs ---------- */
  function setView(v) {
    if (rec) { try { rec.abort(); } catch (e) {} }
    $('#talk').hidden = v !== 'talk';
    $('#phrases').hidden = v !== 'phrases';
    $('#tabTalk').setAttribute('aria-selected', String(v === 'talk'));
    $('#tabPh').setAttribute('aria-selected', String(v === 'phrases'));
    store.set('view', v);
    document.body.classList.toggle('ph', v === 'phrases');
    if (v === 'talk') scrollEnd(); else renderPhrases();
  }
  $('#tabTalk').addEventListener('click', function () { setView('talk'); });
  $('#tabPh').addEventListener('click', function () { setView('phrases'); });

  /* ---------- install (add to home screen) ---------- */
  var deferredPrompt = null;
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; refreshInstall(); });
  window.addEventListener('appinstalled', function () { deferredPrompt = null; standalone = true; refreshInstall(); toast('ติดตั้งเรียบร้อย เปิดได้จากไอคอน “ล่ามจีน” บนหน้าจอ', 4000); });
  function doInstall() {
    if (!deferredPrompt) { openSheet(); return; }
    deferredPrompt.prompt();
    var p = deferredPrompt.userChoice;
    if (p && p.then) p.then(function () { deferredPrompt = null; refreshInstall(); });
  }
  function refreshInstall() {
    var box = $('#installBox');
    if (standalone) box.innerHTML = '<p>ติดตั้งเป็นแอปแล้ว เปิดจากไอคอน “ล่ามจีน” บนหน้าจอได้เลย</p>';
    else if (deferredPrompt) box.innerHTML = '<button class="wide" data-act="install">ติดตั้ง “ล่ามจีน” ไว้บนหน้าจอหลัก</button>';
    else if (isIOS) box.innerHTML = '<p>เปิดลิงก์นี้ด้วย <b>Safari</b> → แตะปุ่ม <b>แชร์</b> (สี่เหลี่ยมมีลูกศรชี้ขึ้น) → เลื่อนลงแล้วเลือก <b>“เพิ่มไปยังหน้าจอโฮม”</b> → กด <b>“เพิ่ม”</b></p>';
    else if (isAndroid) box.innerHTML = '<p>เปิดลิงก์นี้ด้วย <b>Chrome</b> → แตะ <b>⋮</b> มุมขวาบน → เลือก <b>“ติดตั้งแอป”</b> หรือ <b>“เพิ่มลงในหน้าจอหลัก”</b></p>';
    else box.innerHTML = '<p>เปิดลิงก์นี้บนมือถือ แล้วเพิ่มไว้บนหน้าจอหลัก จะใช้งานเหมือนแอปทั่วไป</p>';
    var ib = log.querySelector('[data-act="install"]');
    if (ib) ib.hidden = !deferredPrompt;
  }
  $('#installBox').addEventListener('click', function (e) { if (e.target.closest('[data-act="install"]')) doInstall(); });

  /* ---------- settings sheet ---------- */
  var sheet = $('#sheet');
  function openSheet(openId) {
    applySettingsUI();
    sheet.hidden = false;
    var d = openId && document.getElementById(openId);
    if (d) { d.open = true; setTimeout(function () { d.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50); }
    else sheet.querySelector('.sheetin').scrollTop = 0;
    $('#closeSet').focus();
  }
  function closeSheet() { sheet.hidden = true; $('#openSet').focus(); }
  $('#openSet').addEventListener('click', function () { openSheet(); });
  $('#closeSet').addEventListener('click', closeSheet);
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!$('#big').hidden) closeBig(); else if (!sheet.hidden) closeSheet();
  });
  function applySettingsUI() {
    var rb = document.querySelectorAll('#rates button');
    var best = null;
    for (var i = 0; i < rb.length; i++) {
      var d = Math.abs(Number(rb[i].getAttribute('data-rate')) - S.rate);
      if (!best || d < best.d) best = { d: d, el: rb[i] };
    }
    for (var j = 0; j < rb.length; j++) rb[j].setAttribute('aria-pressed', String(rb[j] === best.el));
    $('#autoZh').checked = !!S.autoZh;
    $('#autoTh').checked = !!S.autoTh;
    var r = document.querySelector('input[name="zhv"][value="' + S.zh + '"]');
    if (r) r.checked = true;
    $('#email').value = S.email || '';
    refreshInstall();
  }
  $('#rates').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-rate]');
    if (!b) return;
    S.rate = Number(b.getAttribute('data-rate')); saveS(); applySettingsUI();
    speak('你好', ttsTag('zh'));
  });
  $('#autoZh').addEventListener('change', function (e) { S.autoZh = e.target.checked; saveS(); });
  $('#autoTh').addEventListener('change', function (e) { S.autoTh = e.target.checked; saveS(); });
  sheet.addEventListener('change', function (e) {
    if (e.target.name === 'zhv') { S.zh = e.target.value; saveS(); toast('เปลี่ยนภาษาจีนแล้ว'); }
  });
  $('#email').addEventListener('change', function (e) {
    var v = e.target.value.trim();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast('อีเมลไม่ถูกต้อง'); return; }
    S.email = v; saveS(); toast(v ? 'บันทึกอีเมลแล้ว' : 'ลบอีเมลแล้ว');
  });
  function vStatus(label) {
    var el = $('#vstat');
    el.className = 'vstat'; el.textContent = 'กำลังทดสอบเสียง' + label + '…';
    return function (v, ok) {
      if (v && ok) { el.className = 'vstat good'; el.textContent = 'ใช้ได้ ✓ เสียง' + label + ': ' + v.name; }
      else if (v) { el.className = 'vstat'; el.textContent = 'พบเสียง' + label + ' (' + v.name + ') ถ้าไม่ได้ยิน ให้เปิดเสียงมือถือให้ดังขึ้น'; }
      else { el.className = 'vstat bad'; el.textContent = 'ไม่พบเสียง' + label + 'ในเครื่อง — ทำตามขั้นตอน “ไม่มีเสียงพูดออกมา” ด้านล่าง'; var h = $('#helpVoice'); if (h) h.open = true; }
    };
  }
  $('#testZh').addEventListener('click', function () { speak('你好，我是照顾孩子的阿姨。', ttsTag('zh'), null, vStatus('จีน')); });
  $('#testTh').addEventListener('click', function () { speak('สวัสดีค่ะ ทดสอบเสียงภาษาไทย', 'th-TH', null, vStatus('ไทย')); });
  var clearArm = 0;
  $('#clearLog').addEventListener('click', function (e) {
    var b = e.currentTarget;
    if (Date.now() - clearArm > 3500) { clearArm = Date.now(); b.textContent = 'แตะอีกครั้งเพื่อยืนยันการลบ'; setTimeout(function () { b.textContent = 'ลบประวัติการคุยทั้งหมด'; }, 3500); return; }
    clearArm = 0; msgs = []; persist(); renderLog(); b.textContent = 'ลบประวัติการคุยทั้งหมด'; toast('ลบประวัติแล้ว'); closeSheet();
  });
  $('#ver').textContent = 'ล่ามจีน เวอร์ชัน ' + VERSION;

  /* ---------- toast & banners ---------- */
  var toastT = 0;
  function toast(t, ms) {
    var el = $('#toast');
    el.textContent = t; el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { el.classList.remove('show'); }, ms || 2600);
  }
  var inLine = /\bLine\//i.test(UA);
  var inApp = inLine || /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly|BytedanceWebview/i.test(UA);
  function banner() {
    var el = $('#banner');
    if (inApp) { el.hidden = false; el.innerHTML = 'กำลังเปิดในแอปแชต ไมค์อาจใช้ไม่ได้ — แตะ <b>⋮</b> หรือ <b>···</b> มุมจอ แล้วเลือก <b>“เปิดในเบราว์เซอร์”</b>'; return; }
    if (navigator.onLine === false) { el.hidden = false; el.innerHTML = '<b>ไม่มีอินเทอร์เน็ต</b> — ประโยคสำเร็จรูปยังใช้ได้ การแปลประโยคใหม่ต้องต่อเน็ต'; return; }
    el.hidden = true;
  }
  window.addEventListener('online', banner);
  window.addEventListener('offline', banner);
  // เปิดจาก LINE: ขอให้ LINE เปิดในเบราว์เซอร์จริงแทน (ไมค์จะได้ใช้ได้)
  if (inLine && !/[?&]openExternalBrowser=1/.test(location.search)) {
    try {
      if (!sessionStorage.getItem('lc.ext')) {
        sessionStorage.setItem('lc.ext', '1');
        var u = new URL(location.href); u.searchParams.set('openExternalBrowser', '1');
        location.replace(u.toString());
      }
    } catch (e) {}
  }

  /* ---------- start ---------- */
  renderCats();
  renderLog();
  banner();
  refreshInstall();
  setView(store.get('view', 'talk') === 'phrases' ? 'phrases' : 'talk');
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  // ให้สคริปต์ทดสอบเรียกใช้ได้
  window.__lamchin = { translate: translate, norm: norm, chunk: chunk, pickVoice: pickVoice, send: send, S: S };
})();
