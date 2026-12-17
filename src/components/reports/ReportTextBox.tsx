"use client";

import { useEffect, useMemo, useState } from "react";
import { buildReportText } from "@/lib/reports/report-text";
import type { StatTask } from "@/lib/cleaning/stats";
import { Field, TextInput, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";

const NAME_STORAGE_KEY = "cleaning-manager:report-text:reporter-name";

/**
 * LINE・チャット等にそのまま貼れる報告文。完了率・未完了項目はデータから自動で埋め、
 * 報告者名だけ入力する。報告者名はこの端末に記憶し、次回も使い回せるようにする。
 */
export function ReportTextBox({
  periodType,
  period,
  tasks,
}: {
  periodType: "week" | "month";
  period: { from: string; to: string };
  tasks: StatTask[];
}) {
  const [name, setName] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(NAME_STORAGE_KEY);
      if (saved) setName(saved);
    } catch {
      // プライベートブラウジング等で読めない場合は無視
    }
  }, []);

  const text = useMemo(
    () => buildReportText({ periodType, period, tasks, reporterName: name }),
    [periodType, period, tasks, name],
  );

  function handleNameChange(value: string) {
    setName(value);
    setCopyState("idle");
    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, value);
    } catch {
      // 保存できなくても画面上の生成には影響しない
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      <p className="text-sm font-bold text-foreground">報告文（コピペ用）</p>
      <Field label="確認者（報告者名）" hint="入力した名前はこの端末に記憶されます">
        <TextInput
          value={name}
          onChange={(e) => handleNameChange(e.target.value)}
          placeholder="例：山田"
        />
      </Field>
      <Textarea value={text} readOnly rows={10} className="text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={handleCopy}>
          報告文をコピー
        </Button>
        <span aria-live="polite" className="text-xs font-bold">
          {copyState === "copied" ? (
            <span className="text-success-fg">✓ コピーしました</span>
          ) : null}
          {copyState === "failed" ? (
            <span className="text-danger-fg">
              ✕ コピーに失敗しました。上の欄を選択して手動でコピーしてください
            </span>
          ) : null}
        </span>
      </div>
      <p className="text-xs text-muted">
        「{periodType === "week" ? "来週" : "来月"}への引き継ぎ」は本システムに無い情報（対応担当・期限など）のため、
        必要な場合はコピー後に書き換えてください。
      </p>
    </div>
  );
}
