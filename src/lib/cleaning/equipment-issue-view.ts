/**
 * 設備異常（/admin/equipment-issues）の表示整形（純関数。v2 Phase 3）。
 * 取得（listEquipmentIssues）・状態変更（Server Actions）には触れず、
 * 並び順と状態・重要度の見せ方だけを扱う。
 */

import type { EquipmentSeverity, EquipmentStatus } from "@/config/constants";
import type { Tone } from "@/lib/ui/tone";

/** 表示順: 未対応 → 対応中 → 対応済み */
export const ISSUE_STATUS_ORDER: EquipmentStatus[] = ["open", "in_progress", "resolved"];

/** 状態の表示（色だけに頼らず記号 + 文字を併記） */
export const ISSUE_STATUS_META: Record<
  EquipmentStatus,
  { symbol: string; label: string; tone: Tone; description: string }
> = {
  open: { symbol: "!", label: "未対応", tone: "danger", description: "まだ誰も対応を始めていません" },
  in_progress: { symbol: "▶", label: "対応中", tone: "info", description: "対応を開始済みです" },
  resolved: { symbol: "✓", label: "対応済み", tone: "success", description: "解決として記録済みです" },
};

const SEVERITY_RANK: Record<EquipmentSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/** 重要度の表示（記号 + 文字 + 色） */
export const SEVERITY_META: Record<EquipmentSeverity, { symbol: string; tone: Tone }> = {
  critical: { symbol: "!!", tone: "danger" },
  high: { symbol: "!", tone: "danger" },
  medium: { symbol: "△", tone: "warning" },
  low: { symbol: "－", tone: "neutral" },
};

interface SortableIssue {
  status: EquipmentStatus;
  severity: EquipmentSeverity;
  reportedAt: string;
  resolvedAt: string | null;
}

/**
 * 表示用の並び替え。
 * - 未対応 → 対応中 → 対応済み
 * - 未解決（未対応・対応中）の中では重要度の高い順、同じなら報告の古い順（待たせている順）
 * - 対応済みは解決日時の新しい順（無ければ報告の新しい順）
 */
export function sortIssuesForDisplay<T extends SortableIssue>(issues: T[]): T[] {
  return [...issues].sort((a, b) => {
    const s = ISSUE_STATUS_ORDER.indexOf(a.status) - ISSUE_STATUS_ORDER.indexOf(b.status);
    if (s !== 0) return s;
    if (a.status === "resolved") {
      const ar = a.resolvedAt ?? a.reportedAt;
      const br = b.resolvedAt ?? b.reportedAt;
      return br.localeCompare(ar);
    }
    return (
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.reportedAt.localeCompare(b.reportedAt)
    );
  });
}

/** 状態ごとの件数 */
export function countIssuesByStatus(issues: { status: EquipmentStatus }[]): Record<EquipmentStatus, number> {
  const out: Record<EquipmentStatus, number> = { open: 0, in_progress: 0, resolved: 0 };
  for (const i of issues) {
    if (i.status in out) out[i.status] += 1;
  }
  return out;
}
