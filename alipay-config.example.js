/* 支付宝配置示例 — 绝不放真实密钥。
 * 真实接入时：把这份文件复制成服务端配置（例如 server/alipay-config.js，
 * 或放到环境变量），appId、商户私钥、支付宝公钥只放服务端。
 * 前端永远不要出现真实私钥。演示模式不需要填任何东西。
 */
window.ALIPAY_CONFIG_EXAMPLE = {
  appId: "请在支付宝开放平台创建应用后填写，例如 2026xxxxxxxxxxxx",
  gateway: "https://openapi.alipay.com/gateway.do",
  // 真实支付必须走你自己的后端：前端 POST /api/alipay/create，
  // 后端用支付宝 SDK（alipay-sdk）签名后返回支付链接 / tradeNo。
  // 不要在前端直接调支付宝网关、不要在前端签名。
  createOrderApi: "/api/alipay/create",
  notifyUrl: "https://你的域名/api/alipay/notify",
  returnUrl: "https://你的域名/pay/success",
  // 演示模式开关：true = 模拟收银台，不扣钱；false = 走真实后端接口。
  demoMode: true,
  products: [
    { id: "pro-monthly", name: "小账本管家高级版（1个月）", price: 9.9, testPrice: 0.01 }
  ]
};
