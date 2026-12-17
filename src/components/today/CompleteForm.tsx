"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { Camera, Check, CircleSlash, Play, Wrench } from "lucide-react";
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
  attachPhotoAction,
  completeTaskAction,
  deletePhotoAction,
  startTaskAction,
} from "@/lib/data/task-actions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, Textarea, TextInput } from "@/components/ui/Field";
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
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>(initialPhotos);
  const [comment, setComment] = useState("");
  const [minutes, setMinutes] = useState("");
  const [showSkip, setShowSkip] = useState(false);
  const [showIssue, setShowIssue] = useState(false);
  // 「清掃開始」クリック直後に完了ボタン側へ即切替（失敗時は自動でstatusへ戻る＝ロールバック）。
  // ヘッダーの状態バッジ・操作履歴はrefresh後の実データを待つ（このフォームの表示のみ即時反映）。
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(status);

  const needPhoto = photoRequirement === "required" && photos.length === 0;

  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    if (photos.length + files.length > MAX_PHOTOS_PER_TASK) {
      setError(`写真は最大 ${MAX_PHOTOS_PER_TASK} 枚までです`);
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const supabase = createClient();
      for (const file of files) {
        let resized: File;
        try {
          resized = await resizeImage(file);
        } catch {
          setError(e instanceof Error ? e.message : `「${file.name}」を処理できませんでした`);
          continue;
        }
        if (resized.size > MAX_PHOTO_BYTES) {
          setError(`「${file.name}」が大きすぎます（10MBまで）`);
          continue;
        }
        const ext = EXT[resized.type] ?? "jpg";
        const path = `${taskDate}/${taskId}/${crypto.randomUUID()}.${ext}`;
        try {
          const { error: upErr } = await supabase.storage
            .from(PHOTO_BUCKET)
            .upload(path, resized, { contentType: resized.type || "image/jpeg", upsert: false });
          if (upErr) {
            setError(`アップロードに失敗しました: ${upErr.message}`);
            continue;
          }
          const res = await attachPhotoAction({
            taskId,
            storagePath: path,
            bytes: resized.size,
          });
          if (!res.ok) {
            setError(res.error);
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
          setError(
            e instanceof Error
              ? `アップロードに失敗しました（通信エラー）: ${e.message}`
              : "アップロードに失敗しました（通信エラー）。電波の良い場所でもう一度お試しください。",
          );
        }
      }
    } finally {
      setUploading(false);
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
    startTransition(async () => {
      const res = await deletePhotoAction(id, taskId);
      if (!res.ok) setError(res.error);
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
          window.location.assign("/today");
        }
      } catch {
        // 保存成功後の再描画例外でも実状態へ復旧するため再読み込みする
        // （2026-12-16 本番報告。保存前失敗なら未完了表示に戻る）。
        window.location.reload();
      }
    });
  }

  if (status === "done" || status === "skipped") {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-500">
          このタスクは{status === "done" ? "完了済み" : "スキップ済み"}です。
          {canOperate ? "" : " 変更は管理者に依頼してください。"}
        </p>
        {photos.length > 0 ? <PhotoGrid photos={photos} /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div
        className={`rounded-lg border p-3 text-sm font-bold ${
          needPhoto
            ? "border-amber-300 bg-amber-50 text-amber-900"
            : "border-slate-200 bg-slate-50 text-slate-700"
        }`}
      >
        {photoRequirement === "required"
          ? needPhoto
            ? "完了条件: 写真を1枚以上追加してください（写真必須）"
            : `完了条件: 写真${photos.length}枚を登録済みです。完了できます`
          : photoRequirement === "optional"
            ? "完了条件: 写真は任意です。そのまま完了できます"
            : "完了条件: 写真は不要です。そのまま完了できます"}
      </div>
      {optimisticStatus !== "in_progress" ? (
        <Button variant="secondary" size="sm" onClick={start} disabled={pending}>
          <Play className="h-3.5 w-3.5" aria-hidden />
          開始のみ記録（他スタッフに「対応中」を表示）
        </Button>
      ) : null}

      <div>
        <span className="mb-1 block text-sm font-bold text-slate-700">
          写真
          {photoRequirement === "required" ? (
            <span className="text-red-700">（必須）</span>
          ) : photoRequirement === "none" ? (
            <span className="text-slate-500">（不要）</span>
          ) : (
            <span className="text-slate-500">（任意）</span>
          )}
        </span>
        <PhotoGrid photos={photos} onRemove={canOperate ? removePhoto : undefined} />
        {photoRequirement !== "none" && photos.length < MAX_PHOTOS_PER_TASK ? (
          <div className="mt-2">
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
              onClick={() => fileRef.current?.click()}
              disabled={uploading || pending}
            >
              <Camera className="h-4 w-4" aria-hidden />
              {uploading ? "アップロード中…" : "写真を撮影 / 選択"}
            </Button>
          </div>
        ) : null}
      </div>

      <Field label="完了コメント（任意）">
        <Textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="気づいた点・申し送りなど"
        />
      </Field>
      <Field label="実際にかかった時間（分・任意）">
        <TextInput
          inputMode="numeric"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="max-w-[8rem]"
        />
      </Field>

      {error ? <Alert tone="danger">{error}</Alert> : null}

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
        <p id="complete-disabled-reason" className="text-center text-xs font-bold text-amber-800">
          写真を追加すると「完了する」が押せるようになります
        </p>
      ) : null}
      <div className="flex gap-2 border-t border-slate-100 pt-3">
        <Button
          variant="secondary"
          size="sm"
          className="flex-1"
          onClick={() => setShowSkip((v) => !v)}
        >
          <CircleSlash className="h-3.5 w-3.5" aria-hidden />
          実施不可
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="flex-1"
          onClick={() => setShowIssue((v) => !v)}
        >
          <Wrench className="h-3.5 w-3.5" aria-hidden />
          設備異常を報告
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
    </div>
  );
}

function PhotoGrid({
  photos,
  onRemove,
}: {
  photos: PhotoItem[];
  onRemove?: (id: string) => void;
}) {
  if (photos.length === 0) {
    return <p className="text-xs text-slate-500">写真はまだありません</p>;
  }
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {photos.map((p) => (
        <div key={p.id} className="relative aspect-square overflow-hidden rounded-lg bg-slate-100">
          {p.signedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.signedUrl} alt="清掃写真" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              読み込み不可
            </div>
          )}
          {onRemove ? (
            <button
              type="button"
              onClick={() => onRemove(p.id)}
              className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-xs font-bold text-white"
            >
              ×
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
