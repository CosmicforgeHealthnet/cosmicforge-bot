// Do not echo provider exceptions. They may include a URL with signed parameters.
export function brokerIssue(error: unknown, environment: string): string {
    const raw = String(error instanceof Error ? error.message : error ?? "").toLowerCase();
    const mode = environment === "demo" || environment === "testnet" ? "DEMO" : environment === "live" ? "LIVE" : "selected";
    if (/database is locked|database is busy/.test(raw)) return "The server was busy during verification. Update credentials and try again.";
    if (/timed out|timeout|abort|network|failed to fetch|unreachable/.test(raw)) return "The broker did not respond in time. Check the account status before retrying.";
    if (/withdraw/.test(raw)) return "This key allows withdrawals. Use a new key with withdrawals disabled.";
    if (/rate limit|budget|429/.test(raw)) return "The broker is limiting requests. Wait before trying again.";
    if (/restricted location|server location|451/.test(raw)) return "The broker is unavailable for this server location.";
    if (/time synchronization|timestamp|-1021/.test(raw)) return "The server clock could not be synchronized with the broker. Contact support.";
    if (/signature mismatch|invalid signature|invalid (api )?secret|-1022/.test(raw)) return "The signature did not match. Enter the matching API key and secret again.";
    if (/permission|api.?key|whitelist|ip address|-201[45]/.test(raw)) return `Check that the key belongs to the ${mode} account, allows futures access and accepts the server IP.`;
    if (/session|unauthenticated|401/.test(raw)) return "Your session expired. Sign in again to check the connection.";
    if (/changed|refresh/.test(raw)) return "The account changed during verification. Refresh the broker list.";
    return `Could not confirm the ${mode} connection. Check the credentials and try again.`;
}

export function brokerInitials(id: string): string {
    const marks: Record<string,string> = {binance:"BN", bybit:"BY", bingx:"BX", kraken:"KR", coinbase:"CB", alpaca:"AL", ibkr:"IB", oanda:"OA", mt4:"M4", mt5:"M5"};
    return marks[id.toLowerCase()] ?? id.slice(0, 2).toUpperCase();
}
