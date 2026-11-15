import { describe, expect, it } from "vitest";
import { buildReportText } from "./report-text";
import type { StatTask } from "@/lib/cleaning/stats";

function task(p: Partial<StatTask> & { status: StatTask["status"] }): StatTask {
  return {
    taskDate: "2026-11-10",
    masterId: "m1",
    masterName: "テスト項目",
    areaLabel: "テーブル",
    categoryLabel: "ホール",
    completedById: null,
    completedByName: null,
    ...p,
  };
}

describe("buildReportText", () => {
  it("未完了がゼロなら「すべて完了」の文を入れる", () => {
    const text = buildReportText({
      periodType: "week",
      period: { from: "2026-11-09", to: "2026-11-15" },
      tasks: [task({ status: "done" }), task({ status: "done" })],
      reporterName: "山田",
    });

    expect(text).toContain("【清掃週間報告｜11月9日〜11月15日】");
    expect(text).toContain("今週の清掃チェック表をPDFで添付します。");
    expect(text).toContain("完了率100%（予定2件・完了2件・未実施0件）");
    expect(text).toContain("予定していた清掃はすべて完了しました。");
    expect(text).toContain("■ 来週への引き継ぎ\nなし");
    expect(text).toContain("確認者　山田");
    expect(text).not.toContain("未完了です");
  });

  it("未完了があれば項目名と件数を多い順に列挙する", () => {
    const tasks: StatTask[] = [
      task({ status: "overdue", masterName: "排水溝清掃" }),
      task({ status: "overdue", masterName: "排水溝清掃" }),
      task({ status: "pending", masterName: "床モップ" }),
      task({ status: "done", masterName: "テーブル拭き" }),
      task({ status: "skipped", masterName: "休業中スキップ" }),
    ];
    const text = buildReportText({
      periodType: "week",
      period: { from: "2026-11-09", to: "2026-11-15" },
      tasks,
      reporterName: "",
    });

    expect(text).toContain("完了率25%（予定4件・完了1件・未実施3件）");
    expect(text).toContain("以下の清掃が未完了です。");
    expect(text).toContain("・排水溝清掃（2件）");
    expect(text).toContain("・床モップ");
    expect(text.indexOf("排水溝清掃")).toBeLessThan(text.indexOf("床モップ"));
    expect(text).not.toContain("休業中スキップ");
    expect(text).toContain("確認者　○○");
  });

  it("月次では「清掃月間報告」「今月」「来月」の文言になる", () => {
    const text = buildReportText({
      periodType: "month",
      period: { from: "2026-11-01", to: "2026-11-30" },
      tasks: [],
      reporterName: "鈴木",
    });

    expect(text).toContain("【清掃月間報告｜11月1日〜11月30日】");
    expect(text).toContain("今月の清掃チェック表をPDFで添付します。");
    expect(text).toContain("完了率0%（予定0件・完了0件・未実施0件）");
    expect(text).toContain("■ 来月への引き継ぎ\nなし");
  });
});
