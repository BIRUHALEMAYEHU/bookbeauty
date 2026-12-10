/** Where she is in the two steps of booking. A real sequence, so it is shown as one. */
export function StepLine({ step, label, of }: { step: 1 | 2; label: string; of: string }) {
  return (
    <div className="space-y-2">
      <div className="flex gap-1.5" aria-hidden="true">
        <span className="h-1 flex-1 rounded-full bg-primary" />
        <span className={`h-1 flex-1 rounded-full ${step === 2 ? "bg-primary" : "bg-line"}`} />
      </div>
      <p className="text-sm">
        <span className="font-semibold">{label}</span>
        <span className="text-muted"> {of}</span>
      </p>
    </div>
  );
}
