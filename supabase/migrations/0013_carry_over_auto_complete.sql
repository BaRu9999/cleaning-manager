-- =========================================================================
-- 繰越チェーンの自動完了対応
--   症状: 週1回などの低頻度清掃が pending/overdue のまま自動繰越（origin_task_id）を
--         重ねた末に完了しても、完了するのは鎖の末端（最新の1件）だけで、
--         それ以前の繰越元タスクは overdue のまま残り、完了率・未実施ランキング等の
--         集計で「同じ清掃が複数回未実施」としてダブルカウントされてしまう。
--   方針: タスク完了時（completeTaskAction）に origin_task_id を遡り、
--         まだ done/skipped でない繰越元タスクもまとめて done にする
--         （src/lib/cleaning/run-carry-over.ts の resolveCarryOverChain）。
--         新しいログ action 'complete_via_carry_over' を追加するため、
--         cleaning_logs.action の CHECK 制約を拡張する（0005・0010 と同じ方式）。
-- 適用: Supabase SQL Editor（0001〜0012 の後）
-- 既存 migration・既存データは変更しない（制約の拡張のみ）。
-- =========================================================================

do $$
declare
  con record;
begin
  for con in
    select c.conname
    from pg_constraint c
    join pg_class rel on rel.oid = c.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'cleaning_logs'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%action%'
  loop
    execute format('alter table public.cleaning_logs drop constraint %I', con.conname);
  end loop;
end $$;

alter table public.cleaning_logs add constraint cleaning_logs_action_check
  check (action in
    ('generate','start','complete','skip','reopen','uncomplete','carry_over','fulfilled_early',
     'complete_via_carry_over'));
