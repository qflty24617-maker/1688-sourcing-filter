# 1688 Sourcing Filter · 1688 选品过滤器

把 1688 搜索结果过滤成**真正能一件代发**的供应商清单。

Turning 1688.com search results into a shortlist of suppliers that are actually usable for one-piece dropshipping.

---

## 它解决什么问题

做跨境铺货或全托管上架，最耗时的环节不是找货，是**逐个点开详情页确认三件事**：

1. 能不能一件起批？—— 标着「2 个起批」「10 件起订」的，测试成本直接翻十倍
2. 还有没有库存？—— 库存 0 的链接上架后必然缺货退款
3. 品牌栏是不是空的？—— 带品牌的货重新上架会被判侵权，链接被下、店铺扣分

一个关键词搜出来 40 个结果，人工核对要 20 分钟。这个脚本把它压到几十秒，并且输出成可以丢进表格的 CSV。

## 工作原理

```
搜索页 → 提取候选 offerId（优先读页面内嵌的 window.data.offerV2，DOM 兜底）
      → 逐条打开详情页 → 读取渲染后的文本，识别 MOQ / 库存 / 品牌
      → 按规则判定 → 导出 JSON + CSV
```

三个信号都是从**已渲染的页面文本**里读的，不重放接口、不破解签名、不采集 cookie。

## 快速开始

```bash
npm install
npx playwright install chromium

# 首次：打开浏览器手动登录 1688，登录态存到 ./profile
npm start -- --login

# 之后：直接跑关键词
npm start -- --keyword "手机支架" --need 10 --out ./out
```

输出：

```
[search] 候选 42 个
  ✓ 682341059876  手机支架桌面懒人...  库存=3023 起批=1
  ✗ 701238845512  铝合金折叠支架...   起批 2 件
  ✗ 665120034478  品牌支架...        有品牌：Baseus
  ✗ 712003998821  磁吸支架...        无库存

[done] 扫描 18 个，命中 7 个
       ./out/result-2026-12-28T10-15-33.json
       ./out/result-2026-12-28T10-15-33.csv
```

**在线看一份完整输出**：[样例页](https://qflty24617-maker.github.io/1688-sourcing-filter/) — 18 个候选、3 个通过、4 条被拒原因，可展开原始 JSON。

## 参数

| 参数 | 默认 | 说明 |
|---|---|---|
| `--keyword, -k` | — | 搜索关键词 |
| `--need, -n` | `10` | 需要多少条合格结果，达标即停 |
| `--out, -o` | `./out` | 输出目录 |
| `--profile` | `./profile` | 浏览器用户目录，保存登录态 |
| `--min-stock` | `1` | 最低库存 |
| `--max-scan` | `120` | 最多检查多少个详情页，防止跑飞 |
| `--keep-brand` | 关 | 保留有品牌商品（做私标采购时才用） |
| `--headless` | 关 | 无头模式，**不推荐**，更容易触发验证 |

## 判定规则

默认策略是「一件代发可用」：

- MOQ 必须是 **1**
- 必须**有库存**（且不低于 `--min-stock`）
- 品牌栏必须**为空**（`无` / `未填写` / `其他` 也算空）

三条全部通过才进结果集。任意一条不通过，会在控制台打印被剔除的具体原因，方便你判断是选品太窄还是规则太严。

如果你做的是私标，用 `--keep-brand` 关掉品牌过滤。

## 输出字段

`offerId` · `title` · `shop` · `url` · `moq` · `stock` · `brand` · `inspectedAt`

CSV 带 UTF-8 BOM，Excel 直接双击打开不会乱码。

## 局限（先看这段再决定要不要用）

- **1688 的页面结构会变。** 结构化数据路径失效时会退回 DOM 抓取，但极端改版仍可能导致候选为空。出现了先跑 `--login` 确认登录态还在。
- **MOQ 和库存是文本识别**，遇到非标准写法（比如「≥1 件」）可能识别不到，会被算作不通过而不是误放行——宁可漏，不可错。
- **速度是刻意压低的**：每条详情页之间随机停顿 1.2–2.6 秒。跑 50 条大约 2–3 分钟。想快就调并发，但这个项目不提供并发。
- **不处理验证码。** 触发滑块时脚本会拿不到数据，需要你手动在浏览器里过一次。

## 合规与边界

- **只读**：不加入购物车、不下单、不修改任何卖家数据、不写任何 cookie 到磁盘以外的地方。
- 不并发、不重放接口、不模拟 App 协议，只用真实浏览器会话。
- 请遵守 1688 的用户协议和你所在地区的法律。本项目用于**自有采购调研**，不用于批量转载他人商品数据。
- 不提供任何绕过登录、验证码或风控的机制。触发风控时正确的做法是停下来，不是加大力度。

## Roadmap

- [ ] 关键词批量跑（从 txt 读多个词，合并去重）
- [ ] 供应商维度聚合（同一个店铺命中多少 SKU）
- [ ] 输出直接对接上架工具的字段映射
- [ ] 截图存档，作为选品决策的证据

## License

MIT

---

## English

**What it does:** filters 1688 search results down to suppliers you can actually test with a single unit — MOQ = 1, in stock, and no brand attribute (branded SKUs get taken down when relisted).

**Why:** manually opening 40 detail pages to check MOQ, stock and brand takes ~20 minutes per keyword. This does it in under a minute and gives you a CSV.

**Quick start**

```bash
npm install && npx playwright install chromium
npm start -- --login                                  # sign in once, saved to ./profile
npm start -- --keyword "phone stand" --need 10
```

**Rules:** MOQ must be 1 · stock must be > 0 · brand field must be blank. Every rule can be relaxed (`--keep-brand`, `--min-stock`). Rejected items print the exact reason.

**Honest limits:** 1688 changes its DOM; text-based MOQ/stock parsing fails closed (it drops items rather than letting bad ones through); it is deliberately slow; it does not solve captchas.

**Compliance:** read-only. No cart, no orders, no seller data mutation, no concurrency, no API replay. Use it for your own sourcing research.

Built by **Jack** — automation for e-commerce ops (listing pipelines, scrapers, RPA, internal consoles).
Telegram: [@jack_studio_cn](https://t.me/jack_studio_cn)

**Other open-source bits:** [playwright-rc-select](https://github.com/qflty24617-maker/playwright-rc-select) — dependable Ant Design / rc-select automation for Playwright (virtual lists, portalled panels, Turkish text, verified read-back). [Live demo](https://qflty24617-maker.github.io/playwright-rc-select/).