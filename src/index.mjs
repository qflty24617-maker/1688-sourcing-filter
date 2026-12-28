#!/usr/bin/env node
/**
 * 1688 sourcing filter — CLI entry point.
 *
 * Usage:
 *   node src/index.mjs --login                       # first run: sign in to 1688 manually
 *   node src/index.mjs --keyword "手机支架" --need 10  # filter suppliers
 *
 * Read-only by design: it never touches cart, orders, or seller data.
 */

import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { collectCandidates, inspectOffer, rand, sleep } from './pages.mjs';
import { judge, toRow } from './filter.mjs';
import { writeJson, writeCsv } from './export.mjs';

const DEFAULTS = {
  keyword: '',
  need: 10,
  out: './out',
  profile: './profile',
  headless: false,
  minStock: 1,
  keepBrand: false,
  maxScan: 120,
  login: false,
};

function parseArgs(argv) {
  const args = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case '--keyword':
      case '-k':
        args.keyword = next();
        break;
      case '--need':
      case '-n':
        args.need = parseInt(next(), 10);
        break;
      case '--out':
      case '-o':
        args.out = next();
        break;
      case '--profile':
        args.profile = next();
        break;
      case '--min-stock':
        args.minStock = parseInt(next(), 10);
        break;
      case '--max-scan':
        args.maxScan = parseInt(next(), 10);
        break;
      case '--keep-brand':
        args.keepBrand = true;
        break;
      case '--headless':
        args.headless = true;
        break;
      case '--login':
        args.login = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
      default:
        if (a.startsWith('-')) {
          console.error(`Unknown flag: ${a}`);
          process.exit(2);
        }
    }
  }
  return args;
}

function printHelp() {
  console.log(`
1688 sourcing filter

  --keyword, -k   搜索关键词（必填，除非用 --login）
  --need,    -n   需要多少条合格结果，默认 10
  --out,     -o   输出目录，默认 ./out
  --profile       浏览器用户目录，默认 ./profile（保存 1688 登录态）
  --min-stock     最低库存阈值，默认 1
  --max-scan      最多检查多少个详情页，默认 120
  --keep-brand    保留有品牌商品（默认剔除，避免重新上架时的 IP 风险）
  --headless      无头模式（不推荐，1688 更容易触发验证）
  --login         打开浏览器，手动登录 1688 后回车

示例:
  node src/index.mjs --login
  node src/index.mjs --keyword "手机支架" --need 15 --out ./out
`);
}

async function waitEnter(text) {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  await rl.question(text);
  rl.close();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.login && !args.keyword) {
    printHelp();
    process.exit(2);
  }

  const profileDir = path.resolve(args.profile);
  await fs.mkdir(profileDir, { recursive: true });

  console.log(`[boot] profile: ${profileDir}`);
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: args.headless,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = context.pages()[0] || (await context.newPage());

  try {
    if (args.login) {
      await page.goto('https://www.1688.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
      console.log('[login] 请在弹出的浏览器里手动登录 1688（扫码或账号密码），登录完成后回到这里按回车。');
      await waitEnter('[login] 已登录？按回车继续... ');
      console.log('[login] 登录态已保存到 profile 目录，下次直接跑搜索即可。');
      return;
    }

    console.log(`[search] keyword = ${args.keyword}`);
    const candidates = await collectCandidates(page, args.keyword);
    console.log(`[search] 候选 ${candidates.length} 个`);

    if (candidates.length === 0) {
      console.log('[search] 没有拿到候选。常见原因：未登录、被要求验证、或页面结构调整。');
      console.log('         先运行一次  node src/index.mjs --login  再试。');
      return;
    }

    const rules = {
      minStock: args.minStock,
      requireBlankBrand: !args.keepBrand,
    };

    const results = [];
    const notes = [];
    const seen = new Set();
    let scanned = 0;

    for (const offer of candidates) {
      if (results.length >= args.need) break;
      if (scanned >= args.maxScan) {
        notes.push(`达到 maxScan 上限 ${args.maxScan}，提前结束`);
        break;
      }
      if (seen.has(offer.id)) continue;
      seen.add(offer.id);
      scanned++;

      let verdict;
      try {
        verdict = await inspectOffer(page, offer);
      } catch (err) {
        notes.push(`详情页失败 ${offer.id}: ${err.message}`);
        await sleep(rand(1500, 2500));
        continue;
      }

      const { keep, reasons } = judge(verdict, rules);
      const tag = `${offer.id} ${offer.title.slice(0, 26)}`;
      if (keep) {
        results.push(toRow(offer, verdict));
        console.log(`  ✓ ${tag}  库存=${verdict.stock ?? '?'} 起批=${verdict.moq ?? '?'}`);
      } else {
        console.log(`  ✗ ${tag}  ${reasons.join(' / ')}`);
      }

      await sleep(rand(1200, 2600));
    }

    const outDir = path.resolve(args.out);
    await fs.mkdir(outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const jsonFile = path.join(outDir, `result-${stamp}.json`);
    const csvFile = path.join(outDir, `result-${stamp}.csv`);

    await writeJson(jsonFile, {
      keyword: args.keyword,
      rules: { ...rules },
      scanned,
      kept: results.length,
      results,
      notes,
    });
    await writeCsv(csvFile, results);

    console.log(`\n[done] 扫描 ${scanned} 个，命中 ${results.length} 个`);
    console.log(`       ${jsonFile}`);
    console.log(`       ${csvFile}`);
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});