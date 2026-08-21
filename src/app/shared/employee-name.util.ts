/**
 * Turning the identifiers the API stores into the names people expect to read.
 *
 * `AssignedBy` / `ReturnedBy` hold whoever was signed in, which the app sends as their
 * UserId, so a history note saved before that was resolved server-side reads
 * "Assigned by 30002". These helpers look the UserId up in the employee list the screen
 * already has loaded and show the full name instead.
 */

/** Something with a UserId and a FullName - any of the employee shapes in the app. */
export interface NamedEmployee {
  UserId?: string | null;
  FullName?: string | null;
  Email?: string | null;
}

/** Lower-cased UserId / email -> full name, for the lookups below. */
function nameLookup(employees: readonly NamedEmployee[]): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const employee of employees) {
    const fullName = (employee?.FullName || '').toString().trim();
    if (!fullName) {
      continue;
    }
    for (const key of [employee.UserId, employee.Email]) {
      const normalized = (key || '').toString().trim().toLowerCase();
      if (normalized) {
        lookup.set(normalized, fullName);
      }
    }
  }
  return lookup;
}

/** The employee's full name, or the identifier itself when nobody matches it. */
export function employeeDisplayName(actor: string | null | undefined, employees: readonly NamedEmployee[]): string {
  const value = (actor || '').toString().trim();
  if (!value) {
    return '';
  }
  return nameLookup(employees).get(value.toLowerCase()) || value;
}

/** The actors a history note names, as written by the API. */
const ACTOR_IN_NOTES = /\b(assigned|returned|reported|resolved|received)\s+by\s+([^\s,;()]+)/gi;

/**
 * A history note with any employee identifier it names swapped for the full name.
 * Text that names nobody the employee list knows is returned untouched.
 */
export function resolveNoteActors(notes: string | null | undefined, employees: readonly NamedEmployee[]): string {
  const text = (notes || '').toString();
  if (!text.trim()) {
    return text;
  }
  const lookup = nameLookup(employees);
  return text.replace(ACTOR_IN_NOTES, (match, action: string, actor: string) => {
    const fullName = lookup.get(actor.trim().toLowerCase());
    return fullName ? `${action} by ${fullName}` : match;
  });
}
