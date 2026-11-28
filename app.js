/* 小账本管家 app.js — 纯前端，数据只存本机 localStorage。
 * 智能体对话先用本地规则解析（parseAgentMessage），大模型是可选增强：
 * callLLM() 只在用户在页面设置里填了接口地址 + Key 后才会被调，
 * Key 只存 localStorage，不写进代码、不上传。
 */
(function () {
  'use strict';
  const LS_BOOK = 'xiaozhangben_books_v1';
  const LS_TODO = 'xiaozhangben_todos_v1';
  const LS_LLM = 'xiaozhangben_llm_v1';
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => '¥' + Number(n || 0).toFixed(2);
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const monthStr = (d) => (d || todayStr()).slice(0, 7);

  const EXPENSE_CATS = ['餐饮', '交通', '购物', '住房', '娱乐', '医疗', '其他'];
  const INCOME_CATS = ['工资', '兼职', '红包', '其他'];
  const FREE_TODO_LIMIT = 10;

  function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch (e) { return fallback; } }
  function save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
  let books = load(LS_BOOK, []);
  let todos = load(LS_TODO, []);

  // ---------- Tabs ----------
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((x) => x.classList.remove('active'));
    b.classList.add('active'); $('tab-' + b.dataset.tab).classList.add('active');
  }));

  // ---------- 记账 ----------
  const bkCat = $('bkCat');
  function fillCats(type) {
    bkCat.innerHTML = '';
    (type === 'income' ? INCOME_CATS : EXPENSE_CATS).forEach((c) => {
      const o = document.createElement('option'); o.value = c; o.textContent = c; bkCat.appendChild(o);
    });
  }
  fillCats('expense');
  $('bkType').addEventListener('change', (e) => fillCats(e.target.value));
  $('bkDate').value = todayStr();

  function monthsOf(list) {
    const s = new Set(list.map((b) => monthStr(b.date)));
    s.add(monthStr()); return [...s].sort().reverse();
  }
  function renderMonths() {
    const sel = $('monthFilter'); const cur = sel.value || monthStr();
    sel.innerHTML = '';
    monthsOf(books).forEach((m) => { const o = document.createElement('option'); o.value = m; o.textContent = m; sel.appendChild(o); });
    sel.value = cur;
  }

  function addBook(type, amount, cat, date, note) {
    amount = Number(amount);
    if (!amount || amount <= 0) return { ok: false, msg: '金额要大于 0 才能记。' };
    const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
    if (!cats.includes(cat)) cat = cats[cats.length - 1];
    books.unshift({ id: Date.now() + Math.random(), type, amount, cat, date: date || todayStr(), note: note || '' });
    save(LS_BOOK, books); renderAll();
    return { ok: true, msg: `记好了：${type === 'income' ? '收入' : '支出'} ${cat} ${fmt(amount)}${note ? '（' + note + '）' : ''}。` };
  }

  $('bookForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const r = addBook($('bkType').value, $('bkAmount').value, bkCat.value, $('bkDate').value, $('bkNote').value.trim());
    if (!r.ok) { alert(r.msg); return; }
    $('bkAmount').value = ''; $('bkNote').value = '';
    say('bot', r.msg);
  });

  function drawChart(rows) {
    const c = $('catChart'); const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const totals = {}; rows.filter((b) => b.type === 'expense').forEach((b) => { totals[b.cat] = (totals[b.cat] || 0) + b.amount; });
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    if (!entries.length) { ctx.fillStyle = '#999'; ctx.font = '15px sans-serif'; ctx.fillText('本月还没有支出，记一笔就能看到分类图。', 12, 30); return; }
    const max = entries[0][1]; const bw = 46; const gap = 18;
    entries.slice(0, 8).forEach(([cat, sum], i) => {
      const x = 14 + i * (bw + gap); const h = Math.max(6, (sum / max) * 150); const y = 190 - h;
      ctx.fillStyle = '#1677ff'; ctx.fillRect(x, y, bw, h);
      ctx.fillStyle = '#333'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(fmt(sum), x + bw / 2, y - 6); ctx.fillText(cat, x + bw / 2, 208);
    });
    ctx.textAlign = 'left';
  }

  function renderBooks() {
    renderMonths();
    const m = $('monthFilter').value || monthStr();
    const q = ($('searchInput').value || '').trim();
    const rows = books.filter((b) => monthStr(b.date) === m && (!q || (b.note + b.cat).includes(q)));
    const inc = rows.filter((b) => b.type === 'income').reduce((s, b) => s + b.amount, 0);
    const exp = rows.filter((b) => b.type === 'expense').reduce((s, b) => s + b.amount, 0);
    $('mIncome').textContent = fmt(inc); $('mExpense').textContent = fmt(exp);
    $('mBalance').textContent = fmt(inc - exp); $('mCount').textContent = rows.length + ' 笔';
    drawChart(rows);
    const top = Object.entries(rows.filter((b) => b.type === 'expense').reduce((o, b) => { o[b.cat] = (o[b.cat] || 0) + b.amount; return o; }, {}))
      .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, s]) => `${c} ${fmt(s)}`).join('、');
    $('catSummary').textContent = top ? `本月花得最多的：${top}。` : '';
    const tb = $('bookList'); tb.innerHTML = '';
    rows.slice(0, 100).forEach((b) => {
      const tr = document.createElement('tr');
      const cells = [b.date, b.type === 'income' ? '收入' : '支出', b.cat, b.note || '—', (b.type === 'income' ? '+' : '-') + fmt(b.amount)];
      cells.forEach((text, i) => {
        const td = document.createElement('td'); td.textContent = text;
        if (i === 4) td.className = b.type === 'income' ? 'green' : 'red';
        tr.appendChild(td);
      });
      const tdAction = document.createElement('td');
      const del = document.createElement('button'); del.className = 'btn ghost danger'; del.textContent = '删除';
      del.onclick = () => { books = books.filter((x) => x.id !== b.id); save(LS_BOOK, books); renderAll(); };
      tdAction.appendChild(del); tr.appendChild(tdAction); tb.appendChild(tr);
    });
    $('emptyBook').style.display = rows.length ? 'none' : 'block';
  }
  $('searchInput').addEventListener('input', renderBooks);
  $('monthFilter').addEventListener('change', renderBooks);

  // ---------- 待办 ----------
  function addTodo(title, due, priority) {
    if (!title || !title.trim()) return { ok: false, msg: '先说一下要办什么事。' };
    const open = todos.filter((t) => !t.done).length;
    if (open >= FREE_TODO_LIMIT && !window.XZBPay.isPro()) {
      return { ok: false, msg: `免费版未完成待办最多 ${FREE_TODO_LIMIT} 条，你现在有 ${open} 条。开通高级版就不限条数了。` };
    }
    todos.unshift({ id: Date.now() + Math.random(), title: title.trim(), due: due || '', priority: priority || '普通', done: false, createdAt: todayStr() });
    save(LS_TODO, todos); renderTodos();
    return { ok: true, msg: `记下了：${title.trim()}${due ? '，截止 ' + due : ''}。` };
  }
  $('todoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const r = addTodo($('tdTitle').value, $('tdDue').value, $('tdPriority').value);
    if (!r.ok) { alert(r.msg); return; }
    $('tdTitle').value = ''; $('tdDue').value = '';
  });
  function renderTodos() {
    const ul = $('todoList'); ul.innerHTML = '';
    const open = todos.filter((t) => !t.done);
    $('todoCount').textContent = open.length;
    $('todoLimitHint').textContent = window.XZBPay.isPro()
      ? '高级版已开通，待办不限条数。'
      : `免费版待办最多 ${FREE_TODO_LIMIT} 条未完成（现在 ${open.length} 条），开通高级版不限条数。`;
    const sorted = [...todos].sort((a, b) => (a.done - b.done) || ((a.due || '9999') < (b.due || '9999') ? -1 : 1));
    sorted.forEach((t) => {
      const li = document.createElement('li'); if (t.done) li.className = 'done';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.done;
      cb.onchange = () => { t.done = cb.checked; save(LS_TODO, todos); renderTodos(); };
      const sp = document.createElement('span'); sp.className = 'title'; sp.textContent = t.title;
      const pill = document.createElement('span'); pill.className = 'pill'; pill.textContent = t.priority;
      li.appendChild(cb); li.appendChild(sp); li.appendChild(pill);
      if (t.due) {
        const due = document.createElement('span');
        const diff = Math.round((new Date(t.due) - new Date(todayStr())) / 86400000);
        due.className = 'due' + (diff < 0 ? '' : diff <= 1 ? ' soon' : '');
        due.textContent = diff < 0 ? `已过期 ${-diff} 天（${t.due}）` : diff === 0 ? `今天到期（${t.due}）` : `${diff} 天后到期（${t.due}）`;
        li.appendChild(due);
      }
      const del = document.createElement('button'); del.className = 'btn ghost danger'; del.textContent = '删除';
      del.onclick = () => { todos = todos.filter((x) => x.id !== t.id); save(LS_TODO, todos); renderTodos(); };
      li.appendChild(del); ul.appendChild(li);
    });
    $('emptyTodo').style.display = todos.length ? 'none' : 'block';
  }

  // ---------- 智能体对话（本地规则解析 + 可选大模型接口） ----------
  function say(who, text) {
    const log = $('chatLog'); const d = document.createElement('div');
    d.className = 'msg ' + who; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight;
  }
  // 大模型接口：只在用户填了地址 + Key 后才调；Key 只存本机，不写代码。
  async function callLLM(text) {
    const cfg = load(LS_LLM, {});
    if (!cfg.endpoint || !cfg.key) return null;
    try {
      const res = await fetch(cfg.endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify({ model: cfg.model || 'glm-4.7-flash', messages: [{ role: 'user', content: '你是小账本管家。请用一句话回答，不要编数字。用户说：' + text }] })
      });
      const j = await res.json();
      return j?.choices?.[0]?.message?.content || null;
    } catch (e) { return null; }
  }
  function guessCat(note) {
    if (/饭|吃|午|晚|早餐|奶茶|咖啡|外卖/.test(note)) return '餐饮';
    if (/车|打车|地铁|公交|油|停车/.test(note)) return '交通';
    if (/衣服|鞋|买|购物|超市|菜/.test(note)) return '购物';
    if (/房租|水电|物业/.test(note)) return '住房';
    if (/电影|游戏|玩/.test(note)) return '娱乐';
    if (/药|看病|医院/.test(note)) return '医疗';
    return '餐饮';
  }
  function monthSum(type, cat) {
    const m = monthStr();
    return books.filter((b) => monthStr(b.date) === m && (!type || b.type === type) && (!cat || b.cat === cat))
      .reduce((s, b) => s + b.amount, 0);
  }
  async function parseAgentMessage(text) {
    const t = text.trim();
    // 1) 记账：午饭花了28块 / 打车15元 / 工资发了8000 / 收入5000
    let m = t.match(/(.+?)(花了|花|用了|支出|消费)\s*([0-9]+(?:\.[0-9]+)?)\s*(块|元|¥)?/);
    if (m) {
      const note = m[1].replace(/^(我|今天|刚才|刚刚)/, '').trim() || '支出';
      const r = addBook('expense', m[3], guessCat(note), todayStr(), note);
      return r.msg;
    }
    m = t.match(/(工资|收入|发了|到账|赚了).*?([0-9]+(?:\.[0-9]+)?)\s*(块|元|¥)?/);
    if (m && /工资|收入|发了|到账|赚/.test(t)) {
      const r = addBook('income', m[2], /工资/.test(t) ? '工资' : '其他', todayStr(), /工资/.test(t) ? '工资' : '收入');
      return r.msg;
    }
    // 2) 查询
    if (/这个月|本月/.test(t) && /花了多少|支出|花了/.test(t)) {
      const catM = t.match(/(餐饮|交通|购物|住房|娱乐|医疗)/);
      if (catM) return `这个月${catM[1]}一共花了 ${fmt(monthSum('expense', catM[1]))}。`;
      return `这个月一共收入 ${fmt(monthSum('income'))}，支出 ${fmt(monthSum('expense'))}，结余 ${fmt(monthSum('income') - monthSum('expense'))}。`;
    }
    if (/今天/.test(t) && /花了多少/.test(t)) {
      const s = books.filter((b) => b.date === todayStr() && b.type === 'expense').reduce((a, b) => a + b.amount, 0);
      return `今天一共花了 ${fmt(s)}。`;
    }
    // 3) 待办
    if (/提醒我|加个待办|待办|记得/.test(t)) {
      const title = t.replace(/^(提醒我|请提醒我|加个待办|记得|帮我记一下)/, '').replace(/明天|后天|今天/, '').trim();
      let due = '';
      if (/明天/.test(t)) { const d = new Date(); d.setDate(d.getDate() + 1); due = d.toISOString().slice(0, 10); }
      if (/后天/.test(t)) { const d = new Date(); d.setDate(d.getDate() + 2); due = d.toISOString().slice(0, 10); }
      const r = addTodo(title || '待办事项', due, '普通');
      return r.ok ? r.msg + '到日子我会在待办里标出来。' : r.msg;
    }
    if (/还有什么没做|没做完|待办有|要做/.test(t)) {
      const open = todos.filter((x) => !x.done);
      if (!open.length) return '待办都做完了，真棒。';
      return '还没做完的有：\n' + open.slice(0, 5).map((x, i) => `${i + 1}. ${x.title}${x.due ? '（截止 ' + x.due + '）' : ''}`).join('\n');
    }
    // 4) 实在听不懂：先试大模型（如果用户配了），否则给例子
    const llm = await callLLM(t);
    if (llm) return llm;
    return '我听懂的不多，先试试这几句：\n· 午饭花了28块\n· 这个月花了多少？\n· 提醒我明天交水电费\n· 还有什么没做完？';
  }
  async function handleChat(text) {
    if (!text.trim()) return;
    say('user', text);
    say('bot', await parseAgentMessage(text));
  }
  $('chatForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('chatInput').value; $('chatInput').value = ''; handleChat(v); });
  document.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => handleChat(b.dataset.say)));
  say('bot', '你好，我是小账本管家。\n说“午饭花了28块”我就帮你记一笔，说“这个月花了多少”我就帮你算，说“提醒我明天交水电费”我就帮你记个待办。');
  $('saveLlmBtn').addEventListener('click', () => {
    save(LS_LLM, { endpoint: $('llmEndpoint').value.trim(), model: $('llmModel').value.trim(), key: $('llmKey').value.trim() });
    $('llmSaved').textContent = '已保存到本机浏览器，不会上传。';
  });
  const llmCfg = load(LS_LLM, {});
  $('llmEndpoint').value = llmCfg.endpoint || ''; $('llmModel').value = llmCfg.model || '';

  // ---------- 支付 / 高级版 ----------
  function renderPro() {
    const pro = window.XZBPay.isPro();
    $('planBadge').textContent = pro ? '高级版' : '免费版';
    $('planBadge').className = 'badge' + (pro ? ' pro' : ' free');
    const orders = window.XZBPay.getOrders();
    const tb = $('orderList'); tb.innerHTML = '';
    orders.slice(0, 20).forEach((o) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${o.orderNo}</td><td>${fmt(o.amount)}</td><td>${o.status}</td><td>${(o.paidAt || o.createdAt || '').slice(0, 19).replace('T', ' ')}</td><td>${o.mode || ''}</td>`;
      tb.appendChild(tr);
    });
    $('emptyOrder').style.display = orders.length ? 'none' : 'block';
    $('payHint').textContent = pro ? '高级版已开通：月度报表、导出 CSV、待办不限条数都能用了。' : '';
    renderTodos();
  }
  $('demoPayToggle').addEventListener('change', (e) => { $('demoPayLabel').textContent = e.target.checked ? '开' : '关'; });
  $('payBtn').addEventListener('click', async () => {
    const amount = $('priceSelect').value;
    try {
      const { demo, order } = await window.XZBPay.startPay(amount, () => renderPro());
      if (!demo) return; // 真实模式已跳转支付宝
      $('sheetAmount').textContent = fmt(amount);
      $('sheetOrder').textContent = order.orderNo;
      $('paySheet').hidden = false;
      $('confirmPayBtn').onclick = () => {
        $('confirmPayBtn').disabled = true; $('confirmPayBtn').textContent = '支付中…';
        window.XZBPay.confirmDemoPay(order.orderNo, (o, stage) => {
          if (stage === 'paid') {
            $('paySheet').hidden = true;
            $('confirmPayBtn').disabled = false; $('confirmPayBtn').textContent = '确认支付';
            renderPro(); alert(`支付成功（演示，不扣钱）！订单 ${order.orderNo}，高级版已开通 1 个月。`);
          }
        });
      };
    } catch (err) { alert('下单失败：' + err.message); }
  });
  $('cancelPayBtn').addEventListener('click', () => { $('paySheet').hidden = true; renderPro(); });
  $('exportBtn').addEventListener('click', () => {
    if (!window.XZBPay.isPro()) { alert('导出 CSV 是高级版功能，先开通高级版（演示模式不用真付钱）。'); return; }
    const rows = [['日期', '类型', '分类', '备注', '金额']];
    books.forEach((b) => rows.push([b.date, b.type === 'income' ? '收入' : '支出', b.cat, b.note, b.amount]));
    const csv = '\uFEFF' + rows.map((r) => r.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `小账本管家-${monthStr()}.csv`; a.click();
  });

  // ---------- 演示数据 / 清空 ----------
  $('seedBtn').addEventListener('click', () => {
    if (books.length || todos.length) { if (!confirm('现在已有数据，点确定会再加一份演示数据。继续吗？')) return; }
    const m = monthStr(); const d = (day) => m + '-' + String(day).padStart(2, '0');
    const demoBooks = [
      { type: 'income', amount: 8000, cat: '工资', date: d('05'), note: '工资' },
      { type: 'expense', amount: 28, cat: '餐饮', date: d('10'), note: '午饭' },
      { type: 'expense', amount: 15, cat: '交通', date: d('10'), note: '打车' },
      { type: 'expense', amount: 120, cat: '购物', date: d('12'), note: '超市买菜' },
      { type: 'expense', amount: 45, cat: '餐饮', date: d('15'), note: '和朋友吃饭' },
      { type: 'expense', amount: 200, cat: '住房', date: d('01'), note: '水电费' },
    ].map((b, i) => ({ ...b, id: Date.now() + i }));
    books = [...demoBooks, ...books]; save(LS_BOOK, books);
    const demoTodos = [
      { title: '交水电费', due: d('20'), priority: '重要', done: false },
      { title: '给妈妈打电话', due: todayStr(), priority: '普通', done: false },
      { title: '整理本月账单', due: d('28'), priority: '普通', done: true },
    ].map((t, i) => ({ ...t, id: Date.now() + 100 + i, createdAt: todayStr() }));
    todos = [...demoTodos, ...todos]; save(LS_TODO, todos);
    renderAll(); alert('演示数据已填好：6 笔记账 + 3 个待办，去记账和待办页看看。');
  });
  $('clearBtn').addEventListener('click', () => {
    if (!confirm('确定清空本机的记账和待办吗？高级版和订单记录也会一起清掉。')) return;
    localStorage.removeItem(LS_BOOK); localStorage.removeItem(LS_TODO);
    localStorage.removeItem('xiaozhangben_pro_v1'); localStorage.removeItem('xiaozhangben_orders_v1');
    books = []; todos = []; renderAll();
  });

  function renderAll() { renderBooks(); renderTodos(); renderPro(); }
  renderAll();
  window.XZB = { addBook, addTodo, parseAgentMessage, get books() { return books; }, get todos() { return todos; } };
})();
