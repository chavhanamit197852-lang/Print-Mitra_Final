"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, Mail, ShieldCheck } from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Login failed.");
      router.replace("/admin/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-5 py-10">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl sm:p-10">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#f28c28]">
          <ShieldCheck size={28} />
        </div>
        <p className="mt-7 text-sm font-semibold uppercase tracking-wider text-[#f28c28]">PrintMitra Admin</p>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">Secure sign in</h1>
        <div className="mt-7 space-y-4">
          <label className="block text-sm font-semibold text-gray-700">
            Email
            <span className="mt-2 flex items-center gap-3 rounded-xl border border-gray-200 px-4">
              <Mail size={18} className="text-gray-400" />
              <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 w-full outline-none" />
            </span>
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            Password
            <span className="mt-2 flex items-center gap-3 rounded-xl border border-gray-200 px-4">
              <LockKeyhole size={18} className="text-gray-400" />
              <input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 w-full outline-none" />
            </span>
          </label>
          {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={loading} className="h-12 w-full rounded-xl bg-[#f28c28] font-semibold text-white disabled:opacity-50">
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </div>
      </form>
    </main>
  );
}
