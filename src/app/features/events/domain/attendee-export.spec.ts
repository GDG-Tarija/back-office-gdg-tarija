import { describe, expect, it } from 'vitest';

import {
  BEVY_EXPORT_HEADERS,
  bevyTicketVenue,
  buildAttendeeExport,
  buildBevyAttendeeExport,
  formatExportDate,
  toCsv,
} from './attendee-export';
import { Attendee } from './event.model';
import { FormField } from './form-field.model';

const attendee: Attendee = {
  id: 'r1',
  userId: null,
  email: 'ana@ejemplo.test',
  firstName: 'Ana',
  lastName: 'Pérez',
  avatarUrl: null,
  phone: '+59170000001',
  role: 'SPEAKER',
  status: 'CANCELLED',
  ticketName: 'General',
  ticketPrice: 10,
  phaseName: 'Normal',
  phasePrice: 10,
  couponId: null,
  couponCode: null,
  amountDue: 10,
  registeredAt: new Date(2026, 10, 5, 9, 7),
  customResponses: { talla: 'M', trae_laptop: true, vieja: '=cmd' },
  paymentProofUrl: null,
  checkedIn: false,
};

const fields: FormField[] = [
  { key: 'talla', label: 'Talla de polera', type: 'text', required: false },
  { key: 'trae_laptop', label: '¿Traes laptop?', type: 'checkbox', required: false },
];

describe('attendee-export', () => {
  it('usa encabezados en español y las etiquetas reales del formulario', () => {
    const { headers } = buildAttendeeExport([attendee], fields);
    expect(headers.slice(0, 3)).toEqual(['Nombre', 'Apellido', 'Correo']);
    expect(headers).toContain('Talla de polera');
    expect(headers).toContain('¿Traes laptop?');
    expect(headers.every((h) => !/_/.test(h))).toBe(true);
  });

  it('traduce rol, estado y booleanos y formatea fechas locales', () => {
    const { headers, rows } = buildAttendeeExport([attendee], fields);
    const row = Object.fromEntries(headers.map((h, i) => [h, rows[0][i]]));
    expect(row['Rol']).toBe('Expositor');
    expect(row['Estado']).toBe('Anulada');
    expect(row['Entrada']).toBe('General · Normal');
    expect(row['Fecha de inscripción']).toBe('05/11/2026 09:07');
    expect(row['¿Traes laptop?']).toBe('Sí');
  });

  it('conserva las respuestas que ya no están en el formulario', () => {
    const { headers } = buildAttendeeExport([attendee], fields);
    expect(headers).toContain('Vieja');
  });

  it('neutraliza fórmulas y escapa comas al armar el CSV', () => {
    const csv = toCsv({ headers: ['a', 'b'], rows: [['=1+1', 'uno, dos']] });
    expect(csv).toBe('a,b\n\'=1+1,"uno, dos"');
  });

  it.each([
    ['+1-1', "'+1-1"],
    ["-1+cmd|' /C calc'!A0", "'-1+cmd|' /C calc'!A0"],
    ['=HYPERLINK("http://x","y")', '"\'=HYPERLINK(""http://x"",""y"")"'],
    ['@SUM(1)', "'@SUM(1)"],
    ['\t=1', '"\'\t=1"'],
    ['\r=1', '"\'\r=1"'],
  ])('neutraliza el valor malicioso %j', (value, expected) => {
    expect(toCsv({ headers: ['a'], rows: [[value]] })).toBe(`a\n${expected}`);
  });

  it.each([
    ['+59170000001', '+59170000001'],
    ['-10', '-10'],
    ['10.50', '10.50'],
    ['10,50', '"10,50"'],
  ])('deja pasar el número puro %s', (value, expected) => {
    expect(toCsv({ headers: ['a'], rows: [[value]] })).toBe(`a\n${expected}`);
  });

  it('devuelve cadena vacía para fechas inválidas', () => {
    expect(formatExportDate(null)).toBe('');
    expect(formatExportDate(new Date('x'))).toBe('');
  });

  it('genera las columnas exactas de la plantilla de Bevy y mapea las respuestas conocidas', () => {
    const bevyAttendee: Attendee = {
      ...attendee,
      checkedIn: true,
      customResponses: {
        ocupacion: 'Desarrolladora',
        university_or_company: 'UAJMS',
        discovery_source: 'redes del GDG',
        experience_level: 'senior',
      },
    };
    const table = buildBevyAttendeeExport([bevyAttendee], 'PHYSICAL');
    expect(table.headers).toEqual([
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
    ]);
    expect(table.headers).toEqual(BEVY_EXPORT_HEADERS);
    expect(table.rows[0]).toEqual([
      'Ana',
      'Pérez',
      'ana@ejemplo.test',
      'TRUE',
      'Desarrolladora',
      'UAJMS',
      'General Admission',
      'In-person',
      'redes del GDG',
      'senior',
      '',
      'UAJMS',
    ]);
  });

  it('en formato Bevy usa Virtual para eventos virtuales y FALSE cuando no tiene check-in', () => {
    const table = buildBevyAttendeeExport([{ ...attendee, customResponses: null }], 'VIRTUAL');
    expect(table.rows[0]).toEqual([
      'Ana',
      'Pérez',
      'ana@ejemplo.test',
      'FALSE',
      '',
      '',
      'General Admission',
      'Virtual',
      '',
      '',
      '',
      '',
    ]);
    expect(bevyTicketVenue('VIRTUAL')).toBe('Virtual');
    expect(bevyTicketVenue('PHYSICAL')).toBe('In-person');
    expect(bevyTicketVenue('HYBRID')).toBe('In-person');
    expect(bevyTicketVenue(null)).toBe('In-person');
  });
});
