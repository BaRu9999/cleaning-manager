import Link from "next/link";
import { Camera, CheckCircle2, CircleSlash, Search, SlidersHorizontal, X } from "lucide-react";
import { requireReportViewer } from "@/lib/auth/guard";
import { listMasters } from "@/lib/data/masters";
import { getStoreSettings } from "@/lib/data/settings";
import {
  FREQUENCIES,
  FREQUENCY_LABELS,
  PHOTO_REQUIREMENTS,
  PHOTO_REQUIREMENT_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
} from "@/config/constants";
import { describeRule } from "@/lib/cleaning/recurrence";
import { slotLabel } from "@/lib/cleaning/slots";
import { formatWorkload } from "@/lib/cleaning/workload";
import {
  MASTER_SORTS,
  MASTER_SORT_LABELS,
  MASTER_STATUS_FILTERS,
  MASTER_STATUS_FILTER_LABELS,
  activeFilterCount,
  buildMasterListHref,
  filterMasters,
  masterFilterOptions,
  parseMasterListQuery,
  sortMasters,
  type MasterListQuery,
} from "@/lib/cleaning/master-list";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { MasterRowActions } from "@/components/master/MasterRowActions";
import { MasterDetailPanel } from "@/components/master/MasterDetailPanel";

export const dynamic = "force-dynamic";

type MasterRow = Awaited<ReturnType<typeof listMasters>>[number];

const BASE_PATH = "/admin/master";

