import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowRight, CheckCircle, Clock, Loader2 } from "lucide-react";
import { useReducedMotion, motion } from "framer-motion";
import { api } from "@/api/client";
import { hasSessionHint } from "@/api/http";

// The plan is activated server-side when the payment provider's webhook
// arrives, which is usually seconds after the redirect back to this page.
const POLL_INTERVAL_MS = 2000;
const MAX_ATTEMPTS = 30; // ~1 minute

type Phase =
    | "checking"        // asking the backend whether the payment was confirmed
    | "confirmed"       // backend reports the subscription is active for this session
    | "unavailable"
    | "pending"         // not confirmed within the polling window
    | "not_found"       // this session does not belong to the logged-in account
    | "unauthenticated" // no session to ask with
    | "missing";        // no session_id in the URL: nothing to verify

export default function PaymentSuccess() {
    const [searchParams] = useSearchParams();
    const sessionId = searchParams.get("session_id");
    return <PaymentCheck key={sessionId} sessionId={sessionId}/>;
}
function PaymentCheck({sessionId}:{sessionId:string|null}) {
    const reduceMotion = useReducedMotion();
    const [phase,setPhase]=useState<Phase>(()=>!sessionId?"missing":!hasSessionHint()?"unauthenticated":"checking");
    const [round,setRound]=useState(0);
    useEffect(()=>{
        if(!sessionId||!hasSessionHint())return;
        let canceled=false;
        let timer:number|undefined;
        let attempts=0, failures=0;
        const poll=async()=>{
            if(canceled)return;
            try{
                const result=await api.getCheckoutStatus(sessionId);
                if(canceled)return;
                failures=0;
                if(result.status==="active"){setPhase("confirmed");return;}
            }catch(err){
                if(canceled)return;
                if(err instanceof Error && "status" in err){
                    if(err.status===401){setPhase("unauthenticated");return;}
                    if(err.status===404){setPhase("not_found");return;}
                }
                if(++failures>=3){setPhase("unavailable");return;}
            }
            if(++attempts>=MAX_ATTEMPTS)setPhase(failures?"unavailable":"pending");
            else timer=window.setTimeout(poll,POLL_INTERVAL_MS);
        };
        timer=window.setTimeout(poll,0);
        return ()=>{canceled=true;window.clearTimeout(timer)};
    },[sessionId,round]);

    const card = (() => {
        switch (phase) {
            case "checking":
                return {
                    icon: <Loader2 className="w-10 h-10 text-link animate-spin" />,
                    tone: "bg-primary/10",
                    title: "Confirming your payment...",
                    body: "We are waiting for confirmation from the payment provider. This usually takes a few seconds. Please keep this page open.",
                };
            case "confirmed":
                return {
                    icon: <CheckCircle className="w-10 h-10 text-gain" />,
                    tone: "bg-green-500/10",
                    title: "Payment confirmed",
                    body: "Your subscription is active and your new plan limits apply now.",
                };
            case "unavailable":
                return {icon:<AlertCircle className="w-10 h-10 text-caution"/>,tone:"bg-yellow-500/10",title:"Payment status unavailable",body:"We couldn’t reach the verification service. Check again or review your subscription before making another payment."};
            case "pending":
                return {
                    icon: <Clock className="w-10 h-10 text-caution" />,
                    tone: "bg-yellow-500/10",
                    title: "Payment not confirmed yet",
                    body: "We have not received confirmation from the payment provider, so your plan has not changed yet. If you completed the payment it will activate automatically as soon as the confirmation arrives. If it still has not after a few minutes, contact support.",
                };
            case "not_found":
                return {
                    icon: <AlertCircle className="w-10 h-10 text-loss" />,
                    tone: "bg-red-500/10",
                    title: "We could not verify this payment",
                    body: "This checkout does not belong to the account you are logged in with, so nothing was changed. Check your subscription page, or log in with the account you used to pay.",
                };
            case "unauthenticated":
                return {
                    icon: <AlertCircle className="w-10 h-10 text-caution" />,
                    tone: "bg-yellow-500/10",
                    title: "Log in to see your payment status",
                    body: "Your session has ended. Log in again and open your subscription page to see whether the payment was confirmed.",
                };
            default:
                return {
                    icon: <AlertCircle className="w-10 h-10 text-muted-foreground" />,
                    tone: "bg-muted",
                    title: "No payment to verify",
                    body: "This page was opened without a checkout reference. Your current plan is shown on the subscription page.",
                };
        }
    })();

    return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
            <motion.div
                initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center shadow-2xl"
            >
                <div className={`w-20 h-20 ${card.tone} rounded-full flex items-center justify-center mx-auto mb-6`}>
                    {card.icon}
                </div>

                <h1 className="text-3xl font-bold mb-4">{card.title}</h1>
                <p className="text-muted-foreground mb-8" role="status" aria-live="polite">
                    {card.body}
                </p>

                <div className="space-y-3">
                    {phase === "confirmed" && (
                        <Link
                            to="/dashboard"
                            className="flex items-center justify-center gap-2 w-full py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:bg-primary/90 transition-colors"
                        >
                            Go to Dashboard <ArrowRight className="w-4 h-4" />
                        </Link>
                    )}
                    {(phase === "pending" || phase === "unavailable") && (
                        <button
                            onClick={() => {setPhase("checking");setRound((value) => value + 1)}}
                            className="block w-full py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:bg-primary/90 transition-colors"
                        >
                            Check Again
                        </button>
                    )}
                    {phase === "unauthenticated" && (
                        <Link
                            to="/login"
                            className="block w-full py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:bg-primary/90 transition-colors"
                        >
                            Log In
                        </Link>
                    )}
                    {phase !== "checking" && phase !== "unauthenticated" && (
                        <Link
                            to="/dashboard/subscription"
                            className="block w-full py-3 border border-border text-foreground rounded-lg font-medium hover:bg-muted transition-colors"
                        >
                            {phase === "confirmed" ? "View Subscription & Receipts" : "View Subscription"}
                        </Link>
                    )}
                </div>
            </motion.div>
        </div>
    );
}
