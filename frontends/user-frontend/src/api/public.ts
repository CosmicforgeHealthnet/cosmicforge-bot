import type { PublicContent, PricingResponse } from "./client";
import type { LegalDocument } from "@/utils/legalDocuments";
export interface CurrentDocumentsResponse {
  documents: LegalDocument[];
  purpose: string | null;
  unpublished: string[];
}
export const API_BASE =
  import.meta.env.VITE_API_BASE || "http://localhost:8000";
const PUBLIC_BASE = `${API_BASE}/public`;
const LEGAL = `${API_BASE}/api/legal`;
export const api = {
  // --- Public ---
  getPublicHome: async (): Promise<PublicContent> => {
    const res = await fetch(`${PUBLIC_BASE}/home`, { credentials: "omit" });
    if (!res.ok) throw new Error("Failed to fetch home content");
    return res.json();
  },

  getPublicFeatures: async (): Promise<PublicContent> => {
    const res = await fetch(`${PUBLIC_BASE}/features`, { credentials: "omit" });
    if (!res.ok) throw new Error("Failed to fetch features content");
    return res.json();
  },

  getPublicHowItWorks: async (): Promise<PublicContent> => {
    const res = await fetch(`${PUBLIC_BASE}/how-it-works`, {
      credentials: "omit",
    });
    if (!res.ok) throw new Error("Failed to fetch how it works content");
    return res.json();
  },

  getPublicPricing: async (): Promise<PricingResponse> => {
    const res = await fetch(`${PUBLIC_BASE}/pricing`, { credentials: "omit" });
    if (!res.ok) throw new Error("Failed to fetch pricing");
    return res.json();
  },

  createMarketingSession: async (
    data: unknown,
  ): Promise<{ session_id: string }> => {
    const res = await fetch(`${PUBLIC_BASE}/session`, {
      method: "POST",
      credentials: "omit",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to create session");
    return res.json();
  },

  trackEvent: async (data: unknown): Promise<{ status: string }> => {
    return fetch(`${PUBLIC_BASE}/track`, {
      method: "POST",
      credentials: "omit",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    })
      .then((res) => res.ok ? res.json() : { status: "error" })
      .catch(() => ({ status: "error" }));
  },

  createPricingIntent: async (
    data: unknown,
  ): Promise<{ intent_id: string }> => {
    const res = await fetch(`${PUBLIC_BASE}/pricing/intent`, {
      method: "POST",
      credentials: "omit",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to create pricing intent");
    return res.json();
  },
};
/** Public: current published versions (optionally only those a purpose requires). */
export async function getCurrentDocuments(
  params: { purpose?: string; categories?: string[]; locale?: string } = {},
): Promise<CurrentDocumentsResponse> {
  const query = new URLSearchParams();
  if (params.purpose) query.set("purpose", params.purpose);
  if (params.locale) query.set("locale", params.locale);
  for (const category of params.categories ?? [])
    query.append("category", category);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const res = await fetch(`${LEGAL}/documents${suffix}`, {
    credentials: "omit",
  });
  if (!res.ok) throw new Error("Could not load legal documents");
  return res.json();
}

export async function getPublishedVersion(id:string):Promise<LegalDocument>{
    if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw new Error("Invalid version");
    const result=await fetch(`${LEGAL}/documents/${encodeURIComponent(id)}`,{credentials:"omit"});
    if(!result.ok)throw new Error("Document unavailable");
    const doc:LegalDocument=await result.json();
    if(doc.doc_id!==id)throw new Error("Version mismatch");
    return doc;
}
