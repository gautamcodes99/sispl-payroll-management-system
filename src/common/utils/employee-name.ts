type EmployeeNameSource = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
};

/** Use the Employee Master canonical name; fall back for legacy/test inputs. */
export function resolveEmployeeFullName(employee: EmployeeNameSource): string {
  return employee.fullName?.trim() ||
    [employee.firstName?.trim(), employee.lastName?.trim()].filter(Boolean).join(' ');
}
