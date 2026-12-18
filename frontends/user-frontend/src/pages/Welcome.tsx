import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
const logo="/cx/CX-app-180.png";

export default function Welcome() {
    return (
        <main className="min-h-screen flex flex-col bg-card">
            {/* Main Content */}
            <div className="flex-1 flex flex-col items-center justify-center px-8 py-12">
                {/* Illustration */}
                <div className="w-40 h-40 mb-8 relative flex items-center justify-center">
                    <img src={logo} alt="CF TradeX" className="w-full h-full object-contain drop-shadow-xl" />
                </div>

                {/* Title & Description */}
                <h1 className="text-4xl font-bold text-foreground text-center mb-4">
                    CF TradeX
                </h1>
                <p className="text-muted-foreground text-center max-w-sm mb-12">
                    Review your trading mode, risk limits and exchange account before deploying a bot.
                </p>

                {/* Action Buttons */}
                <div className="w-full max-w-sm space-y-4">
                    <Link
                        to="/dashboard"
                        className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-blue-700 flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#2D3A8C]/30"
                    >
                        Dashboard <ArrowRight className="w-5 h-5" />
                    </Link>
                    <Link
                        to="/dashboard/security"
                        className="w-full py-3.5 rounded-xl border-2 border-border text-link font-semibold hover:bg-primary/5 flex items-center justify-center gap-2 transition-all"
                    >
                        Security settings
                    </Link>
                </div>
            </div>

            {/* Footer */}
            <div className="py-6 text-center text-muted-foreground text-sm">
                <p>© 2026 CF TradeX. All rights reserved.</p>
            </div>
        </main>
    );
}
