"use client";

import type { ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";

const VARIANTS: Record<Variant, string> = {
  // primary = 操作専用色（#0F766E）。状態表示には使わない。
  primary:
    "bg-primary-solid text-white hover:bg-primary-solid-hover disabled:bg-slate-300 disabled:text-slate-600",
  secondary:
    "border border-slate-300 bg-surface text-foreground hover:bg-background disabled:opacity-50",
  ghost: "text-slate-700 hover:bg-slate-100 disabled:opacity-50",
  danger:
    "bg-danger-solid text-white hover:bg-danger-fg disabled:bg-slate-300 disabled:text-slate-600",
  // 後方互換の別名: 既存の呼び出し（完了ボタン等）は「操作」なので primary と同じ見た目。
  // 完了「状態」は Badge(done) の ✓ + テキスト + success 色で示し、primary と混同させない。
  success:
    "bg-primary-solid text-white hover:bg-primary-solid-hover disabled:bg-slate-300 disabled:text-slate-600",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
}

/** 業務中に押しやすいよう既定サイズは大きめ。lg は「開始 / 完了」の主要操作用。 */
export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: Props) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-bold transition-colors disabled:cursor-not-allowed",
        size === "sm" && "min-h-9 px-3 py-1.5 text-sm",
        size === "md" && "px-4 py-2.5 text-sm tap",
        size === "lg" && "w-full px-5 py-3.5 text-base tap-lg",
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Server Action フォーム用の送信ボタン（pending 表示付き） */
export function SubmitButton({
  children,
  pendingText = "保存中…",
  variant = "primary",
  size = "md",
  className,
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      disabled={pending}
      className={className}
      aria-busy={pending}
    >
      {pending ? pendingText : children}
    </Button>
  );
}
