'use strict';

const KEY = 'jitsumu-mondaishu';            // ブラウザーの中に記録を残すときの名前
const { sections, rows } = window.MONDAI ?? { sections: [], rows: {} };
const $ = id => document.getElementById(id);

/* ---- 勉強の記録 ----
   {name: 名前, last: 前回の章, date: 最後に勉強した日時, done: {章: [答えを全部出した文の番号]}} */
let memory = null;                          // ブラウザーに残せないときの控え

function load() {
  try {
    const user = JSON.parse(localStorage.getItem(KEY)) ?? memory;
    return user?.name ? { ...user, done: user.done ?? {} } : null;
  } catch {
    return memory;
  }
}

function save(user) {
  memory = user;
  try {
    localStorage.setItem(KEY, JSON.stringify(user));
  } catch {
    notice('勉強の記録を残せませんでした。このブラウザーの設定では、閉じると記録が消えます。');
  }
}

function doneCount(user, name) {
  const marked = new Set(user.done[name]);
  return rows[name].reduce((sum, r) => sum + (marked.has(r[0]) ? r[4] : 0), 0);
}

let noticeTimer;
function notice(text) {
  $('notice').textContent = text;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 8000);
}

/* ---- 画面の切り替え ----
   URLの # で切り替えるので、スマホの「戻る」操作でも前の画面に戻れる */
const trail = [];

function go(to) {
  if (location.hash === '#' + to) show();
  else location.hash = to;
}

function back(to) {
  if (trail.at(-2) === to) history.back();
  else go(to);
}

function show() {
  let [screen, name] = decodeURIComponent(location.hash.slice(1)).split('/');
  const user = load();
  if (!['register', 'home', 'quiz'].includes(screen)) screen = 'cover';
  if (!user && (screen === 'home' || screen === 'quiz')) screen = 'register';
  if (user && screen === 'register') screen = 'home';
  if (screen === 'quiz' && !Object.hasOwn(rows, name)) screen = 'home';

  const here = screen === 'quiz' ? 'quiz/' + name : screen;
  if (trail.at(-2) === here) trail.pop();
  else if (trail.at(-1) !== here) trail.push(here);

  if ($('zoom').open) $('zoom').close();
  if ($('reset-ask').open) $('reset-ask').close();
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== screen;
  if (screen === 'home') showHome(user);
  if (screen === 'quiz') showQuiz(user, name);
}

/* 長い章名だけ字を小さくして1行に収める */
function fit(el) {
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth && size > 12) {
    size -= 0.5;
    el.style.fontSize = size + 'px';
  }
}

/* ---- 進み具合 ---- */
let book;

function showHome(user) {
  const last = sections.find(s => s.name === user.last) ?? sections[0];
  const started = Object.values(user.done).some(list => list.length);
  const d = new Date(user.date);
  $('greeting').textContent = `${user.name}さん、お疲れ様です。\n今日も1問ずつ進めましょう。`;
  $('last-date').textContent = '最後に勉強した日　' +
    [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('/');
  $('continue-label').textContent = started ? '前回の続きから' : 'はじめる';
  $('continue-name').textContent = last.name;
  $('continue').onclick = () => go('quiz/' + last.name);
  book ??= last.book;
  $('book').value = book;
  showSections(user);
}

function showSections(user) {
  $('sections').replaceChildren(...sections.filter(s => s.book === book).map(s => {
    const done = doneCount(user, s.name);
    const li = document.createElement('li');
    li.innerHTML = '<button><span class="sec-name"></span><span class="sec-count"></span><span class="bar"><i></i></span></button>';
    li.querySelector('.sec-name').textContent = s.name;
    li.querySelector('.sec-count').textContent = `${s.total}問中${done}問`;
    li.querySelector('i').style.width = (s.total ? done / s.total * 100 : 0) + '%';
    li.firstChild.onclick = () => go('quiz/' + s.name);
    return li;
  }));
  document.querySelectorAll('.sec-name').forEach(fit);
}

/* ---- 問題 ---- */
let quiz;                                   // 開いている章 {name, items: [{no, blanks, open, marked, el, body}]}

/* 空欄を左から open 個だけ開いた文にする。番号は開いても残す */
function bodyHtml(body, open) {
  let n = 0;
  return body.replace(/\[\[(?:([^|\]]*)\|)?([\s\S]*?)\]\]/g, (_, mark, answer) => {
    const opened = ++n <= open;
    const pic = answer.startsWith('<img');
    const width = pic ? 16 : Math.min(16, Math.max(5, (mark ? mark.length + 1 : 0) + answer.length + 1));
    const label = mark ? `<span class="mark">${mark}</span>` : '';
    const text = answer === '○' || answer === '×' ? `<span class="maru">${answer}</span>` : answer;
    return `<span class="blank${opened ? ' open' : ''}${pic ? ' pic' : ''}" style="min-width:min(${width}em,100%)">` +
      (opened ? (label && label + ' ') + text : label || '&nbsp;') + '</span>';
  });
}