export default async function MasterListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // 権限ガードは従来どおり（絞り込みはガード通過後に取得済みデータへ適用するだけ）
  const me = await requireReportViewer();
  const [masters, store, sp] = await Promise.all([
    listMasters({ includeInactive: true }),
    getStoreSettings(),
    searchParams,
  ]);
  const isAdmin = me.role === "admin";

  const query = parseMasterListQuery(sp);
  const rows = sortMasters(filterMasters(masters, query), query.sort);
  const options = masterFilterOptions(masters);
  const filterCount = activeFilterCount(query);
  const activeTotal = masters.filter((m) => m.active).length;

  function frequencyOf(m: MasterRow): string {
    return m.schedules.length
      ? m.schedules
          .map((s) =>
            describeRule({
              frequency: s.frequency,
              weekdays: s.weekdays,
              daysOfMonth: s.daysOfMonth,
              intervalDays: s.intervalDays,
              anchorDate: s.anchorDate,
            }),
          )
          .join(" / ")
      : "スケジュール未設定";
  }

  function slotTextsOf(m: MasterRow): string[] {
    return m.schedules.map(
      (s) => slotLabel(s.timeSlot, store.timeSlots) + (s.dueTime ? ` 〜${s.dueTime.slice(0, 5)}` : ""),
    );
  }

  function assigneeOf(m: MasterRow): string {
    return (m.position ? m.position : "指定なし") + (m.defaultAssigneeName ? `（${m.defaultAssigneeName}）` : "");
  }

  function areaOf(m: MasterRow): string {
    return (m.categoryName || "未分類") + (m.areaName ? ` / ${m.areaName}` : "");
  }

  const nameCell = (m: MasterRow) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {isAdmin ? (
        <Link href={`/admin/master/${m.id}`} className="font-bold text-primary-fg hover:underline">
          {m.name}
        </Link>
      ) : (
        <span className="font-bold text-slate-900">{m.name}</span>
      )}
      {m.priority === "high" ? <Badge tone="high">▲ 優先</Badge> : null}
      {m.priority === "low" ? <Badge tone="neutral">▽ 優先度低</Badge> : null}
      <div className="basis-full">
        <MasterDetailPanel master={m} frequencyText={frequencyOf(m)} slotTexts={slotTextsOf(m)} />
      </div>
    </div>
  );

  const slotBadges = (m: MasterRow) => (
    <div className="flex flex-wrap gap-1">
      {m.schedules.length === 0 ? <span className="text-xs text-muted">—</span> : null}
      {m.schedules.map((s, i) => (
        <Badge key={s.id} tone="info">
          {slotTextsOf(m)[i]}
        </Badge>
      ))}
    </div>
  );

  const photoBadge = (m: MasterRow) => (
    <Badge tone={m.photoRequirement === "required" ? "high" : "neutral"}>
      <Camera className="h-3 w-3" aria-hidden />
      {PHOTO_REQUIREMENT_LABELS[m.photoRequirement]}
    </Badge>
  );

  const statusBadge = (m: MasterRow) =>
    m.active ? (
      <Badge tone="done">
        <CheckCircle2 className="h-3 w-3" aria-hidden />
        有効
      </Badge>
    ) : (
      <Badge tone="skipped">
        <CircleSlash className="h-3 w-3" aria-hidden />
        無効
      </Badge>
    );

  const columns: DataTableColumn<MasterRow>[] = [
    { key: "name", header: "清掃項目名", primary: true, className: "min-w-[12rem]", render: nameCell },
    { key: "area", header: "カテゴリー / エリア", render: areaOf },
    { key: "frequency", header: "実施頻度", render: frequencyOf },
    { key: "slot", header: "時間帯・期限", render: slotBadges },
    {
      key: "photo",
      header: "写真・目安",
      render: (m) => (
        <div className="flex flex-wrap gap-1">
          {photoBadge(m)}
          {m.estimatedMinutes != null ? (
            <Badge tone="neutral">{formatWorkload(m.estimatedMinutes)}</Badge>
          ) : null}
        </div>
      ),
    },
    { key: "assignee", header: "担当", render: assigneeOf },
    { key: "active", header: "状態", render: statusBadge },
    ...(isAdmin
      ? [
          {
            key: "actions",
            header: "操作",
            className: "text-right",
            render: (m: MasterRow) => <MasterRowActions id={m.id} active={m.active} name={m.name} />,
          },
        ]
      : []),
  ];

  // スマホ用カード（項目を省略せず縦に並べる）
  const renderCard = (m: MasterRow) => (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">{nameCell(m)}</div>
        <div className="shrink-0">{statusBadge(m)}</div>
      </div>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1 text-sm">
        <dt className="text-muted">場所</dt>
        <dd className="text-slate-800">{areaOf(m)}</dd>
        <dt className="text-muted">頻度</dt>
        <dd className="text-slate-800">{frequencyOf(m)}</dd>
        <dt className="text-muted">時間帯</dt>
        <dd>{slotBadges(m)}</dd>
        <dt className="text-muted">写真・目安</dt>
        <dd className="flex flex-wrap gap-1">
          {photoBadge(m)}
          <Badge tone="neutral">{formatWorkload(m.estimatedMinutes)}</Badge>
        </dd>
        <dt className="text-muted">担当</dt>
        <dd className="text-slate-800">{assigneeOf(m)}</dd>
      </dl>
      {isAdmin ? (
        <div className="flex justify-end border-t border-border pt-2">
          <MasterRowActions id={m.id} active={m.active} name={m.name} />
        </div>
      ) : null}
    </div>
  );

  const chips = filterChips(query, options);
  const advancedOpen =
    filterCount - (query.q ? 1 : 0) > 0 || query.sort !== "name";

  return (
    <div className="space-y-3">
      <PageHeader
        title="清掃項目マスタ"
        description="清掃名・場所・頻度・時間帯・担当・写真要否を登録します。ここで登録した内容から毎日の清掃タスクが自動生成されます。"
        action={
          <Link href="/admin/master/new">
            <Button size="sm">＋ 新規登録</Button>
          </Link>
        }
      />

      {/* 絞り込み: GET フォーム（送信はブラウザのフルナビゲーション。クライアント状態に依存しない） */}
      <form
        method="get"
        action={BASE_PATH}
        role="search"
        aria-label="清掃項目の絞り込み"
        className="rounded-xl border border-border bg-surface p-3 shadow-sm"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field label="キーワード" hint="清掃名・カテゴリー・エリア・説明・担当で検索">
              <TextInput
                type="search"
                name="q"
                defaultValue={query.q}
                placeholder="例: シンク"
                enterKeyHint="search"
              />
            </Field>
          </div>
          <Button type="submit" className="sm:mb-5">
            <Search className="h-4 w-4" aria-hidden />
            検索
          </Button>
        </div>

        <details className="group mt-2" open={advancedOpen}>
          <summary className="tap inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-sm font-bold text-primary-fg [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            絞り込み・並び替え
            {filterCount - (query.q ? 1 : 0) > 0 ? (
              <span className="tabular ml-1 rounded-md bg-primary-subtle px-1.5 text-xs">
                {filterCount - (query.q ? 1 : 0)}件指定中
              </span>
            ) : null}
          </summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="カテゴリー">
              <Select name="category" defaultValue={query.category}>
                <option value="">すべて</option>
                {options.categories.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="エリア">
              <Select name="area" defaultValue={query.area}>
                <option value="">すべて</option>
                {options.areas.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="有効 / 無効">
              <Select name="status" defaultValue={query.status}>
                {MASTER_STATUS_FILTERS.map((s) => (
                  <option key={s} value={s}>
                    {MASTER_STATUS_FILTER_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="頻度">
              <Select name="frequency" defaultValue={query.frequency}>
                <option value="">すべて</option>
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="写真要否">
              <Select name="photo" defaultValue={query.photo}>
                <option value="">すべて</option>
                {PHOTO_REQUIREMENTS.map((p) => (
                  <option key={p} value={p}>
                    {PHOTO_REQUIREMENT_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="優先度">
              <Select name="priority" defaultValue={query.priority}>
                <option value="">すべて</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="並び替え">
              <Select name="sort" defaultValue={query.sort}>
                {MASTER_SORTS.map((s) => (
                  <option key={s} value={s}>
                    {MASTER_SORT_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                この条件で表示
              </Button>
            </div>
          </div>
        </details>
      </form>

      {/* 件数・指定中の条件 */}
      <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
        <span className="font-bold text-foreground">
          <span className="tabular">{rows.length}</span> 件を表示
        </span>
        <span className="text-muted">
          （全 <span className="tabular">{masters.length}</span> 件 ・ 有効 <span className="tabular">{activeTotal}</span> ・ 無効{" "}
          <span className="tabular">{masters.length - activeTotal}</span>）
        </span>
        {chips.map((c) => (
          <a
            key={c.key}
            href={buildMasterListHref(BASE_PATH, query, [c.key])}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary-border bg-primary-subtle px-2 text-xs font-bold text-primary-fg hover:underline"
            aria-label={`条件「${c.label}」を外す`}
          >
            {c.label}
            <X className="h-3.5 w-3.5" aria-hidden />
          </a>
        ))}
        {filterCount > 0 ? (
          <a
            href={buildMasterListHref(BASE_PATH, query, [
              "q",
              "category",
              "area",
              "status",
              "frequency",
              "photo",
              "priority",
            ])}
            className="inline-flex min-h-9 items-center rounded-md px-2 text-xs font-bold text-slate-700 underline"
          >
            フィルタをすべて解除
          </a>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(m) => m.id}
        dense
        cardBreakpoint="lg"
        renderCard={renderCard}
        emptyMessage={
          masters.length === 0
            ? "清掃項目がまだありません。「新規登録」から最初の清掃項目を追加してください。"
            : "条件に一致する清掃項目はありません。条件を変えるか「フィルタをすべて解除」を押してください。"
        }
      />

      <p className="text-xs text-muted">
        頻度の種類: {Object.values(FREQUENCY_LABELS).join(" / ")}
      </p>
    </div>
  );
}

/** 指定中の絞り込み条件を「外せるチップ」用の表示に変換する */
function filterChips(
  q: MasterListQuery,
  options: ReturnType<typeof masterFilterOptions>,
): { key: keyof MasterListQuery; label: string }[] {
  const out: { key: keyof MasterListQuery; label: string }[] = [];
  const labelOf = (list: { value: string; label: string }[], v: string) =>
    list.find((o) => o.value === v)?.label ?? v;
  if (q.q) out.push({ key: "q", label: `キーワード: ${q.q}` });
  if (q.category) out.push({ key: "category", label: `カテゴリー: ${labelOf(options.categories, q.category)}` });
  if (q.area) out.push({ key: "area", label: `エリア: ${labelOf(options.areas, q.area)}` });
  if (q.status !== "all") out.push({ key: "status", label: MASTER_STATUS_FILTER_LABELS[q.status] });
  if (q.frequency) out.push({ key: "frequency", label: `頻度: ${FREQUENCY_LABELS[q.frequency]}` });
  if (q.photo) out.push({ key: "photo", label: PHOTO_REQUIREMENT_LABELS[q.photo] });
  if (q.priority) out.push({ key: "priority", label: `優先度: ${PRIORITY_LABELS[q.priority]}` });
  return out;
}
