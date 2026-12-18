import {notify} from "@/components/UI/feedback";
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Button, Input, Label, Card, CardHeader, CardTitle, CardContent, CardFooter
} from '@/components/UI/SimpleUI';
import { ArrowLeft, Play, Info } from 'lucide-react';

const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d"];
const DEFAULT_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT"];

// System-managed modes mapping to internal strategies and params
const SIMULATION_MODES = [
    {
        id: "cati",
        name: "CATI",
        description: "New simulations require an eligible pinned CATI artifact. Historical results remain available.",
        internal_strategy: "cati",
        params: {}
    },
];

export default function CreateBacktest() {
    const navigate = useNavigate();

    // Default dates
    const today = new Date();
    const lastMonth = new Date();
    lastMonth.setMonth(today.getMonth() - 1);

    const [name, setName] = useState(`Simulation ${today.toLocaleDateString()} ${today.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    const [marketType, setMarketType] = useState<"crypto" | "forex">("crypto");
    const [selectedModeId, setSelectedModeId] = useState("cati");
    const [symbols, setSymbols] = useState<string[]>(["BTCUSDT"]);
    const [timeframe, setTimeframe] = useState("1h");
    const [startDate, setStartDate] = useState(lastMonth.toISOString().split('T')[0]);
    const [endDate, setEndDate] = useState(today.toISOString().split('T')[0]);
    const [capital, setCapital] = useState(10000);
    const [slippage, setSlippage] = useState(10);
    const [fee, setFee] = useState(6); // 0.06%

    // Custom symbol input
    const [customSymbol, setCustomSymbol] = useState("");

    const handleSymbolToggle = (symbol: string) => {
        if (symbols.includes(symbol)) {
            setSymbols(symbols.filter(s => s !== symbol));
        } else {
            setSymbols([...symbols, symbol]);
        }
    };

    const addCustomSymbol = () => {
        if (customSymbol && !symbols.includes(customSymbol.toUpperCase())) {
            setSymbols([...symbols, customSymbol.toUpperCase()]);
            setCustomSymbol("");
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        notify("Simulation unavailable until an approved replay artifact is available.");
    };

    return (
        <div className="container mx-auto px-4 py-8 max-w-4xl">
            <Button variant="ghost" className="mb-6 pl-0 hover:pl-0 hover:bg-transparent" onClick={() => navigate('/dashboard/backtests')}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Back to History
            </Button>

            <h1 className="text-3xl font-bold tracking-tight mb-2">Run Simulation</h1>
            <p role="status" className="text-caution mb-4">Configuration only · Binance crypto replay. CATI simulation is blocked until an eligible exact artifact and supported replay path are available. Historical runs can still be viewed and exported.</p>
            <p className="text-muted-foreground mb-8 text-sm">
                This simulation shows how the bot would have performed historically using your selected configuration and system-managed strategy.
            </p>

            <form onSubmit={handleSubmit}>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Main Config */}
                    <div className="lg:col-span-2 space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Configuration</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                {/* Name */}
                                <div className="space-y-2">
                                    <Label htmlFor="name">Simulation Name</Label>
                                    <Input id="name" value={name} onChange={e => setName(e.target.value)} required />
                                </div>

                                {/* Market Type (Future Proofing) */}
                                <div className="space-y-3">
                                    <Label>Market Type</Label>
                                    <div className="flex bg-muted p-1 rounded-lg w-fit">
                                        <button
                                            type="button"
                                            onClick={() => setMarketType('crypto')}
                                            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${marketType === 'crypto'
                                                ? 'bg-card text-foreground shadow-sm'
                                                : 'text-muted-foreground hover:text-foreground'}`}
                                        >
                                            Crypto
                                        </button>
                                        <button
                                            type="button"
                                            disabled
                                            className="px-4 py-1.5 rounded-md text-sm font-medium text-muted-foreground/50 cursor-not-allowed flex items-center gap-2"
                                        >
                                            Forex <span className="text-[10px] bg-primary/10 text-link px-1.5 py-0.5 rounded">Soon</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled
                                            className="px-4 py-1.5 rounded-md text-sm font-medium text-muted-foreground/50 cursor-not-allowed flex items-center gap-2"
                                        >
                                            Stocks <span className="text-[10px] bg-primary/10 text-link px-1.5 py-0.5 rounded">Soon</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Mode Selection */}
                                <div className="space-y-3">
                                    <Label>System Mode</Label>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {SIMULATION_MODES.map(mode => (
                                            <div
                                                key={mode.id}
                                                onClick={() => setSelectedModeId(mode.id)}
                                                className={`cursor-pointer rounded-lg border p-4 transition-all hover:bg-muted/50 ${selectedModeId === mode.id
                                                    ? "border-blue-500 bg-blue-500/5 ring-1 ring-blue-500"
                                                    : "border-input bg-transparent"
                                                    }`}
                                            >
                                                <div className="font-semibold mb-1">{mode.name}</div>
                                                <div className="text-xs text-muted-foreground leading-snug">
                                                    {mode.description}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Symbols */}
                                <div className="space-y-3">
                                    <Label>Assets to Simulate</Label>
                                    <div className="flex flex-wrap gap-3">
                                        {DEFAULT_SYMBOLS.map(sym => (
                                            <div key={sym} className="flex items-center space-x-2">
                                                <input
                                                    type="checkbox"
                                                    id={`sym-${sym}`}
                                                    checked={symbols.includes(sym)}
                                                    onChange={() => handleSymbolToggle(sym)}
                                                    className="h-4 w-4 rounded border-border text-link focus:ring-blue-500"
                                                />
                                                <Label htmlFor={`sym-${sym}`} className="cursor-pointer font-normal">{sym}</Label>
                                            </div>
                                        ))}
                                        {symbols.filter(s => !DEFAULT_SYMBOLS.includes(s)).map(sym => (
                                            <div key={sym} className="flex items-center space-x-2 bg-muted px-2 py-1 rounded">
                                                <input
                                                    type="checkbox"
                                                    id={`sym-${sym}`}
                                                    checked={symbols.includes(sym)}
                                                    onChange={() => handleSymbolToggle(sym)}
                                                    className="h-4 w-4 rounded border-border text-link focus:ring-blue-500"
                                                />
                                                <Label htmlFor={`sym-${sym}`} className="cursor-pointer font-normal">{sym}</Label>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="flex gap-2 max-w-xs mt-2">
                                        <Input
                                            placeholder="Add custom (e.g. DOGEUSDT)"
                                            value={customSymbol}
                                            onChange={e => setCustomSymbol(e.target.value)}
                                            className="h-8 text-sm"
                                        />
                                        <Button type="button" size="sm" variant="secondary" onClick={addCustomSymbol}>Add</Button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Side Settings */}
                    <div className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">Parameters</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="startDate">Start Date</Label>
                                    <Input type="date" id="startDate" value={startDate} onChange={e => setStartDate(e.target.value)} required />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="endDate">End Date</Label>
                                    <Input type="date" id="endDate" value={endDate} onChange={e => setEndDate(e.target.value)} required />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="timeframe">Timeframe</Label>
                                    <select
                                        id="timeframe"
                                        className="flex h-10 w-full rounded-md border border-border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                        value={timeframe}
                                        onChange={(e) => setTimeframe(e.target.value)}
                                    >
                                        {TIMEFRAMES.map(tf => (
                                            <option key={tf} value={tf}>{tf}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="pt-4 border-t">
                                    <div className="space-y-2">
                                        <Label htmlFor="capital">Initial Capital (USDT)</Label>
                                        <Input type="number" id="capital" value={capital} onChange={e => setCapital(Number(e.target.value))} min={100} />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="fee">Fee (bps)</Label>
                                        <Input type="number" id="fee" value={fee} onChange={e => setFee(Number(e.target.value))} min={0} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="slippage">Slip (bps)</Label>
                                        <Input type="number" id="slippage" value={slippage} onChange={e => setSlippage(Number(e.target.value))} min={0} />
                                    </div>
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button type="submit" className="w-full" disabled={true}>
                                    <Play className="mr-2 h-4 w-4" /> Awaiting CATI artifact
                                </Button>
                            </CardFooter>
                        </Card>

                        <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-4 text-xs text-link flex gap-2">
                            <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
                            <div>
                                <p className="font-semibold mb-1">System Managed Strategy</p>
                                <p>You select the mode (Conservative/Balanced/Aggressive), and the system automatically optimizes indicators and risk parameters for that profile. No manual logic editing required.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </form>
        </div>
    );
}