function showQuiz(user, name) {
  const marked = new Set(user.done[name]);
  quiz = { name, items: [] };
  let start;                                // 続きから始める文
  const els = rows[name].map(([no, kind, num, body, blanks, fig]) => {
    if (kind === 'fig') {
      const el = document.createElement('button');
      el.className = 'fig';
      el.innerHTML = `<img src="${fig}" alt="図。押すと大きく表示します" loading="lazy" style="aspect-ratio:${1 / Number(num)}">`;
      el.onclick = () => zoom(fig, Number(num));
      return el;
    }
    const el = document.createElement({ h2: 'h2', q: 'h3', h3: 'h4', h4: 'h5' }[kind] ?? 'div');
    el.className = ['h2', 'q', 'h3', 'h4', 'p'].includes(kind) ? kind : 'item';
    let target = el;
    if (el.className === 'item') {
      el.innerHTML = `<span class="num${num.length > 1 || num.startsWith('※') ? ' wide' : ''}">${num}</span><span class="body"></span>`;
      target = el.lastChild;
    }
    if (!blanks) {
      target.innerHTML = body;
      return el;
    }
    const item = { no, blanks, body, el: target, marked: marked.has(no), open: marked.has(no) ? blanks : 0 };
    quiz.items.push(item);
    draw(item);
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.onclick = () => tap(item);
    el.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(item); }
    };
    if (!start && !item.marked) start = el;
    return el;
  });
  const reset = document.createElement('button');
  reset.id = 'reset';
  reset.className = 'btn';
  reset.textContent = 'この章をリセット';
  reset.onclick = () => $('reset-ask').showModal();
  const help = document.createElement('p');
  help.className = 'help';
  help.innerHTML = '問題文をタップすると、答えが1つずつ出ます。<br>全部出すと「進み」に記録されます。';
  $('rows-in').replaceChildren(...(quiz.items.length ? [help] : []), ...els, reset);
  $('quiz-title').textContent = name;
  count();
  fit($('quiz-title'));
  $('rows').scrollTop = marked.size && start ? start.offsetTop - 4 : 0;
}

function draw(item) {
  item.el.innerHTML = bodyHtml(item.body, item.open);
}

function count() {
  const sum = list => list.reduce((n, i) => n + i.blanks, 0);
  const done = sum(quiz.items.filter(i => i.marked));
  $('quiz-count').textContent = `進み ${done} / ${sum(quiz.items)}`;
  $('reset').disabled = !done;
}

/* 押すたびに左から1つずつ答えを出す。全部出たら記録し、次に押すと隠す */
function tap(item) {
  item.open = item.open >= item.blanks ? 0 : item.open + 1;
  draw(item);
  if (item.open < item.blanks) return;
  item.marked = true;
  count();
  const user = load();
  if (!user) return go('register');
  user.done[quiz.name] = [...new Set([...(user.done[quiz.name] ?? []), item.no])];
  user.last = quiz.name;
  user.date = new Date().toISOString();
  save(user);
  book = sections.find(s => s.name === quiz.name).book;
}

/* 「全部表示」で出した分は記録しない */
function openAll(on) {
  for (const item of quiz.items) {
    item.open = on ? item.blanks : 0;
    draw(item);
  }
}

/* 2周目用。開いている章の記録だけを消して、最初から始める */
function resetSection() {
  const user = load();
  if (!user) return go('register');
  delete user.done[quiz.name];
  save(user);
  showQuiz(user, quiz.name);
}

/* ---- 図の拡大 ---- 縦長の画面では、横長の図を90度回して大きく出す */
let zoomRatio;

function zoom(src, ratio) {
  zoomRatio = ratio;
  $('zoom-img').src = src;
  $('zoom').showModal();
  sizeZoom();
}

function sizeZoom() {
  if (!$('zoom').open) return;
  const { clientWidth: w, clientHeight: h } = $('zoom-box');
  const turn = zoomRatio < 1 && h > w;
  $('zoom-img').style.width = (turn ? h : w) + 'px';
  $('zoom-img').style.height = (turn ? w : h) + 'px';
  $('zoom-img').style.transform = 'translate(-50%, -50%)' + (turn ? ' rotate(90deg)' : '');
}

/* ---- 起動時のロゴ ---- 引継書アプリと同じ順番と速さで左から出す */
function intro() {
  const edge = [-10, 47.5, 93.5, 137, 200, 200, 200];
  let step = 0;
  const timer = setInterval(() => {
    if (++step > 6) {
      clearInterval(timer);
      $('intro').remove();
      return;
    }
    const b = edge[step];
    $('intro-poly').setAttribute('points', `-5,-5 ${b + 5.2},-5 ${b - 4.4},30 -5,30`);
    if (step >= 5) $('intro-tag').removeAttribute('visibility');
    $('intro-dots').textContent = '...'.slice(0, step % 4);
  }, 400);
}

/* ---- ボタンなどの準備 ---- */
$('start').onclick = () => go(load() ? 'home' : 'register');
$('name').oninput = () => { $('reg-ok').disabled = !$('name').value.trim(); };
$('reg-form').onsubmit = e => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  save({ name, last: sections[0].name, date: new Date().toISOString(), done: {} });
  history.replaceState(null, '', '#home');  // 登録の画面には戻らないようにする
  trail.pop();
  show();
};
$('reg-back').onclick = () => back('cover');
$('home-back').onclick = () => back('cover');
$('quiz-back').onclick = () => back('home');
$('show-all').onclick = () => openAll(true);
$('hide-all').onclick = () => openAll(false);
$('reset-no').onclick = () => $('reset-ask').close();
$('reset-yes').onclick = () => { $('reset-ask').close(); resetSection(); };
$('zoom-close').onclick = $('zoom-box').onclick = () => $('zoom').close();
$('book').append(...[...new Set(sections.map(s => s.book))].map(b => new Option(b, b)));
$('book').onchange = () => { book = $('book').value; showSections(load()); $('sections').scrollTop = 0; };
addEventListener('hashchange', show);
addEventListener('resize', () => {
  sizeZoom();
  if (!$('home').hidden) document.querySelectorAll('.sec-name').forEach(fit);
  if (!$('quiz').hidden) fit($('quiz-title'));
});

if (sections.length) {
  show();
  intro();
} else {
  $('intro').remove();
  notice('問題を読み込めませんでした。「data」フォルダーが同じ場所にあるか確認してください。');
}
