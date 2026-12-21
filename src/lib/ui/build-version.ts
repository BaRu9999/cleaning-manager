/**
 * デプロイによるビルド切り替えの検知（表示・復旧専用、業務処理には関与しない）。
 *
 * デプロイ前に開いていたタブは旧ビルドのJSを保持したままになる。
 * その状態で完了操作（Server Action）を行うと、応答の再描画ペイロードが
 * 新ビルドのチャンクを要求して読み込めず、エラー画面になることがある
 * （2026-12-21 本番報告: デプロイ直後の初回完了でのみエラー画面になり、
 * 再読み込み後は出ない）。操作前にビルドの切り替えを検知して
 * 最新HTMLへ誘導することで、この初回エラーを予防する。
 */

export type BuildCheckTrigger = "mount" | "interval" | "visible" | "restore";

export type BuildUpdateAction = "none" | "banner" | "reload";

/**
 * タブを開いた時点のビルドID（initialId）と現在のサーバーのビルドID
 * （currentId）を比べ、更新時の振る舞いを決める。
 *
 * - 同じ／どちらか不明なら何もしない。
 * - タブが隠れている間や BFCache 復帰時に切り替わっていた場合は、
 *   操作を始める前なので自動で最新HTMLへ切り替える（reload）。
 * - 表示中に切り替わった場合は、入力中の内容を消さないよう
 *   バナーで再読み込みを案内するだけにする（banner）。
 */
export function decideBuildUpdateAction(
  initialId: string | null,
  currentId: string | null,
  trigger: BuildCheckTrigger,
): BuildUpdateAction {
  if (!initialId || !currentId || initialId === currentId) return "none";
  if (trigger === "visible" || trigger === "restore") return "reload";
  return "banner";
}
