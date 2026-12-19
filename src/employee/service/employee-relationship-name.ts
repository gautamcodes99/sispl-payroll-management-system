type RelationshipFields = {
  gender?: string | null;
  maritalStatus?: string | null;
  fatherName?: string | null;
  husbandName?: string | null;
  wifeName?: string | null;
};

export function isMarriedMale(gender?: string | null, maritalStatus?: string | null): boolean {
  return gender?.trim().toUpperCase() === 'MALE' && maritalStatus?.trim().toUpperCase() === 'MARRIED';
}

/** Father's/Mother's/Spouse Name for new forms only. Never substitute a different relative when a mapped field is blank. */
export function getEmployeeRelationshipName(employee: RelationshipFields): string | null {
  const gender = employee.gender?.trim().toUpperCase();
  const status = employee.maritalStatus?.trim().toUpperCase();
  if (gender !== 'MALE' && gender !== 'FEMALE') return null;
  if (status === 'UNMARRIED') return employee.fatherName?.trim() || null;
  if (status === 'MARRIED') {
    return (gender === 'MALE' ? employee.wifeName : employee.husbandName)?.trim() || null;
  }
  return null;
}
