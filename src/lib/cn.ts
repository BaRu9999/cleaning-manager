import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** クラス名の合成（条件付き結合）＋ Tailwind の競合クラスを自動解決 */
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(...classes));
}
