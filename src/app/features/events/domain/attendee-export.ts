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

/**
 * Opciones válidas de `survey:how_did_you_learn_about_this_event_1` en Bevy (campo obligatorio).
 */
export function mapBevyDiscoverySource(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (!value) return 'Social media';
  if (value.includes('meetup')) return 'Meetup.com';
  if (
    value.includes('amigo') ||
    value.includes('colega') ||
    value.includes('invit') ||
    value.includes('friend') ||
    value.includes('peer') ||
    value.includes('recomend')
  ) {
    return 'Recommended by a friend or peer';
  }
  if (value.includes('comunidad') || value.includes('notific') || value.includes('community')) {
    return 'Notified by this community';
  }
  if (
    value.includes('red') ||
    value.includes('social') ||
    value.includes('anuncio') ||
    value.includes('facebook') ||
    value.includes('instagram') ||
    value.includes('whatsapp')
  ) {
    return 'Social media';
  }
  if (
    value.includes('universidad') ||
    value.includes('centro de estudiantes') ||
    value.includes('sociedad') ||
    value.includes('otro') ||
    value.includes('other')
  ) {
    return 'Other';
  }
  return 'Social media';
}

/**
 * Opciones válidas de `survey:level_of_developer_experience_1` en Bevy.
 * Traduce los niveles del formulario local a las opciones cerradas que acepta Bevy.
 */
export function mapBevyExperienceLevel(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (!value) return '';
  if (value.includes('not a developer') || value.includes('no soy desarrollador')) {
    return 'Not a developer';
  }
  if (
    value.includes('up to 1 year') ||
    value.includes('hasta 1') ||
    value.includes('principiante') ||
    value.includes('estudiante') ||
    value.includes('recien aprendiendo') ||
    value.includes('recién aprendiendo')
  ) {
    return 'Up to 1 year';
  }
  if (value.includes('1-2') || value.includes('junior')) {
    return '1-2 years';
  }
  if (value.includes('3-5') || value.includes('mid') || value.includes('intermedio')) {
    return '3-5 years';
  }
  if (value.includes('6-10') || value.includes('senior') || value.includes('avanzado')) {
    return '6-10 years';
  }
  if (value.includes('10+') || value.includes('experto')) {
    return '10+ years';
  }
  return '';
}

/**
 * Opciones válidas de `survey:how_familiar_are_you_with_google_developer_tools` en Bevy (campo obligatorio).
 * Si el formulario no tiene esa pregunta, infiere una opción válida a partir del nivel de experiencia.
 */
export function mapBevyGoogleToolsFamiliarity(rawFamiliarity: string, rawExperience = ''): string {
  const value = rawFamiliarity.trim().toLowerCase();
  if (value.startsWith('1') || value.includes('novice') || value.includes('novato')) {
    return '1 - Novice';
  }
  if (value.startsWith('2') || value.includes('fundamental') || value.includes('básico')) {
    return '2 - Fundamental';
  }
  if (value.startsWith('3') || value.includes('intermediate') || value.includes('intermedio')) {
    return '3 - Intermediate';
  }
  if (value.startsWith('4') || value.includes('advanced') || value.includes('avanzado')) {
    return '4 - Advanced';
  }
  if (value.startsWith('5') || value.includes('expert') || value.includes('experto')) {
    return '5 - Expert';
  }

  const mappedExp = mapBevyExperienceLevel(rawExperience);
  switch (mappedExp) {
    case 'Not a developer':
    case 'Up to 1 year':
      return '1 - Novice';
    case '1-2 years':
      return '2 - Fundamental';
    case '3-5 years':
      return '3 - Intermediate';
    case '6-10 years':
      return '4 - Advanced';
    case '10+ years':
      return '5 - Expert';
    default:
      return '2 - Fundamental';
  }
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
  const rows = attendees.map((a) => {
    const rawExperience = pickResponse(a.customResponses, SURVEY_EXPERIENCE_KEYS);
    const rawDiscovery = pickResponse(a.customResponses, SURVEY_DISCOVERY_KEYS);
    const rawFamiliarity = pickResponse(a.customResponses, SURVEY_GOOGLE_TOOLS_KEYS);

    return [
      a.firstName,
      a.lastName,
      a.email,
      a.checkedIn ? 'TRUE' : 'FALSE',
      pickResponse(a.customResponses, JOB_TITLE_KEYS),
      pickResponse(a.customResponses, COMPANY_KEYS),
      BEVY_DEFAULT_TICKET_TITLE,
      venue,
      mapBevyDiscoverySource(rawDiscovery),
      mapBevyExperienceLevel(rawExperience),
      mapBevyGoogleToolsFamiliarity(rawFamiliarity, rawExperience),
      pickResponse(a.customResponses, SURVEY_COMPANY_KEYS),
    ];
  });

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
