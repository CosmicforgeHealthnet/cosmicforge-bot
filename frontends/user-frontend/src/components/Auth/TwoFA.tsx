import { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api, TwoFASetupResponse } from "@/api/client";
import { Loader2, Copy, Check, Shield } from "lucide-react";

export function TwoFASetup({ onComplete }: { onComplete: () => void }) {
    const [setupData, setSetupData] = useState<TwoFASetupResponse | null>(null);
    const [verifyCode, setVerifyCode] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        let active = true;
        const timer=window.setTimeout(async()=>{
            setLoading(true);
            try {
                const data = await api.setup2FA();
                if(active)setSetupData(data);
            } catch {
                if(active)setError("Setup unavailable. Cancel and restart setup to try again.");
            } finally {
                if(active)setLoading(false);
            }
        },0);
        return ()=>{active=false;window.clearTimeout(timer)};
    }, []);

    useEffect(()=>{
        if(!copied)return;
        const timer=window.setTimeout(()=>setCopied(false),2000);
        return ()=>window.clearTimeout(timer);
    },[copied]);

    const handleCopy = async () => {
        if (!setupData) return;
        try {
            await navigator.clipboard.writeText(setupData.items);
            setCopied(true);
            setError(null);
        } catch {
            setError("Clipboard unavailable. Enter the key manually in your authenticator.");
        }
    };

    const handleVerify = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            await api.verify2FA(verifyCode);
            onComplete();
        } catch (err) {
            // api.verify2FA distinguishes a wrong code, a rate limit (429), an
            // expired session and a network failure; show what it reports.
            if (err instanceof TypeError) {
                // fetch rejects with a TypeError when the server cannot be reached.
                setError("Could not reach the server. Check your connection and try again.");
            } else {
                setError(err instanceof Error && err.message
                    ? err.message
                    : "Could not verify the code. Please try again.");
            }
            setVerifyCode("");
        } finally {
            setLoading(false);
        }
    };

    if (loading && !setupData) {
        return <div className="p-8 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-foreground" /></div>;
    }

    return (
        <div className="bg-card p-6 rounded-2xl border border-border shadow-sm max-w-sm mx-auto">
            <div className="text-center mb-6">
                <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-3">
                    <Shield className="w-6 h-6 text-foreground" />
                </div>
                <h3 className="text-xl font-bold text-foreground">Secure Your Account</h3>
                <p className="text-sm text-muted-foreground mt-1">Scan the QR code with your authenticator app</p>
            </div>

            {!setupData && error && <p className="text-loss text-sm text-center">{error}</p>}

            {setupData && (
                <div className="space-y-6">
                    <div className="flex justify-center p-4 bg-[white] border-2 border-dashed border-border rounded-xl">
                        <QRCodeSVG value={setupData.uri} size={180} />
                    </div>

                    <div>
                        <details className="min-w-0 break-all"><summary>Reveal manual setup key</summary>
                        <button type="button" aria-label="Copy setup key"
                            onClick={handleCopy}
                            className="max-w-full bg-secondary p-3 rounded-lg flex items-center justify-between cursor-pointer hover:bg-secondary transition-colors group"
                        >
                            <code className="min-w-0 break-all text-foreground font-mono text-sm">{setupData.items}</code>
                            {copied ? <Check className="w-4 h-4 text-gain" /> : <Copy className="w-4 h-4 text-muted-foreground group-hover:text-muted-foreground" />}
                        </button></details>
                    </div>

                    <form onSubmit={handleVerify}>
                        <label className="block text-sm font-medium text-foreground mb-1.5">Enter 6-digit code</label>
                        <input
                            type="text"
                            aria-label="Authenticator code" autoComplete="one-time-code" inputMode="numeric" value={verifyCode}
                            onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            className="w-full text-center text-2xl tracking-widest px-4 py-3 rounded-xl border border-border focus:border-border focus:ring-1 focus:ring-[#1E1B4B] outline-none mb-4 font-mono"
                            placeholder="000 000"
                        />

                        {error && <p className="text-loss text-sm text-center mb-4">{error}</p>}

                        <button
                            type="submit"
                            disabled={verifyCode.length !== 6 || loading}
                            className="w-full py-3 bg-primary text-white font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                        >
                            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                            Enable 2FA
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}

// Minimal placeholder for 2FA Verify Screen (Login flow)
export function TwoFAVerify({ onVerify }: { onVerify: (code: string) => Promise<void> }) {
    const [code, setCode] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            await onVerify(code);
        } catch {
            setError("Invalid code");
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Enter Authenticator Code</label>
                <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full text-center text-2xl tracking-widest px-4 py-3 rounded-xl border border-border focus:border-border focus:ring-1 focus:ring-[#1E1B4B] outline-none font-mono"
                    placeholder="000 000"
                    autoFocus
                />
            </div>
            {error && <p className="text-loss text-sm text-center">{error}</p>}
            <button
                type="submit"
                disabled={code.length !== 6 || loading}
                className="w-full py-3 bg-primary text-white font-semibold rounded-xl hover:bg-blue-700 transition-colors"
            >
                {loading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : "Verify"}
            </button>
        </form>
    );
}
