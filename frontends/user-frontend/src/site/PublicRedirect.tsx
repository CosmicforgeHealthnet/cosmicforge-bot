import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { publicUrl } from "@/site/destinations";

export function PublicRedirect() {
  const { pathname, search, hash } = useLocation();
  const destination = publicUrl(pathname + search + hash);
  useEffect(() => window.location.replace(destination), [destination]);
  return <main><a href={destination}>Continue to the CF TradeX website</a></main>;
}
