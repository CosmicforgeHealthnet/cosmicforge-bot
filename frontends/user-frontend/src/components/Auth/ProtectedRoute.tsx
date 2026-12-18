import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Loader2 } from "lucide-react";

export function ProtectedRoute() {
    const { isAuthenticated, isLoading } = useAuth();

    // Wait for auth check to complete before deciding
    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-secondary">
                <Loader2 className="w-8 h-8 animate-spin text-foreground" />
            </div>
        );
    }

    // After loading, check authentication
    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }

    return <Outlet />;
}
