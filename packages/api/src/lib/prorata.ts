export interface ProrataResult {
  remainingDays: number;
  totalDays: number;
  creditCents: number;
  newPeriodChargeCents: number;
  netPayableCents: number;
  isUpgrade: boolean;
}

export function calculateProrataChange(params: {
  currentPriceCents: number;
  targetPriceCents: number;
  periodStart: Date;
  periodEnd: Date;
  now?: Date;
}): ProrataResult {
  const now = params.now ?? new Date();
  const totalMs = Math.max(1, params.periodEnd.getTime() - params.periodStart.getTime());
  const remainingMs = Math.max(0, params.periodEnd.getTime() - now.getTime());
  const ratio = Math.min(1, remainingMs / totalMs);

  const totalDays = Math.max(1, Math.round(totalMs / 86_400_000));
  const remainingDays = Math.max(0, Math.ceil(remainingMs / 86_400_000));

  const creditCents = Math.round(params.currentPriceCents * ratio);
  const newPeriodChargeCents = Math.round(params.targetPriceCents * ratio);
  const netPayableCents = newPeriodChargeCents - creditCents;

  return {
    remainingDays,
    totalDays,
    creditCents,
    newPeriodChargeCents,
    netPayableCents,
    isUpgrade: params.targetPriceCents >= params.currentPriceCents,
  };
}
