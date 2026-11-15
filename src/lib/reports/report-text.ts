/**
 * LINE・チャット等にそのまま貼れる「コピペ用報告文」の生成（純関数）。
 * 完了率・未完了項目などのデータは自動で埋め、報告者名だけを人が入力する想定。
 * 「来週/来月への引き継ぎ」は対応担当・期限など本システムに無い情報を含むため、
 * 常に「なし」を初期値とし、必要な場合はコピー後に人が手で書き換える。
 */

import { overallCompletion, type StatTask } from "@/lib/cleaning/stats";

function monthDayJp(dateStr: string): string {
  const m = Number.parseInt(dateStr.slice(5, 7), 10);
  const d = Number.parseInt(dateStr.slice(8, 10), 10);
  return `${m}月${d}日`;
}

const isMissed = (s: StatTask["status"]) => s === "overdue" || s === "pending";

/** 未完了の清掃項目を件数の多い順に「・項目名（n件）」の行配列で返す */
function missedItemLines(tasks: StatTask[]): string[] {
  const acc = new Map<string, number>();
  for (const t of tasks) {
    if (!isMissed(t.status)) continue;
    acc.set(t.masterName, (acc.get(t.masterName) ?? 0) + 1);
  }
  return [...acc.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"))
    .map(([name, count]) => (count > 1 ? `・${name}（${count}件）` : `・${name}`));
}

export function buildReportText(input: {
  periodType: "week" | "month";
  period: { from: string; to: string };
  tasks: StatTask[];
  reporterName: string;
}): string {
  const { periodType, period, tasks, reporterName } = input;
  const overall = overallCompletion(tasks);
  const titleLabel = periodType === "week" ? "清掃週間報告" : "清掃月間報告";
  const thisPeriod = periodType === "week" ? "今週" : "今月";
  const nextPeriod = periodType === "week" ? "来週" : "来月";
  const periodLabel = `${monthDayJp(period.from)}〜${monthDayJp(period.to)}`;
  const name = reporterName.trim() || "○○";

  const statsLine = `完了率${overall.rate}%（予定${overall.planned}件・完了${overall.done}件・未実施${overall.missed}件）`;
  const resultLines =
    overall.missed === 0
      ? [statsLine, "予定していた清掃はすべて完了しました。"]
      : [statsLine, "以下の清掃が未完了です。", ...missedItemLines(tasks)];

  return [
    `【${titleLabel}｜${periodLabel}】`,
    "",
    `お疲れさまです。${thisPeriod}の清掃チェック表をPDFで添付します。`,
    "",
    "■ 実施結果",
    ...resultLines,
    "",
    `■ ${nextPeriod}への引き継ぎ`,
    "なし",
    "",
    `確認者　${name}`,
  ].join("\n");
}
