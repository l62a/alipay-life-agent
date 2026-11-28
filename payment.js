/* payment.js — 支付宝支付链路：发现 → 下单 → 支付 → 开通 → 交付
 * 演示模式（默认）：本地模拟收银台，生成订单号，2 秒后模拟支付成功，
 * 写订单记录，开通高级版。绝不扣钱。
 * 真实模式：需要先在 alipay-config.example.js 按说明配好后端，
 * 再把 demoMode 关掉。真实模式下前端只做两件事：
 *   1) POST /api/alipay/create 拿后端签名后的支付参数；
 *   2) 拉起支付宝收银台 / 跳转 H5 支付链接。
 * 开通高级版只能以后端异步通知验签成功为准，前端回调不能单独作为开通依据。
 */
(function () {
  const store = {
    load() { try { return JSON.parse(localStorage.getItem('xiaozhangben_orders_v1') || '[]'); } catch (e) { return []; } },
    save(list) { localStorage.setItem('xiaozhangben_orders_v1', JSON.stringify(list)); }
  };

  function newOrderNo() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return 'XZB' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) +
      Math.floor(Math.random() * 900 + 100);
  }

  function isDemoMode() {
    const t = document.getElementById('demoPayToggle');
    return t ? t.checked : true;
  }

  // 真实模式的下单入口：调你自己的后端，后端签名后返回 payUrl / tradeNo。
  // 这里故意不写死任何真实地址，配好后端前会直接报错提示，不会悄悄扣钱。
  async function createAlipayOrderReal(amount) {
    const cfg = window.ALIPAY_CONFIG_EXAMPLE || {};
    const res = await fetch(cfg.createOrderApi || '/api/alipay/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'pro-monthly', amount, subject: '小账本管家高级版（1个月）' })
    });
    if (!res.ok) throw new Error('后端下单接口未就绪（' + res.status + '），请先按 alipay-config.example.js 配好服务端');
    return res.json(); // 期望返回 { payUrl, tradeNo } 或 { alipayTradeNo, payParams }
  }

  // 对外主入口：app.js 的“开通”按钮调这个。
  async function startPay(amount, onDone) {
    const orderNo = newOrderNo();
    const order = {
      orderNo, amount: Number(amount),
      status: '待支付', mode: isDemoMode() ? '演示' : '真实',
      createdAt: new Date().toISOString(), product: '小账本管家高级版（1个月）'
    };
    const list = store.load(); list.unshift(order); store.save(list);
    if (typeof onDone === 'function') onDone(order, 'created');

    if (isDemoMode()) {
      // 演示：打开模拟收银台，等用户点“确认支付”。
      return { demo: true, order };
    }
    // 真实：先让后端下单签名，再拉起支付宝。
    const data = await createAlipayOrderReal(amount);
    if (data && data.payUrl) window.location.href = data.payUrl;
    return { demo: false, order, data };
  }

  // 演示模式：用户在模拟收银台点“确认支付”后调这个。
  function confirmDemoPay(orderNo, onDone) {
    const list = store.load();
    const o = list.find((x) => x.orderNo === orderNo);
    if (!o) return null;
    o.status = '支付中';
    store.save(list);
    if (typeof onDone === 'function') onDone(o, 'paying');
    setTimeout(() => {
      const l2 = store.load();
      const o2 = l2.find((x) => x.orderNo === orderNo);
      if (o2) { o2.status = '已支付'; o2.paidAt = new Date().toISOString(); store.save(l2); }
      // 演示模式下开通：写本地订阅记录（真实模式下这一步必须由后端通知触发）。
      localStorage.setItem('xiaozhangben_pro_v1', JSON.stringify({
        active: true, orderNo, since: new Date().toISOString(), mode: '演示'
      }));
      if (typeof onDone === 'function') onDone(o2 || o, 'paid');
    }, 2000);
    return o;
  }

  function getOrders() { return store.load(); }
  function isPro() {
    try { return JSON.parse(localStorage.getItem('xiaozhangben_pro_v1') || 'null')?.active === true; }
    catch (e) { return false; }
  }

  window.XZBPay = { startPay, confirmDemoPay, getOrders, isPro, newOrderNo };
})();
