import {createContext,useContext} from "react";
import type {LoginRequest,RegisterRequest} from "@/api/client";
export interface AuthState {
  isAuthenticated: boolean;
  userEmail: string | null;
  userName: string | null; // User's actual name (if set)
  isLoading: boolean; // Track if auth check is in progress
}

interface AuthContextType extends AuthState {
  login: (data: LoginRequest) => Promise<boolean>;
  register: (data: RegisterRequest) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
