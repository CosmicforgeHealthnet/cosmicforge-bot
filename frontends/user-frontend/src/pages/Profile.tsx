import {ConsentSettings} from "@/components/Legal/ConsentSettings";
import { useState, useEffect } from "react";
import {Appearance} from "@/site/Theme";
import { useAuth } from "@/auth/AuthContext";
import { api } from "@/api/client";
import { User as UserIcon, Mail, Loader2 } from "lucide-react";

export default function Profile() {
    const { userEmail, userName, refreshUser } = useAuth();
    const [name, setName] = useState(userName || "");
    const [isEditing, setIsEditing] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    // Update local state when context updates (e.g. on initial load)
    useEffect(() => {
        if (userName) setName(userName);
    }, [userName]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError(null);
        setSuccess(null);

        try {
            await api.updateProfile({ name });
            await refreshUser(); // Update context
            setSuccess("Profile updated successfully");
            setIsEditing(false);
        } catch (err) {
            setError((err instanceof Error && err.message) || "Failed to update profile");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <h1 className="text-3xl font-bold text-foreground">My Profile</h1><section className="cx-box"><div className="flex items-center justify-between"><h2>Appearance</h2><Appearance/></div><p>Choose light, dark or your system setting for this browser.</p></section>

            <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
                <div className="h-32 bg-gradient-to-r from-[#2D3A8C] to-[#4752B3]" />
                <div className="px-8 pb-8">
                    <div className="relative -mt-16 mb-6">
                        <div className="w-32 h-32 rounded-2xl bg-card p-2 shadow-lg inline-block">
                            <div className="w-full h-full rounded-xl bg-secondary flex items-center justify-center text-link">
                                <UserIcon className="w-12 h-12" />
                            </div>
                        </div>
                    </div>

                    <div className="space-y-6">
                        <div className="grid gap-6 md:grid-cols-2">
                            {/* Email Field (Read-only) */}
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-muted-foreground">Email Address</label>
                                <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg border border-border text-foreground">
                                    <Mail className="w-5 h-5 text-muted-foreground" />
                                    <span>{userEmail}</span>
                                </div>
                            </div>

                            {/* Name Field (Editable) */}
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-muted-foreground">Display Name</label>
                                {isEditing ? (
                                    <form onSubmit={handleSubmit} className="flex gap-2">
                                        <input
                                            type="text"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            className="flex-1 p-2.5 rounded-lg border border-border focus:ring-2 focus:ring-[#2D3A8C] focus:border-transparent outline-none"
                                            placeholder="Enter your name"
                                        />
                                        <div className="flex gap-2">
                                            <button
                                                type="submit"
                                                disabled={isLoading}
                                                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-blue-700 disabled:opacity-50"
                                            >
                                                {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Save"}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setIsEditing(false); setName(userName || ""); }}
                                                className="px-4 py-2 border border-border rounded-lg hover:bg-secondary"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </form>
                                ) : (
                                    <div className="flex items-center justify-between p-3 bg-card rounded-lg border border-border">
                                        <span className="font-medium text-foreground">{userName || "Not set"}</span>
                                        <button
                                            onClick={() => setIsEditing(true)}
                                            className="text-sm text-link font-medium hover:underline"
                                        >
                                            Edit
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {success && (
                            <div className="p-4 bg-green-500/10 text-gain rounded-lg border border-green-100 text-sm font-medium">
                                {success}
                            </div>
                        )}

                        {error && (
                            <div className="p-4 bg-red-500/10 text-loss rounded-lg border border-red-100 text-sm font-medium">
                                {error}
                            </div>
                        )}
                    </div>
                </div>
                <ConsentSettings />
            </div>
        </div>
    );
}
