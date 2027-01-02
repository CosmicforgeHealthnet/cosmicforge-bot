import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { LoginError } from "@/api/client";
import { Loader2, Eye, EyeOff } from "lucide-react";
const logo="/cx/CX-app-180.png";

export default function Login() {
    const { login } = useAuth();
    const returnPath = useLocation().state?.returnPath;
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    // Shown once the backend answers TOTP_REQUIRED (account has 2FA enabled).
    const [totpRequired, setTotpRequired] = useState(false);
    const [totpCode, setTotpCode] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            // Admins sign in on the separate admin portal; this app has no /admin route.
            await login({
                username: email,
                password,
                ...(totpRequired && totpCode ? { totp_code: totpCode } : {}),
            });
            navigate(typeof returnPath === "string" && /^\/dashboard(?:\/[a-zA-Z0-9_-]+)*$/.test(returnPath)
                ? returnPath : "/dashboard", { replace: true });
        } catch (err) {
            const code = err instanceof LoginError ? err.code : null;
            if (code === "TOTP_REQUIRED") {
                // Password accepted; ask for the authenticator code and resubmit.
                setTotpRequired(true);
                setTotpCode("");
                return;
            }
            if (code === "TOTP_INVALID") {
                setTotpRequired(true);
                setTotpCode("");
                setError("That code is not valid. Enter the current 6-digit code from your authenticator app.");
                return;
            }

            if (err instanceof Error && err.message === "User not verified") {
                navigate("/verify-email");
                return;
            }
            // Use the actual error message if available (e.g. from our debug work) or fallback
            setError((err instanceof Error && err.message) || "Invalid credentials. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-white">
            <div className="w-full max-w-md px-8 py-12">
                {/* Logo */}
                <div className="flex justify-center mb-8">
                    <img src={logo} alt="CF TradeX" className="h-16 w-16" />
                </div>

                {/* Title */}
                <h1 className="text-2xl font-bold text-center text-[#1E1B4B] mb-2">Welcome back</h1>
                <p className="text-center text-gray-500 text-sm mb-8">Sign in to continue trading</p>

                <form onSubmit={handleSubmit} className="space-y-5">
                    {error && (
                        <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-200 text-red-600 text-sm text-center">
                            {error}
                        </div>
                    )}

                    {/* Email */}
                    <div>
                        <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
                        <input id="email" autoComplete="email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => { setEmail(e.target.value); setTotpRequired(false); setTotpCode(""); }}
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-[#1E1B4B] focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all text-gray-900 placeholder:text-gray-400"
                            placeholder="Enter your email"
                        />
                    </div>

                    {/* Password */}
                    <div>
                        <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                        <div className="relative">
                            <input id="password" autoComplete="current-password"
                                type={showPassword ? "text" : "password"}
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="w-full px-4 py-3 pr-12 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-[#1E1B4B] focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all text-gray-900 placeholder:text-gray-400"
                                placeholder="Enter your password"
                            />
                            <button
                                type="button"
                                aria-label={showPassword?"Hide password":"Show password"} onClick={() => setShowPassword(!showPassword)}
                                className="absolute grid place-items-center w-10 h-10 right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                            >
                                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>
                    </div>

                    {/* Authenticator code (accounts with 2FA) */}
                    {totpRequired && (
                        <div>
                            <label htmlFor="totp-code" className="block text-sm font-medium text-gray-700 mb-1.5">Authenticator code</label>
                            <input
                                id="totp-code"
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                pattern="[0-9]{6}"
                                maxLength={6}
                                required
                                autoFocus
                                value={totpCode}
                                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-[#1E1B4B] focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all text-gray-900 placeholder:text-gray-400 text-center font-mono text-xl tracking-widest"
                                placeholder="000000"
                            />
                            <p className="mt-1.5 text-xs text-gray-500">Enter the 6-digit code from your authenticator app.</p>
                        </div>
                    )}

                    {/* Forgot Password */}
                    <div className="text-right">
                        <Link to="/forgot-password" className="text-sm text-[#1E1B4B] hover:underline">Forgot Password?</Link>
                    </div>

                    {/* Submit Button */}
                    <button
                        type="submit"
                        disabled={loading || (totpRequired && totpCode.length !== 6)}
                        className="w-full py-3.5 rounded-xl bg-[#1E1B4B] text-white font-semibold hover:bg-[#2D2A5B] flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-[#1E1B4B]/30"
                    >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : totpRequired ? "Verify & Sign In" : "Sign In"}
                    </button>
                </form>

                {/* Sign Up Link */}
                <p className="mt-8 text-center text-gray-500 text-sm">
                    Don't have an account?{" "}
                    <Link to="/register" className="text-[#1E1B4B] font-semibold hover:underline">Sign Up</Link>
                </p>
            </div>
        </div>
    );
}
