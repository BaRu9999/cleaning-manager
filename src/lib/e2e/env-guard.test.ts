/**
 * env-guard.ts の拒否ロジックの回帰テスト。
 * 実際のネットワークアクセス（本番Supabaseへの接続等）は一切行わない
 * （純関数のみを検証する。本番環境への誤接続防止策自体の安全な検証方法）。
 */
import { describe, expect, it } from "vitest";
import { isLocalSupabaseUrl, validateE2eEnv } from "./env-guard";

const validEnv = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "dummy-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "dummy-service-role-key",
};

describe("isLocalSupabaseUrl", () => {
  it("127.0.0.1 を許可する", () => {
    expect(isLocalSupabaseUrl("http://127.0.0.1:54321")).toBe(true);
  });
  it("localhost を許可する", () => {
    expect(isLocalSupabaseUrl("http://localhost:54321")).toBe(true);
  });
  it("本番と推定されるSupabaseプロジェクトを拒否する", () => {
    expect(isLocalSupabaseUrl("https://awprxckkhodatlelqglj.supabase.co")).toBe(false);
  });
  it("Preview用Supabaseプロジェクトも拒否する（E2Eはローカル専用のため）", () => {
    expect(isLocalSupabaseUrl("https://eibbxzdlawbzpnfhqvhg.supabase.co")).toBe(false);
  });
  it("無関係な外部ホストを拒否する", () => {
    expect(isLocalSupabaseUrl("https://example.com")).toBe(false);
  });
});

describe("validateE2eEnv", () => {
  it("ローカルSupabase向けの正しい設定を許可する", () => {
    expect(validateE2eEnv(validEnv)).toEqual({ ok: true });
  });

  it("NEXT_PUBLIC_SUPABASE_URL未設定を拒否する", () => {
    const result = validateE2eEnv({ ...validEnv, NEXT_PUBLIC_SUPABASE_URL: undefined });
    expect(result.ok).toBe(false);
  });

  it("本番Supabase URLを参照している場合は明示的な理由付きで拒否する", () => {
    const result = validateE2eEnv({
      ...validEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://awprxckkhodatlelqglj.supabase.co",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("本番またはPreview");
    }
  });

  it("Preview Supabase URLも拒否する", () => {
    const result = validateE2eEnv({
      ...validEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://eibbxzdlawbzpnfhqvhg.supabase.co",
    });
    expect(result.ok).toBe(false);
  });

  it("ローカルだがSupabaseと無関係な外部URLも拒否する", () => {
    const result = validateE2eEnv({ ...validEnv, NEXT_PUBLIC_SUPABASE_URL: "https://example.com" });
    expect(result.ok).toBe(false);
  });

  it("ANON_KEY未設定を拒否する", () => {
    const result = validateE2eEnv({ ...validEnv, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined });
    expect(result.ok).toBe(false);
  });

  it("SERVICE_ROLE_KEY未設定を拒否する", () => {
    const result = validateE2eEnv({ ...validEnv, SUPABASE_SERVICE_ROLE_KEY: undefined });
    expect(result.ok).toBe(false);
  });
});
