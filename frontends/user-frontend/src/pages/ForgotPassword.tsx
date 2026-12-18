import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/api/client";
import { Loader2, ArrowLeft, Mail, Check } from "lucide-react";
const logo="/cx/CX-app-180.png";

export default function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            await api.forgotPassword(email);
            setSuccess(true);
        } catch {
            // We usually don't want to reveal if email exists, but for UX we might show generic error

            setError("Failed to process request. Please try again.");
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
                    <h2 className="text-2xl font-bold text-foreground mb-2">Check your email</h2>
                    <p className="text-muted-foreground mb-6">
                        If an account exists for <span className="font-semibold text-foreground">{email}</span>, we've sent a reset code to your email.
                    </p>
                    <Link
                        to={`/reset-password?email=${encodeURIComponent(email)}`}
                        className="inline-block w-full py-3 rounded-xl bg-primary text-white font-semibold hover:bg-blue-700 transition-all mb-4"
                    >
                        Enter Reset Code
                    </Link>
                    <Link to="/login" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors">
                        <ArrowLeft className="w-4 h-4 mr-2" /> Back to Login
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
                    <h1 className="text-2xl font-bold text-foreground mb-2">Reset Password</h1>
                    <p className="text-muted-foreground">Enter your email to receive reset instructions</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    {error && (
                        <div className="p-3 rounded-lg bg-red-500/10 border border-red-200 text-loss text-sm text-center">
                            {error}
                        </div>
                    )}

                    <div>
                        <label htmlFor="email-address" className="block text-sm font-medium text-foreground mb-1.5">Email Address</label>
                        <div className="relative">
                            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                            <input id="email-address" autoComplete="email"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full pl-12 pr-4 py-3 rounded-xl border border-border bg-secondary focus:bg-card focus:border-border focus:ring-2 focus:ring-[#1E1B4B]/20 outline-none transition-all"
                                placeholder="Enter your email"
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-3.5 rounded-xl bg-primary text-white font-semibold hover:bg-blue-700 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                    >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Send Reset Link"}
                    </button>
                </form>

                <div className="text-center mt-8">
                    <Link to="/login" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors">
                        <ArrowLeft className="w-4 h-4 mr-2" /> Back to Login
                    </Link>
                </div>
            </div>
        </div>
    );
}
