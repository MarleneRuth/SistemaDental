import type {
  AvailableDaysResponse,
  AvailableSlotsResponse,
  PublicClinicInfo,
  PublicTreatment,
} from '@sistema-dental/contracts';
import type { AvailabilityService } from '../availability/availability.service';
import type { ClinicService } from '../clinic/clinic.service';
import type { TreatmentsService } from '../treatments/treatments.service';

/** Datos ficticios para las pruebas unitarias del asistente (nunca datos reales). */
export const LIMPIEZA: PublicTreatment = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Limpieza',
  description: 'Limpieza dental profesional.',
};
export const EXODONCIA: PublicTreatment = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Exodoncia',
  description: null,
};
export const INACTIVE_ID = '33333333-3333-4333-8333-333333333333';
export const SLOT = '2026-12-18T12:45:00.000Z';
export const TODAY = new Date('2026-12-16T15:00:00.000Z');

export interface Fakes {
  treatments: TreatmentsService;
  availability: AvailabilityService;
  clinic: ClinicService;
  calls: string[];
  state: { treatments: PublicTreatment[]; slots: string[]; days: string[] };
}

/** Servicios falsos de solo lectura: registran qué se llamó. */
export function fakeServices(): Fakes {
  const calls: string[] = [];
  const state = {
    treatments: [LIMPIEZA, EXODONCIA],
    slots: [SLOT, '2026-12-18T13:30:00.000Z'],
    days: ['2026-12-18', '2026-12-19'],
  };
  const clinicInfo: PublicClinicInfo = {
    consultationPriceCents: 3000,
    depositCents: 1000,
    whatsappPhone: '+59170000000',
    address: 'Av. Ficticia 123',
    slogan: null,
    sloganHighlight: null,
    socials: { facebook: null, instagram: null, tiktok: null },
    images: { hero: null, logo: null, icon: null },
  };
  return {
    calls,
    state,
    treatments: {
      listPublic: async () => {
        calls.push('listPublic');
        return state.treatments;
      },
    } as unknown as TreatmentsService,
    availability: {
      listDays: async (from: string, to: string): Promise<AvailableDaysResponse> => {
        calls.push(`listDays ${from} ${to}`);
        return { from, to, days: state.days };
      },
      listSlots: async (date: string): Promise<AvailableSlotsResponse> => {
        calls.push(`listSlots ${date}`);
        return {
          date,
          slots: state.slots
            .filter((s) => s.startsWith(date))
            .map((s) => ({ startsAt: s, startsLocal: '08:45' })),
        };
      },
    } as unknown as AvailabilityService,
    clinic: {
      getPublicInfo: async () => {
        calls.push('getPublicInfo');
        return clinicInfo;
      },
    } as unknown as ClinicService,
  };
}
