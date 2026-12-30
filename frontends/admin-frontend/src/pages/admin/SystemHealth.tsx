import { useQuery } from "@tanstack/react-query";
import { AdminLayout } from "@/components/admin/layout/AdminLayout";
import { getProductionSnapshot } from "@/api/operations";

const platformChecks = [
    ["accepted_revision", "Accepted revision"],
    ["containers", "Services"],
    ["container_revisions", "Service revisions"],
    ["runtime", "Trading runtime"],
    ["postgresql", "PostgreSQL"],
    ["runtime_database", "Runtime database"],
    ["rollback_inputs", "Rollback inputs"],
    ["periodic_monitor", "Production monitor"],
] as const;

const accountChecks = [
    ["reconciliation", "Broker reconciliation"],
    ["protection_and_lineage", "Position protection and order recovery"],
    ["market_data", "Market data"],
] as const;

function gateState(value: boolean | null | undefined) {
    return value === true ? "Open" : value === false ? "Closed" : "Unavailable";
}

export default function SystemHealth() {
    const { data, dataUpdatedAt, isPending, isError } = useQuery({
        queryKey: ["production-snapshot"],
        queryFn: getProductionSnapshot,
        refetchInterval: 60_000,
        retry: false,
    });
    const checkRows = (checks: ReadonlyArray<readonly [string, string]>) => checks.map(([key, label]) => (
        <div key={key} className="flex justify-between gap-4 py-1">
            <dt>{label}</dt>
            <dd>{data?.checks?.[key] ?? "UNAVAILABLE"}</dd>
        </div>
    ));
    const runtime = data?.runtime;
    const observed = data ? new Date(data.observed_at_unix * 1000) : null;

    return (
        <AdminLayout>
            <div className="space-y-6">
                <h1 className="text-3xl font-bold">System Health</h1>
                {isPending && <p role="status">Loading production diagnostics…</p>}
                {isError && <p role="alert">Production diagnostics unavailable.</p>}
                {!isError && data && (
                    <>
                        <p>
                            Observed {observed?.toLocaleString()}
                            {data.deployment?.revision && <> · <code>{data.deployment.revision}</code></>}
                        </p>
                        {observed && dataUpdatedAt - observed.getTime() > 900_000 && (
                            <p role="alert">This production observation is older than 15 minutes.</p>
                        )}
                        <div className="grid gap-6 lg:grid-cols-2">
                            <section className="admin-card">
                                <h2 className="text-lg font-semibold">Platform availability</h2>
                                <dl>{checkRows(platformChecks)}</dl>
                            </section>
                            <section className="admin-card">
                                <h2 className="text-lg font-semibold">Trading and broker accounts</h2>
                                <dl>
                                    <div className="flex justify-between gap-4 py-1">
                                        <dt>System DEMO submission</dt><dd>{gateState(runtime?.demo_system_gate)}</dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1">
                                        <dt>System LIVE submission</dt><dd>{gateState(runtime?.live_system_gate)}</dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1">
                                        <dt>Discovered accounts</dt><dd>{runtime?.discovered_accounts ?? "Unavailable"}</dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1">
                                        <dt>Accounts observed read-only</dt><dd>{runtime?.read_only_reconciled_accounts ?? "Unavailable"}</dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1">
                                        <dt>Accounts blocked from execution</dt><dd>{runtime?.blocked_accounts ?? "Unavailable"}</dd>
                                    </div>
                                    {checkRows(accountChecks)}
                                </dl>
                            </section>
                        </div>
                    </>
                )}
            </div>
        </AdminLayout>
    );
}
