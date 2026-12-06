import { FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username, password);
      const redirectTo = (location.state as { from?: string })?.from || "/";
      navigate(redirectTo, { replace: true });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || "Username atau password salah");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0b0e13] text-white lg:grid lg:grid-cols-2">
      <section
        aria-label="LiveView CCTV"
        className="flex flex-col justify-between gap-12 border-b border-gray-800 bg-[#11161d] px-6 py-8 sm:px-12 lg:min-h-screen lg:border-b-0 lg:border-r lg:px-16 lg:py-12 xl:px-24"
      >
        <div className="flex items-center gap-3 text-lg font-semibold tracking-tight">
          <svg aria-hidden="true" className="h-7 w-7 text-blue-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="6" width="12" height="12" rx="3" />
            <path d="m15 10 6-3v10l-6-3" />
          </svg>
          LiveView <span className="font-normal text-gray-400">CCTV</span>
        </div>

        <div className="max-w-lg lg:py-16">
          <svg aria-hidden="true" className="mb-10 hidden h-28 w-28 text-gray-600 lg:block" viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 30V10h20M66 10h20v20M86 66v20H66M30 86H10V66" />
            <rect x="25" y="32" width="32" height="32" rx="6" />
            <path d="m57 42 16-8v28l-16-8" />
          </svg>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            LiveView CCTV<br />Dashboard
          </h1>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-gray-400">
            Masuk untuk memantau kamera.
          </p>
        </div>

        <p className="hidden text-sm text-gray-400 lg:block">LiveView CCTV · Pemantauan kamera</p>
      </section>

      <section aria-labelledby="login-heading" className="flex items-center justify-center px-6 py-12 sm:px-12 lg:min-h-screen lg:py-16">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h2 id="login-heading" className="text-2xl font-semibold tracking-tight">Masuk</h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-400">Gunakan NIP atau username dan password Anda.</p>
          </div>

          <form onSubmit={handleSubmit} aria-busy={submitting}>
            {error && (
              <div id="login-error" role="alert" className="mb-6 rounded-md border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <div className="mb-5">
              <label htmlFor="username" className="mb-2 block text-sm font-medium text-gray-300">NIP / Username</label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="min-h-12 w-full rounded-md border border-gray-700 bg-[#11161d] px-4 py-3 text-white caret-blue-400 outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
                autoFocus
                required
              />
            </div>

            <div className="mb-8">
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-gray-300">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-12 w-full rounded-md border border-gray-700 bg-[#11161d] px-4 py-3 text-white caret-blue-400 outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-12 w-full rounded-md bg-blue-600 px-4 py-3 font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 disabled:cursor-wait disabled:opacity-60"
            >
              {submitting ? "Memproses..." : "Masuk"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
