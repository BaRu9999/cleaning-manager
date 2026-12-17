import { requireAdmin } from "@/lib/auth/guard";
import { getTimingRecords } from "@/lib/data/time-analysis-data";
import { addDays, jstDateString } from "@/lib/date/jst";
import {
  MIN_SAMPLE_FOR_RECOMMENDATION,
  SIGNIFICANT_DIFF_PCT,
  analyzeItemTimings,
  analyzeOverallTiming,
  overrunRanking,
} from "@/lib/cleaning/time-analysis";
import { barPct, formatMinutes, staffLoad } from "@/lib/cleaning/analysis-view";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { EmptyState } from "@/components/ui/EmptyState";
import { DefinitionNote } from "@/components/ui/DefinitionNote";
import { TimeAnalysisTable } from "@/components/admin/TimeAnalysisTable";
import { HBar, PeriodBanner, RangeTabs } from "@/components/admin/AnalysisParts";

export const dynamic = "force-dynamic";

const RANGES = [7, 30, 90];

export default async function TimeAnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireAdmin();
  const { days: daysRaw } = await searchParams;
  const days = RANGES.includes(Number(daysRaw)) ? Number(daysRaw) : 30;

  const today = jstDateString();
  const from = addDays(today, -(days - 1));
  const records = await getTimingRecords(from, today);

  const overall = analyzeOverallTiming(records);
  const items = analyzeItemTimings(records);
  const ranking = overrunRanking(items, 10);
  const loads = staffLoad(records);
  const maxLoadMinutes = Math.max(0, ...loads.map((s) => s.totalMinutes));
  const maxOverrun = Math.max(0, ...ranking.map((r) => r.diffPct ?? 0));

  return (
    <div className="space-y-4">
      <PageHeader
        title="実績時間分析"
        description="予想時間と実際にかかった時間を比べ、より正確な所要時間の目安を見つけます。"
        back={{ href: "/admin/analysis", label: "清掃漏れ分析" }}
      />

      <RangeTabs ranges={RANGES} current={days} hrefOf={(d) => `/admin/analysis/time?days=${d}`} />
      <PeriodBanner from={from} to={today}>
        直近{days}日・実績時間の記録がある完了タスク {records.length}件
      </PeriodBanner>

      {records.length === 0 ? (
        <EmptyState
          title="この期間の完了実績がありません"
          description="スタッフが清掃を完了すると（実際にかかった時間つきで）ここに集計されます。期間を広げて確認してください。"
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat
              label="平均推定時間"
              value={overall.avgEstimated ?? "—"}
              unit={overall.avgEstimated != null ? "分" : undefined}
            />
            <Stat label="平均実績時間" value={overall.avgActual} unit="分" emphasis />
            <Stat
              label="推定との差"
              value={
                overall.diffMinutes != null
                  ? overall.diffMinutes > 0
                    ? `+${overall.diffMinutes}`
                    : overall.diffMinutes
                  : "—"
              }
              unit={overall.diffMinutes != null ? "分" : undefined}
              tone={overall.diffMinutes != null && overall.diffMinutes > 0 ? "warning" : "neutral"}
            />
            <Stat
              label="時間超過率"
              value={overall.overrunRatePct}
              unit="%"
              tone={overall.overrunRatePct >= 50 ? "danger" : "neutral"}
            />
          </div>

          <DefinitionNote>
            集計対象は期間内に完了し、実績時間が記録された清掃タスクです。平均推定時間・時間超過率は推定時間が設定されている記録のみで計算します。
            時間超過率は実績が推定を上回った記録の割合です。推定との差は「平均実績 − 平均推定」です。
          </DefinitionNote>

          <Card as="section">
            <CardHeader
              title="時間超過ランキング"
              subtitle={`設定時間に対して実績中央値が上回っている項目（サンプル${MIN_SAMPLE_FOR_RECOMMENDATION}件以上・上位10件）`}
              action={
                <a href="#item-table" className="tap inline-flex items-center text-sm font-bold text-primary-fg hover:underline">
                  項目別の詳細 ↓
                </a>
              }
            />
            <CardBody className="space-y-0.5">
              {ranking.length === 0 ? (
                <EmptyState compact title="大きな超過は見つかりませんでした" />
              ) : (
                ranking.map((r, i) => (
                  <HBar
                    key={r.masterId ?? r.masterName}
                    label={`${i + 1}. ${r.masterName}`}
                    value={r.diffPct ?? 0}
                    max={maxOverrun}
                    valueText={`+${r.diffPct}%`}
                    tone="warning"
                    symbol="△"
                    href="#item-table"
                    sub={`設定 ${r.currentEstimate != null ? `${r.currentEstimate}分` : "未設定"} → 実績中央値 ${r.medianActual}分`}
                  />
                ))
              )}
            </CardBody>
          </Card>

          <Card as="section">
            <div id="item-table" className="scroll-mt-20">
              <CardHeader
                title="清掃項目別 平均・中央値・推奨時間"
                subtitle={`推奨は設定時間と実績中央値の差が${SIGNIFICANT_DIFF_PCT}%以上のときのみ表示（適用は手動）`}
              />
            </div>
            <CardBody>
              <TimeAnalysisTable items={items} />
            </CardBody>
          </Card>

          <Card as="section">
            <CardHeader
              title="スタッフ別 作業負荷"
              subtitle="担当として完了した件数・実績時間の合計と平均（名前順）"
            />
            <CardBody className="space-y-2">
              {loads.length === 0 ? (
                <EmptyState compact title="担当者が設定された実績はありません" />
              ) : (
                <div className="space-y-0.5">
                  {loads.map((s) => (
                    <HBar
                      key={s.staffId}
                      label={s.staffName}
                      value={s.totalMinutes}
                      max={maxLoadMinutes}
                      valueText={formatMinutes(s.totalMinutes)}
                      tone="info"
                      sub={`${s.count}件・平均${s.count > 0 ? Math.round(s.totalMinutes / s.count) : 0}分（期間内の合計の ${barPct(s.totalMinutes, loads.reduce((sum, x) => sum + x.totalMinutes, 0))}%）`}
                    />
                  ))}
                </div>
              )}
              <DefinitionNote>
                作業の速さを比べるための表示ではありません。担当の偏り（負荷の集中）を確認する目的で、名前順に並べています。
                担当者が未設定のタスクは含みません。
              </DefinitionNote>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
