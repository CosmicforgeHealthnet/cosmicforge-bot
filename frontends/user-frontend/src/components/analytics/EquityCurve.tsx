/**
 * Equity Curve Chart Component
 * 
 * Displays time-series equity data from broker accounts
 * with filtering by broker account, bot instance, and time period
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ReportsAPI, EquityCurve as EquityCurveType } from '@/api/reports';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { TrendingUp, TrendingDown, DollarSign, Calendar } from 'lucide-react';

interface EquityCurveProps {
    brokerAccountId?: string;
    botInstanceId?: string;
    defaultDays?: number;
}

export const EquityCurve: React.FC<EquityCurveProps> = ({
    brokerAccountId,
    defaultDays = 30
}) => {
    const [days, setDays] = useState(defaultDays);

    const { data, isLoading, error } = useQuery<EquityCurveType>({
        queryKey: ['reports-equity-curve', brokerAccountId, days],
        queryFn: () => ReportsAPI.getEquityCurve({
            broker_account_id: brokerAccountId,
            days
        }),
        refetchInterval: 60000, // Refresh every minute
        staleTime: 30000
    });

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="bg-red-500/10 border border-red-200 rounded-lg p-4">
                <p className="text-loss">Failed to load equity curve data</p>
            </div>
        );
    }

    if (!data?.data?.length) {
        return (
            <div className="bg-secondary border border-border rounded-lg p-8 text-center">
                <TrendingUp className="mx-auto h-12 w-12 text-muted-foreground mb-3" />
                <p className="text-muted-foreground">No equity data available</p>
                <p className="text-sm text-muted-foreground mt-1">Start a bot to begin tracking equity</p>
            </div>
        );
    }

    if(new Set(data.data.map(p=>p.broker_account_id)).size>1)return <a className="underline" href="/dashboard/analytics?tab=reports">Select one broker account to view equity</a>;
    // Calculate stats
    const firstPoint = data.data.length > 0 ? data.data[0] : null;
    const lastPoint = data.data.length > 0 ? data.data[data.data.length - 1] : null;

    // Fallbacks if no data
    if (!firstPoint || !lastPoint) return null;

    const equityChange = lastPoint.equity - firstPoint.equity;
    const equityChangePercent = firstPoint.equity !== 0 ? ((equityChange / firstPoint.equity) * 100).toFixed(2) : "—";
    const isPositive = equityChange >= 0;

    // Format data for recharts
    const chartData = data.data.map(point => ({
        time: new Date(point.timestamp).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }),
        equity: point.equity,
        unrealized: point.unrealized_pnl
    }));

    return (
        <div className="space-y-4">
            {/* Header with Stats */}
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-lg font-semibold text-foreground">Equity Curve</h3>
                    <p className="text-sm text-muted-foreground">{data.data.length} data points</p>
                </div>

                {/* Time Period Selector */}
                <div className="flex gap-2">
                    {[7, 14, 30, 90].map((period) => (
                        <button
                            key={period}
                            onClick={() => setDays(period)}
                            className={`px-3 py-1 text-sm rounded-md transition-colors ${days === period
                                ? 'bg-primary text-white'
                                : 'bg-secondary text-foreground hover:bg-secondary'
                                }`}
                        >
                            {period}d
                        </button>
                    ))}
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-card border border-border rounded-lg p-4">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                        <DollarSign className="h-4 w-4" />
                        <span>Last equity · {data.currency}</span>
                    </div>
                    <p className="text-2xl font-bold text-foreground">
                        ${lastPoint.equity.toFixed(2)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">{data.currency}</p>
                </div>

                <div className="bg-card border border-border rounded-lg p-4">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                        {isPositive ? (
                            <TrendingUp className="h-4 w-4 text-gain" />
                        ) : (
                            <TrendingDown className="h-4 w-4 text-loss" />
                        )}
                        <span>P&L ({days}d)</span>
                    </div>
                    <p className={`text-2xl font-bold ${isPositive ? 'text-gain' : 'text-loss'}`}>
                        {isPositive ? '+' : ''}${equityChange.toFixed(2)}
                    </p>
                    <p className={`text-xs mt-1 ${isPositive ? 'text-gain' : 'text-loss'}`}>
                        {isPositive ? '+' : ''}{equityChangePercent}%
                    </p>
                </div>

                <div className="bg-card border border-border rounded-lg p-4">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                        <Calendar className="h-4 w-4" />
                        <span>Unrealized P&L</span>
                    </div>
                    <p className={`text-2xl font-bold ${lastPoint.unrealized_pnl >= 0 ? 'text-gain' : 'text-loss'
                        }`}>
                        {lastPoint.unrealized_pnl >= 0 ? '+' : ''}${lastPoint.unrealized_pnl.toFixed(2)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">Open positions</p>
                </div>
            </div>

            {/* Chart */}
            <div className="bg-card border border-border rounded-lg p-4">
                <ResponsiveContainer width="100%" height={400}>
                    <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                        <XAxis
                            dataKey="time"
                            stroke="var(--muted)"
                            fontSize={12}
                            tickMargin={10}
                        />
                        <YAxis
                            stroke="var(--muted)"
                            fontSize={12}
                            tickFormatter={(value) => `$${value}`}
                            domain={['auto', 'auto']}
                        />
                        <Tooltip
                            contentStyle={{
                                backgroundColor: 'var(--panel)',
                                border: '1px solid var(--line)',
                                borderRadius: '8px',
                                padding: '12px'
                            }}
                            formatter={(value: number | undefined) => [value != null ? `$${value.toFixed(2)}` : 'N/A', '']}
                            labelStyle={{ fontWeight: 600, marginBottom: '8px' }}
                        />
                        <Legend
                            wrapperStyle={{ paddingTop: '20px' }}
                            iconType="line"
                        />
                        <Line
                            type="monotone"
                            dataKey="equity"
                            stroke="var(--cf-link)"
                            strokeWidth={2}
                            dot={false}
                            name="Equity"
                            activeDot={{ r: 6 }}
                        />
                        <Line
                            type="monotone"
                            dataKey="unrealized"
                            stroke="var(--positive)"
                            strokeWidth={1.5}
                            strokeDasharray="5 5"
                            dot={false}
                            name="Unrealized P&L"
                        />
                    </LineChart>
                </ResponsiveContainer>
            </div>

            {/* Source Info */}
            <div className="text-xs text-muted-foreground text-center">
                Data sources: Bot cycles, position closes, daily snapshots
            </div>
        </div>
    );
};

export default EquityCurve;
