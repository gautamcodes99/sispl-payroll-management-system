import { resolveEmployeeFullName } from './employee-name';

describe('Canonical employee name mapping', () => {
  it('prefers the canonical Full Name over legacy name component display', () => {
    expect(resolveEmployeeFullName({ fullName: 'Canonical Name', firstName: 'Legacy', lastName: 'Component' })).toBe('Canonical Name');
  });

  it('preserves existing employees whose entire name is in First Name', () => {
    expect(resolveEmployeeFullName({ firstName: 'Gautam Ramesh Kumar', lastName: '' })).toBe('Gautam Ramesh Kumar');
  });

  it('trims only component boundaries in legacy name fallback', () => {
    expect(resolveEmployeeFullName({ firstName: '  Gautam Ramesh  ', lastName: ' Kumar ' })).toBe('Gautam Ramesh Kumar');
  });

  it('leaves explicit name component values untouched', () => {
    const employee = { fullName: 'Gautam Kumar', firstName: 'Gautam', lastName: 'Kumar' };
    expect(resolveEmployeeFullName(employee)).toBe('Gautam Kumar');
    expect(employee.firstName).toBe('Gautam');
    expect(employee.lastName).toBe('Kumar');
  });

  it('handles missing components for backwards compatibility', () => {
    expect(resolveEmployeeFullName({ fullName: null, firstName: 'Rahul' })).toBe('Rahul');
    expect(resolveEmployeeFullName({})).toBe('');
  });
});
