import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { api } from "@/api/client";
import { Loader2, ArrowLeft, Lock, KeyRound, Check, Eye, EyeOff } from "lucide-react";
const logo="/cx/CX-app-180.png";

export default function ResetPassword() {
    const location = useLocation();
    const navigate = useNavigate();

    const [email, setEmail] = useState((location.state as {email?:string}|null)?.email || "");
    const [code, setCode] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Password validation
    const passwordRequirements = [
        { label: "At least 8 characters", test: (p: string) => p.length >= 8 },
        { label: "Contains uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
        { label: "Contains lowercase letter", test: (p: string) => /[a-z]/.test(p) },
        { label: "Contains a number", test: (p: string) => /\d/.test(p) },
    ];

    const allRequirementsMet = passwordRequirements.every(req => req.test(newPassword));
    const passwordsMatch = newPassword === confirmPassword && confirmPassword.length > 0;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!allRequirementsMet) {
            setError("Password does not meet requirements");
            return;
        }

        if (!passwordsMatch) {
            setError("Passwords do not match");
            return;
        }

        setLoading(true);
        setError(null);

        try {
            await api.resetPassword(email, code, newPassword);
            setSuccess(true);
            // Redirect to login after 3 seconds
            setTimeout(() => navigate("/login"), 3000);
        } catch (err) {

            setError((err instanceof Error && err.message) || "Failed to reset password. Please check your code and try again.");
        } finally {
            setLoading(false);
        }
    };

    if (success) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-secondary p-4">
                <div className="max-w-md w-full bg-card rounded-2xl shadow-sm border border-border p-8 text-center">
                    <div className="w-16 h-16 bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
                        <Check className="w-8 h-8 text-gain" />
                    </div>
                    <h2 className="text-2xl font-bold text-foreground mb-2">Password Reset!</h2>
                    <p className="text-muted-foreground mb-8">
                        Your password has been successfully reset. Redirecting to login...
                    </p>
                    <Link to="/login" className="inline-flex items-center text-foreground font-semibold hover:underline">
                        <ArrowLeft className="w-4 h-4 mr-2" /> Go to Login
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-card p-4">
            <div className="w-full max-w-md">
                {/* Logo */}
                <div className="flex justify-center mb-8">
                    <img src={logo} alt="CF TradeX" className="h-12 w-12" />
                </div>

                <div className="text-center mb-8">
                    <h1 className="text-2xl font-bold text-foreground mb-2">Set New Password</h1>
                    <p className="text-muted-foreground">Enter the code from your email and your new password</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    {error && (
                        <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-200 text-loss text-sm text-center">
                            {error}
                        </div>
                    )}

                    {/* Email (pre-filled if passed via URL) */}
                    <div>
                        <label htmlFor="email-address" className="block text-sm font-medium text-foreground mb-1.5">Email Address</label>
                        <input id="email-address" autoComplete="email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full px-4 py-3 rounded-xl border border-border bg-secondary focus:bg-card focus:border-border focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all"
                            placeholder="Enter your email"
                        />
                    </div>

                    {/* Reset Code */}
                    <div>
                        <label htmlFor="reset-code" className="block text-sm font-medium text-foreground mb-1.5">Reset Code</label>
                        <div className="relative">
                            <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                            <input id="reset-code" autoComplete="one-time-code"
                                type="text"
                                required
                                value={code}
                                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                className="w-full pl-12 pr-4 py-3 rounded-xl border border-border bg-secondary focus:bg-card focus:border-border focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all text-center text-lg tracking-widest font-mono"
                                placeholder="000000"
                                maxLength={6}
                            />
                        </div>
                    </div>

                    {/* New Password */}
                    <div>
                        <label htmlFor="new-password" className="block text-sm font-medium text-foreground mb-1.5">New Password</label>
                        <div className="relative">
                            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                            <input id="new-password" autoComplete="new-password"
                                type={showPassword ? "text" : "password"}
                                required
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="w-full pl-12 pr-12 py-3 rounded-xl border border-border bg-secondary focus:bg-card focus:border-border focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all"
                                placeholder="Create a new password"
                            />
                            <button
                                type="button"
                                aria-label={showPassword?"Hide password":"Show password"} onClick={() => setShowPassword(!showPassword)}
                                className="absolute grid place-items-center w-10 h-10 right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
                            >
                                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>

                        {/* Password requirements */}
                        {newPassword && (
                            <div className="mt-2 space-y-1">
                                {passwordRequirements.map((req, idx) => (
                                    <div key={idx} className={`flex items-center text-xs ${req.test(newPassword) ? 'text-gain' : 'text-muted-foreground'}`}>
                                        <Check className={`w-3 h-3 mr-1.5 ${req.test(newPassword) ? 'opacity-100' : 'opacity-40'}`} />
                                        {req.label}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Confirm Password */}
                    <div>
                        <label htmlFor="confirm-password" className="block text-sm font-medium text-foreground mb-1.5">Confirm Password</label>
                        <div className="relative">
                            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                            <input id="confirm-password" autoComplete="new-password"
                                type={showConfirmPassword ? "text" : "password"}
                                required
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                className={`w-full pl-12 pr-12 py-3 rounded-xl border bg-secondary focus:bg-card focus:ring-2 outline-none transition-all ${confirmPassword && !passwordsMatch
                                    ? 'border-red-300 focus:border-red-400 focus:ring-red-200'
                                    : confirmPassword && passwordsMatch
                                        ? 'border-green-300 focus:border-green-400 focus:ring-green-200'
                                        : 'border-border focus:border-border focus:ring-[#1E1B4B]/20'
                                    }`}
                                placeholder="Confirm your password"
                            />
                            <button
                                type="button"
                                aria-label={showConfirmPassword?"Hide confirmation":"Show confirmation"} onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                className="absolute grid place-items-center w-10 h-10 right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
                            >
                                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>
                        {confirmPassword && !passwordsMatch && (
                            <p className="mt-1 text-xs text-loss">Passwords do not match</p>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={loading || !allRequirementsMet || !passwordsMatch || !code}
                        className="w-full py-3.5 rounded-xl bg-primary text-white font-semibold hover:bg-blue-700 flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Reset Password"}
                    </button>
                </form>

                <div className="text-center mt-8">
                    <Link to="/forgot-password" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors">
                        <ArrowLeft className="w-4 h-4 mr-2" /> Request new code
                    </Link>
                </div>
            </div>
        </div>
    );
}
