"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Camera, Check, CircleSlash, Loader2, Play, Wrench } from "lucide-react";
import {
  MAX_PHOTOS_PER_TASK,
  MAX_PHOTO_BYTES,
  PHOTO_BUCKET,
  type PhotoRequirement,
  type TaskStatus,
} from "@/config/constants";
import { createClient } from "@/lib/supabase/client";
import { resizeImage } from "@/lib/media/resizeImage";
import { saveFlash } from "@/lib/ui/flash";
import {
  ensureCurrentBuildBeforeAction,
  reloadWithFreshDocument,
} from "@/lib/ui/auto-reload";
import { formatWorkload } from "@/lib/cleaning/workload";
import {
  completeDraftKey,
  parseCompleteDraft,
  photoCountLabel,
  serializeCompleteDraft,
} from "@/lib/cleaning/task-detail-view";
import {
  attachPhotoAction,
  completeTaskAction,
  deletePhotoAction,
  startTaskAction,
} from "@/lib/data/task-actions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Textarea, TextInput } from "@/components/ui/Field";
import { PhotoRequirementBadge } from "./PhotoRequirementBadge";
import { SkipTaskForm } from "./SkipTaskForm";
import { ReportEquipmentIssueForm } from "./ReportEquipmentIssueForm";

interface PhotoItem {
  id: string;
  signedUrl: string | null;
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export function CompleteForm({
  taskId,
  taskDate,
  status,
  photoRequirement,
  initialPhotos,
  canOperate,
  masterId,
  areaId,
  masterName,
  estimatedMinutes,
}: {
  taskId: string;
  taskDate: string;
  status: TaskStatus;
  photoRequirement: PhotoRequirement;
  initialPhotos: PhotoItem[];
  canOperate: boolean;
  masterId?: string | null;
  areaId?: string | null;
  masterName?: string;
  /** 実績時間欄の補助文（目安の表示）用。表示のみ */
  estimatedMinutes?: number | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // v2 Phase 2: 写真に関するエラーは写真欄の近くに出す（表示位置のみ。処理は従来どおり）
  const [photoError, setPhotoError] = useState<string | null>(null);
  // v2 Phase 2: 複数枚アップロード時の進捗表示（n枚目 / 全体）。表示専用
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>(initialPhotos);
  const [comment, setComment] = useState("");
  const [minutes, setMinutes] = useState("");
  const [showSkip, setShowSkip] = useState(false);
  const [showIssue, setShowIssue] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  // storage が使える端末でのみ「一時保存」の案内を出す（使えない端末で誤った案内をしない）
  const [draftAvailable, setDraftAvailable] = useState(false);
  const draftLoadedRef = useRef(false);
  // 「清掃開始」クリック直後に完了ボタン側へ即切替（失敗時は自動でstatusへ戻る＝ロールバック）。
  // ヘッダーの状態バッジ・操作履歴はrefresh後の実データを待つ（このフォームの表示のみ即時反映）。
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(status);

  const needPhoto = photoRequirement === "required" && photos.length === 0;
  const finished = status === "done" || status === "skipped";

  // v2 Phase 2: 入力消失防止。完了コメント・実績時間をこの端末の sessionStorage に一時保存し、
  // 再読み込み（通信エラー時の自動復旧 reload を含む）後に復元する。サーバーへは送らない。
  // 完了/スキップ済みのタスクでは下書きを破棄する。
  useEffect(() => {
    try {
      const key = completeDraftKey(taskId);
      if (finished) {
        window.sessionStorage.removeItem(key);
      } else {
        const draft = parseCompleteDraft(window.sessionStorage.getItem(key));
        if (draft) {
          setComment(draft.comment);
          setMinutes(draft.minutes);
          setDraftRestored(true);
        }
        setDraftAvailable(true);
      }
    } catch {
      // プライベートモード等で storage が使えない場合は何もしない（従来どおりの挙動）
    }
    draftLoadedRef.current = true;
  }, [taskId, finished]);

  useEffect(() => {
    if (!draftLoadedRef.current || finished) return;
    try {
      const key = completeDraftKey(taskId);
      const raw = serializeCompleteDraft({ comment, minutes });
      if (raw) window.sessionStorage.setItem(key, raw);
      else window.sessionStorage.removeItem(key);
    } catch {
      // storage 不可時は保存しない
    }
  }, [taskId, finished, comment, minutes]);

  function clearDraft() {
    try {
      window.sessionStorage.removeItem(completeDraftKey(taskId));
    } catch {
      // storage 不可時は何もしない
    }
  }

  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    if (photos.length + files.length > MAX_PHOTOS_PER_TASK) {
      setPhotoError(
        `写真は最大 ${MAX_PHOTOS_PER_TASK} 枚までです（あと ${Math.max(0, MAX_PHOTOS_PER_TASK - photos.length)} 枚追加できます）`,
      );
      return;
    }
    setPhotoError(null);
    setUploading(true);
    try {
      const supabase = createClient();
      for (const [index, file] of files.entries()) {
        setUploadProgress({ current: index + 1, total: files.length });
        let resized: File;
        try {
          resized = await resizeImage(file);
        } catch {
          setPhotoError(e instanceof Error ? e.message : `「${file.name}」を処理できませんでした`);
          continue;
        }
        if (resized.size > MAX_PHOTO_BYTES) {
          setPhotoError(`「${file.name}」が大きすぎます（10MBまで）`);
          continue;
        }
        const ext = EXT[resized.type] ?? "jpg";
        const path = `${taskDate}/${taskId}/${crypto.randomUUID()}.${ext}`;
        try {
          const { error: upErr } = await supabase.storage
            .from(PHOTO_BUCKET)
            .upload(path, resized, { contentType: resized.type || "image/jpeg", upsert: false });
          if (upErr) {
            setPhotoError(`アップロードに失敗しました: ${upErr.message}`);
            continue;
          }
          const res = await attachPhotoAction({
            taskId,
            storagePath: path,
            bytes: resized.size,
          });
          if (!res.ok) {
            setPhotoError(res.error);
            continue;
          }
          const { data: signed } = await supabase.storage
            .from(PHOTO_BUCKET)
            .createSignedUrl(path, 3600);
          setPhotos((p) => [
            ...p,
            { id: res.data.id, signedUrl: signed?.signedUrl ?? null },
          ]);
        } catch {
          setPhotoError(
            e instanceof Error
              ? `アップロードに失敗しました（通信エラー）: ${e.message}`
              : "アップロードに失敗しました（通信エラー）。電波の良い場所でもう一度お試しください。",
          );
        }
      }
    } finally {
      setUploading(false);
      setUploadProgress(null);
      // router.refresh()はNext.jsのクライアントルーターが処理する前に画面上の
      // 他のプリフェッチトラフィックと競合し、失敗/成功に関わらず画面が固まる
      // 事例が確認された（MasterForm.tsxの保存時ハングと同じ原因）。
      // window.location.reload()等のフルリロードは備考・分数の未保存入力を
      // 消してしまうため使えない。写真一覧は既にsetPhotosで反映済みのため
      // このページの表示自体は正しく、呼ばない（操作履歴への反映は次回の
      // 実際のページ遷移時に最新化される）。
    }
  }

  function removePhoto(id: string) {
    setPhotoError(null);
    startTransition(async () => {
      const res = await deletePhotoAction(id, taskId);
      if (!res.ok) setPhotoError(res.error);
      else {
        // setPhotosで既にこのページの表示は反映済み（router.refresh()は上記と
        // 同じ理由で呼ばない）。
        setPhotos((p) => p.filter((x) => x.id !== id));
      }
    });
  }

  function start() {
    setError(null);
    startTransition(async () => {
      if (!(await ensureCurrentBuildBeforeAction())) return;
      setOptimisticStatus("in_progress");
      try {
        const res = await startTaskAction(taskId);
        if (!res.ok) setError(res.error);
        // router.refresh()は上記と同じ理由（プリフェッチ競合によるハング）で
        // 呼ばない。備考・分数の未保存入力を消さないためフルリロードも使わない。
        // 失敗時はuseOptimisticが次回レンダーで元のstatusへ自動的に戻る。
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  function complete() {
    setError(null);
    if (needPhoto) {
      setError("この清掃は写真が必須です。写真を追加してください。");
      return;
    }
    startTransition(async () => {
      // 旧ビルドのまま送るとエラー画面になるため送信前に確認する。
      // 切り替わっていたら最新版へ移る（下書きは復元される）。
      if (!(await ensureCurrentBuildBeforeAction())) return;
      try {
        const res = await completeTaskAction(taskId, {
          comment: comment.trim() || undefined,
          actualMinutes: minutes ? Number(minutes) : null,
        });
        if (!res.ok) {
          setError(res.error);
          // router.refresh()は上記と同じ理由（プリフェッチ競合によるハング）で
          // 呼ばない。入力したコメント・分数はstateに残るため、フルリロードで
          // 消してしまうよりこのまま保持する方が安全（競合時の最新状態は次回の
          // 実際のページ遷移で反映される）。
        } else {
          // router.push() はNext.jsのクライアントルーターが遷移を処理する前に
          // 画面上の他のプリフェッチトラフィックと競合し、画面遷移だけが止まった
          // まま戻らなくなる事例が確認された（MasterForm.tsxで実際に発生した事象と
          // 同じ原因。完了自体は成功するため気付きにくい）。クライアントルーター
          // 遷移に依存せず、ブラウザのフルナビゲーションで確実に遷移する
          // （完了処理は既に完了済みのため、再読み込みで最新データが表示される）。
          // v2: 遷移先の「今日の清掃」で成功トーストを出す（表示専用。遷移方式は変更しない）
          saveFlash({ kind: "complete", name: masterName });
          clearDraft();
          window.location.assign("/today");
        }
      } catch {
        // 保存成功後の再描画例外でも実状態へ復旧するため再読み込みする
        // （2026-12-16 本番報告。保存前失敗なら未完了表示に戻る）。
        // 古いHTMLの再利用を避けるためキャッシュ回避付きで取り直す。
        reloadWithFreshDocument();
      }
    });
  }

  if (finished) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <p className="text-sm text-muted">
          このタスクは{status === "done" ? "完了済み" : "スキップ済み"}です。
          {canOperate ? "" : " 変更は管理者に依頼してください。"}
        </p>
        {photos.length > 0 ? (
          <div>
            <p className="mb-1.5 text-sm font-bold text-muted">
              登録写真 <span className="tabular font-normal text-muted">（{photos.length}枚）</span>
            </p>
            <PhotoGrid photos={photos} />
          </div>
        ) : null}
      </div>
    );
  }

  const canAddPhoto = photoRequirement !== "none" && photos.length < MAX_PHOTOS_PER_TASK;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
      {optimisticStatus !== "in_progress" ? (
        <Button variant="secondary" onClick={start} disabled={pending} className="w-full">
          <Play className="h-4 w-4" aria-hidden />
          開始のみ記録（他スタッフに「対応中」を表示）
        </Button>
      ) : (
        <p className="rounded-lg border border-info-border bg-info-subtle px-3 py-2 text-sm font-bold text-info-fg">
          ▶ 対応中として記録済みです
        </p>
      )}

      {/* --- 写真 --- */}
      <section aria-labelledby="photo-heading" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="photo-heading" className="text-base font-bold text-foreground">
            写真
          </h2>
          {photoRequirement !== "none" ? (
            <span className="tabular text-sm font-bold text-muted">
              {photoCountLabel(photos.length, MAX_PHOTOS_PER_TASK)}
            </span>
          ) : null}
        </div>
        <PhotoRequirementBadge requirement={photoRequirement} photoCount={photos.length} />
        {photos.length > 0 || photoRequirement !== "none" ? (
          <PhotoGrid photos={photos} onRemove={canOperate ? removePhoto : undefined} disabled={pending} />
        ) : null}

        {/* アップロード状態（読み上げにも通知） */}
        <div aria-live="polite">
          {uploading ? (
            <p className="flex items-center gap-2 rounded-lg border border-info-border bg-info-subtle px-3 py-2 text-sm font-bold text-info-fg">
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
              アップロード中…
              {uploadProgress && uploadProgress.total > 1
                ? `（${uploadProgress.current} / ${uploadProgress.total}枚目）`
                : ""}
              <span className="font-normal">画面を閉じずにお待ちください</span>
            </p>
          ) : null}
        </div>
        {photoError ? (
          <Alert tone="danger" title="写真を登録できませんでした">
            {photoError}
            <span className="mt-1 block">
              {/*
               * 自動の「再試行」ボタンは設けない: 既存処理は Storage へのアップロードと
               * attachPhotoAction（DB登録）の2段階で、後段だけ失敗した場合に同じファイルを
               * 再送すると Storage に未登録の重複ファイルが残り得る。既存APIの範囲で
               * 安全な再試行を保証できないため、利用者に選び直してもらう（従来と同じ経路）。
               */}
              電波の良い場所で、もう一度「写真を撮影 / 選択」から追加してください。
            </span>
          </Alert>
        ) : null}

        {canAddPhoto ? (
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={onPickFiles}
            />
            <Button
              variant="secondary"
              size="lg"
              onClick={() => fileRef.current?.click()}
              disabled={uploading || pending}
            >
              <Camera className="h-5 w-5" aria-hidden />
              {uploading ? "アップロード中…" : "写真を撮影 / 選択"}
            </Button>
          </div>
        ) : photoRequirement !== "none" ? (
          <p className="text-sm text-muted">写真は最大 {MAX_PHOTOS_PER_TASK} 枚までです。差し替える場合は × で削除してください。</p>
        ) : null}
      </section>

      {/* --- 完了の記録 --- */}
      <section aria-labelledby="record-heading" className="space-y-3 border-t border-border pt-4">
        <h2 id="record-heading" className="text-base font-bold text-foreground">
          完了の記録
        </h2>
        <Field
          label="完了コメント（任意）"
          hint="気づいた点・補充が必要な備品・次の人への申し送りなど。清掃履歴に残り、管理者も確認できます。"
        >
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="例: 排水口のパッキンが劣化しています"
          />
        </Field>
        <Field
          label="実際にかかった時間（任意）"
          hint={
            estimatedMinutes != null
              ? `分単位の数字で入力します。目安は ${formatWorkload(estimatedMinutes)} です。`
              : "分単位の数字で入力します。"
          }
        >
          <span className="flex items-center gap-2">
            <TextInput
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="max-w-[8rem]"
              aria-label="実際にかかった時間（分）"
            />
            <span className="text-sm font-bold text-muted">分</span>
          </span>
        </Field>
        {draftAvailable ? (
          <p className="text-xs text-muted" aria-live="polite">
            {draftRestored ? "✓ 前回入力した内容を復元しました。" : ""}
            入力内容はこの端末に一時保存され、再読み込みしても消えません（完了すると消去されます）。
          </p>
        ) : null}
      </section>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {/* スマホでは画面下部（下部ナビの上）に追従させて押しやすくする。md以上は通常配置 */}
      <div className="sticky bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+0.5rem)] z-10 -mx-1 space-y-1 rounded-xl bg-surface/95 p-1 md:static md:mx-0 md:bg-transparent md:p-0">
        <Button
          size="lg"
          variant="success"
          onClick={complete}
          disabled={pending || uploading || needPhoto}
          aria-describedby={needPhoto ? "complete-disabled-reason" : undefined}
        >
          <Check className="h-5 w-5" aria-hidden />
          {pending ? "処理中…" : "完了する"}
        </Button>
        {needPhoto ? (
          <p id="complete-disabled-reason" className="text-center text-xs font-bold text-warning-fg">
            ! 写真を追加すると「完了する」が押せるようになります
          </p>
        ) : uploading ? (
          <p className="text-center text-xs font-bold text-muted">アップロードが終わると押せます</p>
        ) : null}
      </div>

      {/* --- 完了できないとき（既存機能の配置整理のみ） --- */}
      <section aria-labelledby="cannot-heading" className="space-y-2 border-t border-border pt-4">
        <h2 id="cannot-heading" className="text-sm font-bold text-muted">
          完了できないとき
        </h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant="secondary"
            onClick={() => setShowSkip((v) => !v)}
            aria-expanded={showSkip}
            className="h-auto flex-col items-start gap-0.5 text-left"
          >
            <span className="flex items-center gap-1.5">
              <CircleSlash className="h-4 w-4" aria-hidden />
              実施不可・翌日へ繰越
            </span>
            <span className="text-xs font-normal text-muted">理由を選んで記録します（繰越は選択可）</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => setShowIssue((v) => !v)}
            aria-expanded={showIssue}
            className="h-auto flex-col items-start gap-0.5 text-left"
          >
            <span className="flex items-center gap-1.5">
              <Wrench className="h-4 w-4" aria-hidden />
              設備異常を報告
            </span>
            <span className="text-xs font-normal text-muted">故障・水漏れ等を管理者へ知らせます</span>
          </Button>
        </div>
        {showSkip ? <SkipTaskForm taskId={taskId} onDone={() => setShowSkip(false)} /> : null}
        {showIssue ? (
          <ReportEquipmentIssueForm
            taskId={taskId}
            masterId={masterId}
            areaId={areaId}
            defaultTitle={masterName ? `${masterName}の設備で異常` : undefined}
            onDone={() => setShowIssue(false)}
          />
        ) : null}
      </section>
    </div>
  );
}

function PhotoGrid({
  photos,
  onRemove,
  disabled,
}: {
  photos: PhotoItem[];
  onRemove?: (id: string) => void;
  disabled?: boolean;
}) {
  if (photos.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-background px-3 py-4 text-center text-sm text-muted">
        写真はまだありません
      </p>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {photos.map((p, i) => (
        <li
          key={p.id}
          className="relative aspect-square overflow-hidden rounded-xl border border-border bg-background"
        >
          {p.signedUrl ? (
            // 拡大確認用に別タブで原寸を開く（現在の画面・入力内容はそのまま）
            <a href={p.signedUrl} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.signedUrl} alt={`清掃写真 ${i + 1}枚目`} className="h-full w-full object-cover" />
            </a>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted">
              読み込み不可
            </div>
          )}
          <span className="tabular pointer-events-none absolute bottom-1 left-1 rounded-md bg-black/65 px-1.5 text-xs font-bold text-white">
            {i + 1}
          </span>
          {onRemove ? (
            <button
              type="button"
              onClick={() => onRemove(p.id)}
              disabled={disabled}
              aria-label={`${i + 1}枚目の写真を削除`}
              className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-base font-bold text-white disabled:opacity-50"
            >
              ×
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
