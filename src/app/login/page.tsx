"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState } from "react";

export default function LoginPage() {
  const [error, setError] = useState("");

  const handleLogin = async () => {
    setError("");
    try {
      await signIn("google", { redirectTo: "/" });
    } catch {
      setError("Google sign-in could not be started. Please try again.");
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EEF4F1] px-4 py-8 text-[#142B4A]">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-xl sm:p-9">
        <Link href="/" className="text-sm font-semibold text-[#F28C28] hover:underline">
          ← Back to PrintMitra
        </Link>
        <h1 className="mt-8 text-3xl font-bold">Login to upload</h1>
        <p className="mt-3 text-sm leading-6 text-gray-500">
          Sign in with Google to upload documents and manage your print orders.
        </p>
        <button
          type="button"
          onClick={handleLogin}
          className="mt-7 w-full rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1d3d66]"
        >
          Continue with Google
        </button>
        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      </div>
    </main>
  );
}
