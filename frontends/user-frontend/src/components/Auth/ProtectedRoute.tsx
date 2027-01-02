import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Loader2 } from "lucide-react";

export function ProtectedRoute() {
    const { isAuthenticated, isLoading } = useAuth();

    const { pathname } = useLocation();
    // Wait for auth check to complete before deciding
    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-secondary">
                <span role="status" className="sr-only">Checking your session…</span>
                <Loader2 className="w-8 h-8 animate-spin text-foreground" />
            </div>
        );
    }

    // After loading, check authentication
    if (!isAuthenticated) {
        return <Navigate to="/login" state={{ returnPath: pathname }} replace />;
    }

    return <Outlet />;
}
