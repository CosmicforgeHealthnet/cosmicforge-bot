import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BacktestAPI } from '@/api/backtest';
import {
    Card, CardHeader, CardTitle, CardContent,
    Button, Badge,
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from '@/components/UI/SimpleUI';
import { Plus, RefreshCw, AlertCircle } from 'lucide-react';

const StatusBadge = ({ status }: { status: string }) => {
    switch (status) {
        case 'completed':
            return <Badge className="bg-green-500 hover:bg-green-600">Completed</Badge>;
        case 'processing':
        case 'running':
            return <Badge variant="secondary" className="animate-pulse bg-blue-500 text-white">Running</Badge>;
        case 'pending':
            return <Badge variant="outline" className="text-caution border-yellow-600">Pending</Badge>;
        case 'failed':
            return <Badge variant="destructive">Failed</Badge>;
        case 'cancelled':
            return <Badge variant="secondary" className="text-muted-foreground">Cancelled</Badge>;
        default:
            return <Badge variant="secondary">{status}</Badge>;
    }
};

const PnLText = ({ value }: { value: number }) => {
    const isPositive = value >= 0;
    return (
        <span className={isPositive ? "text-gain font-medium" : "text-loss font-medium"}>
            {isPositive ? "+" : ""}{value.toLocaleString(undefined,{maximumFractionDigits:8})+' USDT'}
        </span>
    );
};

export default function BacktestList() {
    const navigate = useNavigate();
    const [page,setPage]=useState(1);
    const [status,setStatus]=useState("");

    // Helper for date formatting since date-fns is missing
    const formatDate = (dateStr: string) => {
        try {
            return new Date(dateStr).toLocaleDateString() + ' ' + new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch {
            return dateStr;
        }
    };

    const { data, isLoading, isError, refetch, isFetching } = useQuery({
        queryKey: ['backtests', page,status],
        queryFn: () => BacktestAPI.list({ page, size: 20,status:status||undefined }),
        refetchInterval: 5000 // Auto-refresh list
    });

    return (
        <div className="space-y-6 container mx-auto px-4 py-8">
            <div className="flex flex-wrap gap-3 justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Simulation History</h1>
                    <p className="text-muted-foreground mt-2">
                        Review past simulation runs and system-managed strategy performance.
                    </p>
                </div>
                <Button onClick={() => navigate('/dashboard/backtests/new')}>
                    <Plus className="mr-2 h-4 w-4" /> Review setup
                </Button>
            </div>

            <Card>
                <CardHeader className="flex flex-row flex-wrap gap-2 items-center justify-between">
                    <CardTitle>History</CardTitle>
                    <select aria-label="Simulation status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}} className="p-2">
                        <option value="">All statuses</option>
                        {["pending","processing","completed","cancelled","failed"].map(value=><option key={value}>{value}</option>)}
                    </select>
                    <Button variant="ghost" size="sm" aria-label="Refresh history" onClick={() => refetch()} disabled={isFetching}>
                        <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
                    </Button>
                </CardHeader>
                <CardContent>
                    {isLoading ? (
                        <div className="flex justify-center p-8">Loading...</div>
                    ) : isError ? (
                        <div className="flex items-center text-loss p-4 bg-red-500/10 rounded-md">
                            <AlertCircle className="mr-2 h-5 w-5" />
                            Failed to load backtests.
                        </div>
                    ) : !data || data.items.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground">
                            No matching historical simulations.
                        </div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Runs</TableHead>
                                    <TableHead>Strategy</TableHead>
                                    <TableHead>Symbols</TableHead>
                                    <TableHead>Date Range</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Net PnL</TableHead>
                                    <TableHead className="text-right">Win Rate</TableHead>
                                    <TableHead></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {data.items.map((run) => (
                                    <TableRow
                                        key={run.id}
                                        className="cursor-pointer hover:bg-muted/50 transition-colors"
                                        onClick={() => navigate(`/dashboard/backtests/${run.id}`)}
                                    >
                                        <TableCell>
                                            <div className="font-medium">{run.name}</div>
                                            <div className="text-xs text-muted-foreground">
                                                {formatDate(run.created_at)}
                                            </div>
                                        </TableCell>
                                        <TableCell>{run.strategy_id}</TableCell>
                                        <TableCell>
                                            <div className="flex gap-1 flex-wrap">
                                                {run.symbols.slice(0, 3).map(s => (
                                                    <Badge key={s} variant="outline" className="text-xs">{s}</Badge>
                                                ))}
                                                {run.symbols.length > 3 && (
                                                    <span className="text-xs text-muted-foreground">+{run.symbols.length - 3}</span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-sm">
                                            {new Date(run.start_date).toLocaleDateString()}
                                            <br />
                                            <span className='text-muted-foreground transition-arrow'>→</span>
                                            {new Date(run.end_date).toLocaleDateString()}
                                        </TableCell>
                                        <TableCell><StatusBadge status={run.status} /></TableCell>
                                        <TableCell className="text-right">
                                            {run.status === 'completed' ? (
                                                <PnLText value={run.metrics.net_pnl} />
                                            ) : '-'}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {run.status === 'completed' ? (
                                                <span>{run.metrics.total_trades?run.metrics.win_rate.toFixed(1)+"%":"—"}</span>
                                            ) : '-'}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="sm">View</Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                {data&&data.total>20&&<div className="flex items-center justify-between">
                    <Button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Button>
                    Page {page} of {Math.ceil(data.total/data.size)}
                    <Button disabled={page*data.size>=data.total} onClick={()=>setPage(page+1)}>Next</Button>
                    </div>}
                </CardContent>
            </Card>
        </div>
    );
}
