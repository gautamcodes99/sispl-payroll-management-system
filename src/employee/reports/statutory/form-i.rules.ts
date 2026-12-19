import { selectFinalizedHistoryRuns, type HistoryRun } from '../designation-history.rules';

type Rate = { toString(): string };
export type FormIPaySnapshot = {
  employeeId: number; siteId: number | null; designationId: number; designationName: string;
  monthlyBasic: Rate; monthlyDa: Rate; hraPercentage: Rate;
};
export type FormIRun = Omit<HistoryRun, 'snapshots'> & { snapshots: FormIPaySnapshot[] };
export type FormIMonthSnapshot = FormIPaySnapshot & { month: string; historicalSite: number | null };
export class FormIConflict extends Error {}

const ranks: Record<string, number> = { unskilled: 1, 'semi skilled': 2, skilled: 3, supervisor: 4, manager: 5 };
const categories: Record<string, string> = { unskilled: 'US', 'semi skilled': 'SS', skilled: 'S', supervisor: 'Supervisor', manager: 'Manager' };
function normalizeDesignation(value: string) { return value.trim().toLowerCase().replace(/[-\s]+/g, ' '); }
export function formICategory(value: string): string {
  return categories[normalizeDesignation(value)] ?? '';
}
export function splitFormIName(fullName: string) {
  const [name = '', ...surname] = fullName.trim().split(/\s+/);
  return { name, surname: surname.join(' ') };
}
function monthLabel(month: string) {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[Number(month.slice(5,7))-1]}-${month.slice(2,4)}`;
}
export function buildFormIPromotion(history: FormIMonthSnapshot[]): string {
  const sorted = [...history].sort((a,b) => a.month.localeCompare(b.month));
  let previous: number | undefined;
  const promotions: string[] = [];
  for (const current of sorted) {
    const rank = ranks[normalizeDesignation(current.designationName)];
    // An unknown designation has no approved rank: never infer a promotion.
    if (rank === undefined) { previous = undefined; promotions.length = 0; continue; }
    if (previous !== undefined && rank < previous) promotions.length = 0;
    if (previous !== undefined && rank > previous) promotions.push(`${current.designationName} ${monthLabel(current.month)}`);
    previous = rank;
  }
  return promotions.map((item,i) => `${i+1}. ${item}`).join('\n');
}
export function selectFormIEmployees(runs: FormIRun[], siteId: number, fromMonth: string, toMonth: string) {
  // Reuse the locked current-run and legacy precedence logic without changing it.
  const currentIds = new Set(selectFinalizedHistoryRuns(runs.map(run => ({ ...run, snapshots: [] }))).map(run => run.id));
  const current = runs.filter(run => currentIds.has(run.id));
  const selected = new Map<number, FormIMonthSnapshot>();
  for (const run of current) {
    const month = run.salaryMonth.toISOString().slice(0,7)+'-01';
    if (month < fromMonth || month > toMonth) continue;
    for (const snap of run.snapshots) {
      const historicalSite = run.siteId ?? snap.siteId;
      if (historicalSite !== siteId) continue;
      const previous = selected.get(snap.employeeId);
      if (!previous || month > previous.month) selected.set(snap.employeeId, { ...snap, month, historicalSite });
    }
  }
  const history = new Map<number, Map<string, FormIMonthSnapshot>>();
  for (const run of current) {
    const month = run.salaryMonth.toISOString().slice(0,7)+'-01';
    for (const snap of run.snapshots) {
      const latest = selected.get(snap.employeeId);
      if (!latest || month > latest.month) continue;
      const monthly = history.get(snap.employeeId) ?? new Map<string, FormIMonthSnapshot>();
      const previous = monthly.get(month);
      if (previous && (previous.designationId !== snap.designationId || previous.designationName !== snap.designationName)) {
        throw new FormIConflict(`Conflicting finalized designations for Employee ${snap.employeeId} in ${month.slice(0,7)}.`);
      }
      if (!previous) monthly.set(month, { ...snap, month, historicalSite: run.siteId ?? snap.siteId });
      history.set(snap.employeeId, monthly);
    }
  }
  return [...selected.values()].sort((a,b)=>a.employeeId-b.employeeId).map(latest => ({
    latest, promotion: buildFormIPromotion([...history.get(latest.employeeId)!.values()]),
  }));
}
