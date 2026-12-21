
"use client";

import { useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/firebase";

export default function ChangePasswordPage() {
  const router = useRouter();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");

    const user = auth.currentUser;

    if (!user || !user.email) {
      router.replace("/login");
      return;
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Please complete all fields.");
      return;
    }

    if (newPassword.length < 8) {
      setError("Your new password must contain at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    if (currentPassword === newPassword) {
      setError("Your new password must be different.");
      return;
    }

    try {
      setLoading(true);

      const credential = EmailAuthProvider.credential(
        user.email,
        currentPassword
      );

      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);

      setMessage("Password changed successfully.");

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      console.error("PASSWORD CHANGE ERROR:", err);

      const code = (err as { code?: string }).code;

      if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
        setError("Your current password is incorrect.");
      } else if (code === "auth/weak-password") {
        setError("Please choose a stronger password.");
      } else if (code === "auth/requires-recent-login") {
        setError("Please log out and sign in again before changing your password.");
      } else {
        setError("Unable to change password. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#06152B] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-2xl">

        <p className="text-xs font-bold tracking-widest text-[#1976D2]">
          GODSPEED MOBILITY ADMIN
        </p>

        <h1 className="text-2xl font-black text-[#06152B] mt-3">
          Change Password
        </h1>

        <p className="text-sm text-slate-500 mt-2 mb-7">
          Confirm your current password before setting a new one.
        </p>

        <form onSubmit={handleChangePassword} className="space-y-4">

          {[
            { label: "Current Password", value: currentPassword, setter: setCurrentPassword },
            { label: "New Password", value: newPassword, setter: setNewPassword },
            { label: "Confirm New Password", value: confirmPassword, setter: setConfirmPassword },
          ].map((field) => (
            <div key={field.label}>
              <label className="block text-sm font-semibold text-[#06152B] mb-2">
                {field.label}
              </label>

              <input
                type={showPasswords ? "text" : "password"}
                value={field.value}
                onChange={(e) => field.setter(e.target.value)}
                autoComplete="new-password"
                className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50 text-[#06152B] outline-none focus:border-[#1976D2]"
              />
            </div>
          ))}

          <button
            type="button"
            onClick={() => setShowPasswords(!showPasswords)}
            className="text-sm font-semibold text-[#1976D2]"
          >
            {showPasswords ? "Hide passwords" : "Show passwords"}
          </button>

          {error && (
            <p className="p-3 rounded-xl bg-red-50 text-red-600 text-sm">
              {error}
            </p>
          )}

          {message && (
            <p className="p-3 rounded-xl bg-blue-50 text-blue-700 text-sm">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-[#1976D2] text-white font-bold hover:bg-[#1565C0] disabled:opacity-60"
          >
            {loading ? "Updating..." : "Update Password"}
          </button>

        </form>

        <button
          onClick={() => router.push("/")}
          className="w-full mt-4 text-sm font-semibold text-slate-500"
        >
          ← Back to Dashboard
        </button>

      </div>
    </main>
  );
}
