import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Clock, CheckCircle, Mail, HelpCircle, ArrowRight, Loader2, AlertCircle } from "lucide-react";
import { api } from "@/api/client";

export default function KYCStatus() {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [statusData, setStatusData] = useState<import("@/api/contracts").VerificationChecklist|null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Fetch status on mount
    useEffect(() => {
        const fetchStatus = async () => {
            try {
                const data = await api.kycGetChecklist();
                setStatusData(data);

                // If not started, redirect to intro
                if (data.case_status === "not_started") {
                    // The intro page is the index route of /dashboard/kyc.
                    navigate("/dashboard/kyc");
                }
            } catch (e) {
                setError((e instanceof Error && e.message) || "Failed to load status");
            } finally {
                setLoading(false);
            }
        };
        fetchStatus();
    }, [navigate]);

    const handleSubmitForReview = async () => {
        setIsSubmitting(true);
        setError(null);
        try {
            await api.kycSubmit();
            // Refresh status
            const data = await api.kycGetChecklist();
            setStatusData(data);
        } catch (e) {
            setError((e instanceof Error && e.message) || "Failed to submit for review");
        } finally {
            setIsSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-secondary flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-foreground animate-spin" />
            </div>
        );
    }

    if (!statusData) return (
        <section className="cx-box space-y-4">
            <h1 className="text-xl font-bold">Verification status</h1>
            <p role="alert">Your verification status could not be retrieved. No decision can be confirmed.</p>
            <button type="button" className="cx-action" onClick={()=>window.location.reload()}>Retry</button>
            <Link to="/dashboard/support" className="block text-link underline">Contact support</Link>
        </section>
    );

    const { case_status, checklist, can_submit, rejection_reason } = statusData;

    // Check if we are fully approved
    const isApproved = case_status === "approved";
    const isSubmitted = case_status === "submitted" || case_status === "under_review";
    const isRejected = case_status === "rejected";
    // A reviewer asked for corrections: the user fixes the flagged step(s) and submits again
    const needsResubmission = case_status === "needs_resubmission";

    return (
        <div className="min-h-screen bg-secondary py-12 px-4">
            <div className="max-w-lg mx-auto">
                {/* Progress Stepper */}
                <div className="flex items-center justify-between mb-12">
                    {[
                        { num: 1, label: "Intro", stepKey: "intro" },
                        { num: 2, label: "Personal Info", stepKey: "personal_info" },
                        { num: 3, label: "ID Upload", stepKey: "id_document" },
                        { num: 4, label: "Face Verification", stepKey: "face_verification" },
                        { num: 5, label: "Complete", stepKey: "complete" },
                    ].map((step, idx) => {
                        // Determine if step is completed based on backend checklist
                        let completed = false;
                        let active = false;

                        if (step.stepKey === "intro") {
                            completed = true;
                        } else if (step.stepKey === "complete") {
                            active = true;
                            completed = isApproved;
                        } else {
                            // Find matching step in checklist
                            const checkStep = checklist.find((s) => s.step === step.stepKey);
                            if (checkStep) {
                                completed = checkStep.is_complete;
                                // If this step is not complete but previous ones are, it's active
                                // Only simple approximation here for UI visualization
                            }
                        }

                        return (
                            <div key={step.num} className="flex items-center">
                                <div className="flex flex-col items-center">
                                    <div
                                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${completed
                                            ? "bg-green-500 text-white"
                                            : active
                                                ? "bg-primary text-white"
                                                : "bg-secondary text-muted-foreground"
                                            }`}
                                    >
                                        {completed ? <Check className="w-5 h-5" /> : step.num}
                                    </div>
                                    <span className="text-xs mt-2 text-muted-foreground hidden sm:block">
                                        {step.label}
                                    </span>
                                </div>
                                {idx < 4 && (
                                    <div className={`w-8 sm:w-16 h-0.5 mx-2 ${completed ? "bg-green-500" : "bg-secondary"}`} />
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Status Card */}
                <div className="bg-card rounded-2xl shadow-lg p-8 text-center">

                    {/* Header Icon based on status */}
                    {isApproved ? (
                        <div className="w-24 h-24 mx-auto mb-6 bg-green-500/10 rounded-full flex items-center justify-center">
                            <CheckCircle className="w-12 h-12 text-gain" />
                        </div>
                    ) : isRejected ? (
                        <div className="w-24 h-24 mx-auto mb-6 bg-red-500/10 rounded-full flex items-center justify-center">
                            <AlertCircle className="w-12 h-12 text-loss" />
                        </div>
                    ) : isSubmitted ? (
                        <div className="w-24 h-24 mx-auto mb-6 bg-blue-500/10 rounded-full flex items-center justify-center">
                            <Clock className="w-12 h-12 text-link" />
                        </div>
                    ) : (
                        <div className="w-24 h-24 mx-auto mb-6 bg-secondary rounded-full flex items-center justify-center">
                            <Loader2 className="w-12 h-12 text-muted-foreground" />
                        </div>
                    )}

                    <h1 className="text-3xl font-bold text-foreground mb-3">
                        {isApproved ? "Verification Complete" :
                            isRejected ? "Verification Failed" :
                                needsResubmission ? "Changes Requested" :
                                    isSubmitted ? "Verification Submitted" : "Verification In Progress"}
                    </h1>

                    <p className="text-muted-foreground mb-8">
                        {isApproved ? "Your identity has been successfully verified. You now have full access." :
                            isRejected ? "There were issues with your verification. Please check the details below." :
                                needsResubmission ? "Our team needs you to correct your submission. Please check the details below, update the affected step and submit again." :
                                    isSubmitted ? "Your documents are being reviewed by our team. This usually takes 1-2 business days. Live trading stays locked until your verification is approved." :
                                        "Please complete all remaining steps, then submit your verification for review."}
                    </p>

                    {(isRejected || needsResubmission) && rejection_reason && (
                        <div className="mb-6 p-4 bg-red-500/10 text-loss rounded-xl text-sm text-left">
                            <p className="font-semibold mb-1">Reviewer note</p>
                            <p>{rejection_reason}</p>
                        </div>
                    )}

                    {/* Status Timeline / Checklist */}
                    <div className="bg-secondary rounded-xl p-6 mb-6 text-left">
                        <div className="space-y-4">
                            {checklist.map((step, idx: number) => (
                                <div key={step.step} className="flex items-center gap-4">
                                    <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${step.is_complete ? "bg-green-500" : "bg-secondary"
                                        }`}>
                                        {step.is_complete ? (
                                            <Check className="w-4 h-4 text-foreground" />
                                        ) : (
                                            <span className="text-xs font-bold text-muted-foreground">{idx + 1}</span>
                                        )}
                                    </div>
                                    <div className="flex-1">
                                        <p className={`font-medium ${step.is_complete ? "text-foreground" : "text-muted-foreground"}`}>
                                            {step.label}
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {step.is_complete
                                                ? (step.awaiting_review && !isApproved ? "Submitted - awaiting review" : "Completed")
                                                : "Pending"}
                                        </p>
                                    </div>
                                    {!isSubmitted && !isApproved && (!step.is_complete || isRejected || needsResubmission) && step.step !== 'face_verification' && (
                                        <Link
                                            to={step.step === 'personal_info' ? '/dashboard/kyc/personal-info' : '/dashboard/kyc/id-upload'}
                                            className="text-sm text-foreground hover:underline"
                                        >
                                            {step.is_complete ? "Update" : "Start"}
                                        </Link>
                                    )}
                                    {!isSubmitted && !isApproved && (!step.is_complete || isRejected || needsResubmission) && step.step === 'face_verification' && (
                                        <Link
                                            to="/dashboard/kyc/face-verification"
                                            className="text-sm text-foreground hover:underline"
                                        >
                                            {step.is_complete ? "Update" : "Start"}
                                        </Link>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {error && (
                        <div className="mb-6 p-3 bg-red-500/10 text-loss rounded-lg text-sm">
                            {error}
                        </div>
                    )}

                    {/* Actions */}
                    {isApproved ? (
                        <Link
                            to="/dashboard"
                            className="w-full py-4 bg-primary text-white font-semibold rounded-xl hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                        >
                            Return to Dashboard
                            <ArrowRight className="w-5 h-5" />
                        </Link>
                    ) : can_submit && !isSubmitted ? (
                        <button
                            onClick={handleSubmitForReview}
                            disabled={isSubmitting}
                            className={`w-full py-4 bg-primary text-white font-semibold rounded-xl hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 ${isSubmitting ? 'opacity-70' : ''}`}
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    Submitting...
                                </>
                            ) : (
                                <>
                                    {isRejected || needsResubmission ? "Submit Again for Review" : "Submit for Review"}
                                    <ArrowRight className="w-5 h-5" />
                                </>
                            )}
                        </button>
                    ) : null}

                    {isSubmitted && !isApproved && (
                        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground mt-4 bg-blue-500/10 p-4 rounded-xl">
                            <Mail className="w-5 h-5 text-link" />
                            <span>You'll receive an email when your verification is complete</span>
                        </div>
                    )}

                    {/* Help Link */}
                    <button className="mt-4 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mx-auto">
                        <HelpCircle className="w-4 h-4" />
                        Need help? Contact Support
                    </button>
                </div>
            </div>
        </div>
    );
}
