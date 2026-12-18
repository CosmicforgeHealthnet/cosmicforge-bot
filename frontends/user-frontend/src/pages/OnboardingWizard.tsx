import {isAxiosError} from "axios";
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useReducedMotion, motion, AnimatePresence } from 'framer-motion';
import { onboardingApi } from '../api/onboarding';
import { deploymentPrefillPath } from '../lib/deployment';

// Step Components
import { WelcomeStep } from '../components/onboarding/WelcomeStep';
import { ExperienceStep } from '../components/onboarding/ExperienceStep';
import { RiskToleranceStep } from '../components/onboarding/RiskToleranceStep';
import { StrategyStep } from '../components/onboarding/StrategyStep';
import { CapitalAllocationStep } from '../components/onboarding/CapitalAllocationStep';
import { SummaryStep } from '../components/onboarding/SummaryStep';

export default function OnboardingWizard() {
    const reduceMotion = useReducedMotion();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [completing,setCompleting]=useState(false);
    // A step the service refused is shown to the user, not only logged.
    const [stepError, setStepError] = useState<string | null>(null);

    // Fetch initial state
    const { data: onboardingState,isError:stateFailed,refetch, isLoading: isStateLoading } = useQuery({
        queryKey: ['onboardingState'],
        queryFn: onboardingApi.getState,
        retry: false,
    });

    const currentStep=isStateLoading?"loading":onboardingState?.current_step||"welcome";
    useEffect(()=>{
        if(onboardingState?.status==="completed"&&!completing)navigate("/dashboard",{replace:true});
    },[onboardingState?.status,navigate,completing]);

    // Mutation for submitting steps
    const submitStepMutation = useMutation({
        mutationFn: onboardingApi.submitStep,
        onMutate: () => setStepError(null),
        onSuccess: (data) => {
            // The service answers with the new state; current_step is the step to show next.
            queryClient.setQueryData(['onboardingState'], data);

        },
        onError: (error) => {
            const detail = isAxiosError(error)?error.response?.data?.detail:null;
            setStepError(typeof detail === 'string' && detail ? detail
                : error instanceof Error && error.message ? error.message : 'This step could not be saved. Please try again.');
        }
    });

    const handleStart = () => {
        submitStepMutation.mutate({ step: 'welcome', data: {} });
    };

    const handleNext = (stepName: string, data: Record<string,unknown>) => {
        submitStepMutation.mutate({ step: stepName, data });
    };

    // Finishing the wizard saves the answers and opens the deployment screen
    // pre-filled with them. Nothing is deployed here: the user reviews the
    // backend preview and confirms there.
    const handleComplete = async () => {
        if(completing)return;
        setCompleting(true);
        setStepError(null);
        try {
            const blueprint = await onboardingApi.complete();
            navigate(deploymentPrefillPath(blueprint.deployment_prefill ?? onboardingState?.deployment_prefill));
        } catch (e) {
            setCompleting(false);
            const detail = isAxiosError(e)?e.response?.data?.detail:null;
            setStepError(typeof detail === 'string' && detail ? detail : 'Setup could not be completed. Please try again.');
        }
    };

    // Render content based on currentStep
    const renderStep = () => {
        const commonProps = {
            isLoading: submitStepMutation.isPending
        };

        // Helper to get default value from state if available


        switch (currentStep) {
            case 'welcome':
                return <WelcomeStep onStart={handleStart} {...commonProps} />;
            case 'experience_level':
                return <ExperienceStep
                    onNext={(data) => handleNext('experience_level', data)}
                    defaultValue={onboardingState?.data?.experience_level}
                    {...commonProps}
                />;
            case 'risk_tolerance':
                return <RiskToleranceStep
                    onNext={(data) => handleNext('risk_tolerance', data)}
                    defaultValue={onboardingState?.data?.risk_tolerance}
                    {...commonProps}
                />;
            case 'strategy_preference':
                return <StrategyStep
                    onNext={(data) => handleNext('strategy_preference', data)}
                    defaultValue={onboardingState?.data?.strategy_preference}
                    {...commonProps}
                />;
            case 'capital_allocation':
                return <CapitalAllocationStep
                    onNext={(data) => handleNext('capital_allocation', data)}
                    defaultValue={{
                        capital_allocation: onboardingState?.data?.capital_allocation,
                        allocation_value: onboardingState?.data?.allocation_value,
                        allocation_type: onboardingState?.data?.allocation_type
                    }}
                    riskProfile={onboardingState?.data?.risk_tolerance}
                    {...commonProps}
                />;
            case 'summary':
                return <SummaryStep
                    onComplete={handleComplete}
                    isLoading={submitStepMutation.isPending||completing}
                    onboardingState={onboardingState}
                />;
            case 'loading':
                return <div className="flex items-center justify-center min-h-[60vh]"><div className="w-8 h-8 border-2 border-blue-500 rounded-full animate-spin border-t-transparent" /></div>;
            default:
                // Fallback for Loading or Unknown
                if (isStateLoading) return <div className="flex items-center justify-center min-h-[60vh]"><div className="w-8 h-8 border-2 border-blue-500 rounded-full animate-spin border-t-transparent" /></div>;
                return <div className="text-center text-loss">Unknown Step: {currentStep}</div>;
        }
    };

    if(stateFailed)return <button className="p-5" onClick={()=>refetch()}>Setup progress unavailable. Retry</button>;
    return (
        <div className="min-h-screen w-full bg-card text-foreground flex flex-col font-sans selection:bg-blue-500/30">
            {/* Header / Progress */}
            <div className="p-6 fixed top-0 left-0 w-full z-20 pointer-events-none">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground pointer-events-auto">
                    <span className="text-link">Setup</span>
                    <span>/</span>
                    <span className="capitalize text-muted-foreground">{currentStep.replace(/_/g, ' ')}</span>
                </div>
            </div>

            {/* Main Content Area */}
            <main className="flex-1 flex flex-col items-center justify-center relative overflow-hidden py-20 px-4">
                {/* Background Elements */}
                <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
                    <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[60%] bg-blue-600/10 rounded-full blur-[120px] opacity-60" />
                    <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[60%] bg-purple-600/10 rounded-full blur-[120px] opacity-60" />
                </div>

                <div className="relative z-10 w-full max-w-5xl">
                    {stepError && (
                        <div role="alert" className="mb-6 max-w-lg mx-auto p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-loss text-sm text-center">
                            {stepError}
                        </div>
                    )}
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={currentStep}
                            initial={reduceMotion ? false : { opacity: 0, x: 20, filter: 'blur(10px)' }}
                            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                            exit={reduceMotion ? undefined : { opacity: 0, x: -20, filter: 'blur(10px)' }}
                            transition={{ duration: 0.4, ease: "easeOut" }}
                        >
                            {renderStep()}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </main>
        </div>
    );
}
