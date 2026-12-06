import { Check, Loader2 } from 'lucide-react';

interface PipelineStepperProps {
  activeStep: number;
}

const PIPELINE_STEPS = [
  {
    id: 1,
    title: '1. Scanning Visual',
    detail: 'Extracting text, totals, dates, and visual structure',
  },
  {
    id: 2,
    title: '2. Routing Intent',
    detail: 'Classifying document across the 4 work assembly lines',
  },
  {
    id: 3,
    title: '3. Forging Action Cards',
    detail: 'Building ready-to-fire email, calendar, CSV, and task payloads',
  },
];

export function PipelineStepper({ activeStep }: PipelineStepperProps) {
  return (
    <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F4F4F6]">
            Running OmniSnap Pipeline
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Inspecting visual input and preparing executable task payloads
          </p>
        </div>
        <Loader2 className="w-4 h-4 text-[#6366F1] animate-spin shrink-0" />
      </div>

      <div className="space-y-3">
        {PIPELINE_STEPS.map((step) => {
          const isComplete = activeStep > step.id;
          const isCurrent = activeStep === step.id;

          return (
            <div
              key={step.id}
              className={`flex items-start gap-3.5 p-3.5 rounded-xl border transition-colors ${
                isCurrent
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/10'
                  : isComplete
                  ? 'border-[#10B981]/30 bg-[#10B981]/8'
                  : 'border-[#27272A] bg-[#09090B]/60 opacity-55'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                  isComplete
                    ? 'bg-[#10B981]/20 border-[#10B981] text-[#10B981]'
                    : isCurrent
                    ? 'bg-[#6366F1]/20 border-[#6366F1] text-[#6366F1]'
                    : 'bg-[#18181D] border-[#27272A] text-[#A1A1AA]'
                }`}
              >
                {isComplete ? (
                  <Check className="w-3.5 h-3.5" />
                ) : isCurrent ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <span className="text-[11px] font-mono tabular-nums">
                    {step.id}
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div
                  className={`text-xs font-semibold ${
                    isComplete
                      ? 'text-[#10B981]'
                      : isCurrent
                      ? 'text-[#F4F4F6]'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  {step.title}
                </div>
                <div className="text-[11px] text-[#A1A1AA] mt-0.5 leading-relaxed">
                  {step.detail}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
