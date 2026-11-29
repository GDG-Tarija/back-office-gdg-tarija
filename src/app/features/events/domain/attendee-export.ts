import { formatCustomResponseLabel } from './attendee-search';
import { attendeeRoleLabel } from './attendee-role';
import { entryLabel } from './attendee-payment';
import { Attendee } from './event.model';
import { FormField } from './form-field.model';
import { registrationStatusLabel } from './registration-status';

export interface ExportTable {
  headers: string[];
  rows: string[][];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "dd/MM/yyyy HH:mm" en hora local, como se ve en la tabla. */
export function formatExportDate(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatResponse(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value === true || value === 'true') return 'Sí';
  if (value === false || value === 'false') return 'No';
  if (Array.isArray(value)) return value.map(formatResponse).join(', ');
  return String(value);
}

function uniqueHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h) => {
    const count = (seen.get(h) ?? 0) + 1;
    seen.set(h, count);
    return count === 1 ? h : `${h} (${count})`;
  });
}

/**
 * Tabla de exportación en español. Las columnas de respuestas salen del formulario del evento
 * (etiquetas reales, en su orden); las claves que ya no están en el formulario van al final.
 */
export function buildAttendeeExport(
  attendees: readonly Attendee[],
  formFields: readonly FormField[],
): ExportTable {
  const fieldKeys = formFields.map((f) => f.key);
  const extraKeys = Array.from(
    new Set(attendees.flatMap((a) => Object.keys(a.customResponses ?? {}))),
  )
    .filter((k) => !fieldKeys.includes(k))
    .sort((a, b) => a.localeCompare(b));
  const responseColumns = [
    ...formFields.map((f) => ({ key: f.key, label: f.label })),
    ...extraKeys.map((key) => ({ key, label: formatCustomResponseLabel(key) })),
  ];

  const headers = uniqueHeaders([
    'Nombre',
    'Apellido',
    'Correo',
    'Celular',
    'Rol',
    'Estado',
    'Entrada',
    'Monto a pagar (Bs)',
    'Cupón',
    'Check-in',
    'Fecha de check-in',
    'Fecha de inscripción',
    'Comprobante',
    ...responseColumns.map((c) => c.label),
  ]);

  const rows = attendees.map((a) => [
    a.firstName,
    a.lastName,
    a.email,
    a.phone ?? '',
    attendeeRoleLabel(a.role),
    registrationStatusLabel(a.status),
    entryLabel(a),
    String(a.amountDue),
    a.couponCode ?? (a.couponId ? 'Sí' : ''),
    a.checkedIn ? 'Sí' : 'No',
    formatExportDate(a.checkedInAt),
    formatExportDate(a.registeredAt),
    a.paymentProofUrl ?? '',
    ...responseColumns.map((c) => formatResponse(a.customResponses?.[c.key])),
  ]);

  return { headers, rows };
}

/**
 * Columnas exactas exigidas por la plantilla `attendee_import_template` de Bevy.
 * Deben mantenerse en este orden y sin prefijo BOM para que el importador reconozca `first_name`.
 */
export const BEVY_EXPORT_HEADERS: readonly string[] = [
  'first_name',
  'last_name',
  'email',
  'checked_in',
  'job_title',
  'company',
  'ticket_title',
  'ticket_venue',
  'survey:how_did_you_learn_about_this_event_1',
  'survey:level_of_developer_experience_1',
  'survey:how_familiar_are_you_with_google_developer_tools',
  'survey:what_company_or_organization_are_you_a_part_of_if_any',
];

const BEVY_DEFAULT_TICKET_TITLE = 'General Admission';

const JOB_TITLE_KEYS: readonly string[] = [
  'job_title',
  'ocupacion',
  'occupation',
  'cargo',
  'puesto',
  'profesion',
];

const COMPANY_KEYS: readonly string[] = [
  'company',
  'university_or_company',
  'institucion',
  'empresa',
  'universidad',
  'universidad_o_empresa',
  'organization',
  'organizacion',
];

const SURVEY_DISCOVERY_KEYS: readonly string[] = [
  'survey:how_did_you_learn_about_this_event_1',
  'how_did_you_learn_about_this_event_1',
  'discovery_source',
  'como_te_enteraste',
  'medio_enteraste',
];

const SURVEY_EXPERIENCE_KEYS: readonly string[] = [
  'survey:level_of_developer_experience_1',
  'level_of_developer_experience_1',
  'experience_level',
  'nivel_experiencia',
  'nivel_de_experiencia',
];

const SURVEY_GOOGLE_TOOLS_KEYS: readonly string[] = [
  'survey:how_familiar_are_you_with_google_developer_tools',
  'how_familiar_are_you_with_google_developer_tools',
  'google_tools_familiarity',
  'familiaridad_herramientas_google',
  'herramientas_google',
];

const SURVEY_COMPANY_KEYS: readonly string[] = [
  'survey:what_company_or_organization_are_you_a_part_of_if_any',
  'what_company_or_organization_are_you_a_part_of_if_any',
  ...COMPANY_KEYS,
];

function pickResponse(
  responses: Record<string, unknown> | null | undefined,
  keys: readonly string[],
): string {
  if (!responses) return '';
  for (const key of keys) {
    const formatted = formatResponse(responses[key]).trim();
    if (formatted !== '') return formatted;
  }
  return '';
}

/** Traduce la modalidad del evento al valor esperado por `ticket_venue` en Bevy. */
export function bevyTicketVenue(locationType?: string | null): 'Virtual' | 'In-person' {
  return locationType?.trim().toUpperCase() === 'VIRTUAL' ? 'Virtual' : 'In-person';
}

/**
 * Tabla de exportación con el formato de la plantilla de importación de asistentes de Bevy.
 */
export function buildBevyAttendeeExport(
  attendees: readonly Attendee[],
  locationType?: string | null,
): ExportTable {
  const venue = bevyTicketVenue(locationType);
  const rows = attendees.map((a) => [
    a.firstName,
    a.lastName,
    a.email,
    a.checkedIn ? 'TRUE' : 'FALSE',
    pickResponse(a.customResponses, JOB_TITLE_KEYS),
    pickResponse(a.customResponses, COMPANY_KEYS),
    BEVY_DEFAULT_TICKET_TITLE,
    venue,
    pickResponse(a.customResponses, SURVEY_DISCOVERY_KEYS),
    pickResponse(a.customResponses, SURVEY_EXPERIENCE_KEYS),
    pickResponse(a.customResponses, SURVEY_GOOGLE_TOOLS_KEYS),
    pickResponse(a.customResponses, SURVEY_COMPANY_KEYS),
  ]);

  return { headers: [...BEVY_EXPORT_HEADERS], rows };
}

const FORMULA_START = /^[=+\-@\t\r]/;
/** Número completo (teléfono con +, monto con signo): Excel lo lee como dato, no como fórmula. */
const PURE_NUMBER = /^[+-]?\d+([.,]\d+)?$/;

/** Evita que Excel interprete texto del usuario como fórmula (=, +, -, @, TAB, CR). */
function escapeCsv(value: string): string {
  let str = value;
  if (FORMULA_START.test(str) && !PURE_NUMBER.test(str)) str = `'${str}`;
  str = str.replace(/"/g, '""');
  return /[",\n\r\t]/.test(str) ? `"${str}"` : str;
}

export function toCsv(table: ExportTable): string {
  return [table.headers, ...table.rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}
