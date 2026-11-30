// 生成 data/wordbooks/exam-frequency.txt（词书「按真题词频」排序用的计数表）
//
// 数据来源（CC BY-NC-SA 4.0）：
//   - https://github.com/exam-data/NETEMVocabulary  netem_full_list.json
//   - https://github.com/exam-data/CETVocabulary    cet_full_list.json
// 两份数据都是对同一套约 200 套试卷（四六级 / 考研 / 专四专八）做词形还原后的统计，
// 重叠词的计数完全一致（实测 4569 个重叠词，0 处不一致），因此合并时取较大值即可。
//
// 用法：
//   node docs/build-exam-frequency.mjs <netem_full_list.json> <cet_full_list.json>
// 输出：
//   data/wordbooks/exam-frequency.txt  每行「词条<tab>出现次数」，只保留出现过的词
//
// 只保留「单词 + 出现次数」两项事实性数据，不带释义、音标、例句。

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "data", "wordbooks", "exam-frequency.txt");

const [netemPath, cetPath] = process.argv.slice(2);
if (!netemPath || !cetPath) {
  console.error("用法：node docs/build-exam-frequency.mjs <netem_full_list.json> <cet_full_list.json>");
  process.exit(1);
}

function readCounts(path) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  const key = Object.keys(data)[0];
  const rows = data[key];
  if (!Array.isArray(rows)) throw new Error(`${path} 结构不对：${key} 不是数组`);
  const map = new Map();
  for (const row of rows) {
    const term = String(row["单词"] || "").trim().toLowerCase();
    const count = Number(row["词频"]) || 0;
    if (!term || count <= 0) continue;
    if (!map.has(term) || map.get(term) < count) map.set(term, count);
  }
  return map;
}

const merged = new Map();
for (const path of [netemPath, cetPath]) {
  for (const [term, count] of readCounts(path)) {
    if (!merged.has(term) || merged.get(term) < count) merged.set(term, count);
  }
}

const terms = [...merged.keys()].sort();
const header = [
  "# 词书真题词频：词条<tab>出现次数（约 200 套四六级 / 考研 / 专四专八试卷，词形还原后统计）",
  "# 来源 exam-data/NETEMVocabulary 与 exam-data/CETVocabulary，CC BY-NC-SA 4.0",
  "# 由 docs/build-exam-frequency.mjs 生成，勿手工编辑",
  ""
].join("\n");
const body = terms.map((term) => `${term}\t${merged.get(term)}`).join("\n");
writeFileSync(out, `${header}${body}\n`, "utf8");
console.log(`写入 ${out}：${terms.length} 个词`);
