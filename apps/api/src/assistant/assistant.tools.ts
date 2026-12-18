import {
  AVAILABILITY_DATE_PATTERN,
  CLINIC_TIME_ZONE,
  SLOT_MINUTES,
  BOOKING_HOLD_MINUTES,
  bookingPrefillHref,
  formatCentsAsBs,
  isIsoInstant,
  isUuid,
  todayInClinicTimeZone,
  type AssistantCard,
  type PublicTreatment,
} from '@sistema-dental/contracts';
import type { AvailabilityService } from '../availability/availability.service';
import type { ClinicService } from '../clinic/clinic.service';
import type { TreatmentsService } from '../treatments/treatments.service';
import type { LlmTool } from './llm/llm-provider';

/**
 * Herramientas del asistente (V-34, PROPUESTA). TODAS son de solo lectura y usan los mismos
 * servicios que el portal público: tratamientos activos, datos públicos del consultorio y franjas
 * libres. No hay herramienta para reservar, cancelar, reprogramar ni para ver pacientes, «Mis
 * consultas», pagos o historia clínica.
 *
 * Cada argumento que manda el modelo se trata como entrada no confiable y se valida aquí. Las
 * tarjetas y enlaces los arma el servidor con datos de la base; el modelo solo elige ids.
 */
export const TOOL = {
  treatments: 'listar_tratamientos',
  clinic: 'datos_consultorio',
  days: 'consultar_dias',
  slots: 'consultar_horarios',
  showTreatments: 'mostrar_tratamientos',
  showSlot: 'mostrar_horario',
} as const;

/** Días que se pueden consultar de una vez. */
export const MAX_DAYS_RANGE = 31;
/** Horarios que se devuelven por día, como máximo. */
export const MAX_SLOTS_PER_DAY = 24;
/** Tratamientos por llamada a `mostrar_tratamientos`. */
export const MAX_TREATMENT_CARDS = 3;

const DATE_SCHEMA = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };

export const ASSISTANT_TOOLS: LlmTool[] = [
  {
    name: TOOL.treatments,
    description:
      'Lista los tratamientos activos del consultorio (id, nombre y descripción). Úsala antes de hablar de cualquier tratamiento.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: TOOL.clinic,
    description:
      'Datos públicos del consultorio: precio de la consulta, anticipo para reservar, duración de la consulta, dirección y si hay WhatsApp.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: TOOL.days,
    description: `Días con horarios libres, desde mañana. Fechas AAAA-MM-DD; sin fechas busca las próximas dos semanas. Como máximo ${MAX_DAYS_RANGE} días por consulta.`,
    inputSchema: {
      type: 'object',
      properties: { desde: DATE_SCHEMA, hasta: DATE_SCHEMA },
      additionalProperties: false,
    },
  },
  {
    name: TOOL.slots,
    description:
      'Horarios libres de un día (AAAA-MM-DD). Cada horario trae `inicio` (úsalo tal cual en mostrar_horario) y `hora` local.',
    inputSchema: {
      type: 'object',
      properties: { fecha: DATE_SCHEMA },
      required: ['fecha'],
      additionalProperties: false,
    },
  },
  {
    name: TOOL.showTreatments,
    description: `Muestra al paciente hasta ${MAX_TREATMENT_CARDS} tratamientos como tarjetas con un botón para reservar. Usa ids de listar_tratamientos.`,
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: MAX_TREATMENT_CARDS,
        },
      },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: TOOL.showSlot,
    description:
      'Cuando el paciente eligió tratamiento y horario: muestra una tarjeta con el botón que abre la reserva con ambos ya elegidos. El servidor comprueba que sigan disponibles. No reserva nada.',
    inputSchema: {
      type: 'object',
      properties: {
        tratamientoId: { type: 'string' },
        inicio: { type: 'string', description: 'El valor `inicio` de consultar_horarios.' },
      },
      required: ['tratamientoId', 'inicio'],
      additionalProperties: false,
    },
  },
];

export interface ToolOutcome {
  content: unknown;
  error?: boolean;
  cards?: AssistantCard[];
}

const fail = (message: string): ToolOutcome => ({ content: { error: message }, error: true });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** true si el objeto solo trae las claves permitidas. */
function onlyKeys(input: Record<string, unknown>, allowed: string[]): boolean {
  return Object.keys(input).every((key) => allowed.includes(key));
}

function isRealDate(value: unknown): value is string {
  if (typeof value !== 'string' || !AVAILABILITY_DATE_PATTERN.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const DAY_FORMAT = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const INSTANT_FORMAT = new Intl.DateTimeFormat('es-BO', {
  timeZone: CLINIC_TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** «viernes 18 de diciembre» para una fecha `AAAA-MM-DD`. */
export function dayText(date: string): string {
  return DAY_FORMAT.format(new Date(`${date}T00:00:00Z`));
}

/** «viernes 18 de diciembre, 08:45» en hora de La Paz. */
export function instantText(iso: string): string {
  return INSTANT_FORMAT.format(new Date(iso));
}

export class AssistantToolbox {
  constructor(
    private readonly treatments: TreatmentsService,
    private readonly availability: AvailabilityService,
    private readonly clinic: ClinicService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Ejecuta una herramienta. Nunca lanza: un error vuelve al modelo como resultado con error. */
  async run(name: string, input: unknown): Promise<ToolOutcome> {
    if (!isRecord(input)) {
      return fail('Argumentos inválidos.');
    }
    try {
      switch (name) {
        case TOOL.treatments:
          return await this.listTreatments(input);
        case TOOL.clinic:
          return await this.clinicInfo(input);
        case TOOL.days:
          return await this.days(input);
        case TOOL.slots:
          return await this.slots(input);
        case TOOL.showTreatments:
          return await this.showTreatments(input);
        case TOOL.showSlot:
          return await this.showSlot(input);
        default:
          return fail('Esa herramienta no existe.');
      }
    } catch {
      return fail('No pude consultar eso ahora.');
    }
  }

  private async listTreatments(input: Record<string, unknown>): Promise<ToolOutcome> {
    if (!onlyKeys(input, [])) {
      return fail('Esta herramienta no recibe argumentos.');
    }
    const list = await this.treatments.listPublic();
    return {
      content: {
        tratamientos: list.map((t) => ({ id: t.id, nombre: t.name, descripcion: t.description })),
      },
    };
  }

  private async clinicInfo(input: Record<string, unknown>): Promise<ToolOutcome> {
    if (!onlyKeys(input, [])) {
      return fail('Esta herramienta no recibe argumentos.');
    }
    const info = await this.clinic.getPublicInfo();
    return {
      content: {
        precioConsultaBs: formatCentsAsBs(info.consultationPriceCents),
        anticipoBs: formatCentsAsBs(info.depositCents),
        duracionConsultaMinutos: SLOT_MINUTES,
        reservaApartadaMinutos: BOOKING_HOLD_MINUTES,
        direccion: info.address ?? null,
        tieneWhatsapp: Boolean(info.whatsappPhone),
      },
    };
  }

  private async days(input: Record<string, unknown>): Promise<ToolOutcome> {
    if (!onlyKeys(input, ['desde', 'hasta'])) {
      return fail('Solo se aceptan `desde` y `hasta`.');
    }
    const tomorrow = addDays(todayInClinicTimeZone(this.now()), 1);
    if (input.desde !== undefined && !isRealDate(input.desde)) {
      return fail('`desde` debe ser una fecha real AAAA-MM-DD.');
    }
    if (input.hasta !== undefined && !isRealDate(input.hasta)) {
      return fail('`hasta` debe ser una fecha real AAAA-MM-DD.');
    }
    let from = (input.desde as string | undefined) ?? tomorrow;
    if (from < tomorrow) {
      from = tomorrow;
    }
    const to = (input.hasta as string | undefined) ?? addDays(from, 13);
    if (to < from) {
      return fail('`hasta` debe ser posterior a `desde` (y desde mañana).');
    }
    if (daysBetween(from, to) + 1 > MAX_DAYS_RANGE) {
      return fail(`Consulta como máximo ${MAX_DAYS_RANGE} días a la vez.`);
    }
    const res = await this.availability.listDays(from, to);
    return {
      content: {
        desde: res.from,
        hasta: res.to,
        dias: res.days.map((fecha) => ({ fecha, texto: dayText(fecha) })),
      },
    };
  }

  private async slots(input: Record<string, unknown>): Promise<ToolOutcome> {
    if (!onlyKeys(input, ['fecha']) || !isRealDate(input.fecha)) {
      return fail('`fecha` debe ser una fecha real AAAA-MM-DD.');
    }
    const res = await this.availability.listSlots(input.fecha);
    return {
      content: {
        fecha: res.date,
        texto: dayText(res.date),
        horarios: res.slots
          .slice(0, MAX_SLOTS_PER_DAY)
          .map((s) => ({ inicio: s.startsAt, hora: s.startsLocal })),
      },
    };
  }

  private async activeTreatments(): Promise<Map<string, PublicTreatment>> {
    const list = await this.treatments.listPublic();
    return new Map(list.map((t) => [t.id.toLowerCase(), t]));
  }

  private async showTreatments(input: Record<string, unknown>): Promise<ToolOutcome> {
    const ids = input.ids;
    if (
      !onlyKeys(input, ['ids']) ||
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.length > MAX_TREATMENT_CARDS
    ) {
      return fail(`\`ids\` debe ser una lista de 1 a ${MAX_TREATMENT_CARDS} ids.`);
    }
    const active = await this.activeTreatments();
    const cards: AssistantCard[] = [];
    let unknown = 0;
    for (const id of new Set(ids)) {
      const treatment = isUuid(id) ? active.get(id.toLowerCase()) : undefined;
      if (!treatment) {
        unknown += 1;
        continue;
      }
      cards.push({
        kind: 'treatment',
        title: treatment.name,
        subtitle: null,
        text: treatment.description,
        actions: [{ label: 'Reservar este tratamiento', href: bookingPrefillHref(treatment.id) }],
      });
    }
    if (cards.length === 0) {
      return fail('Ninguno de esos ids es un tratamiento activo. Usa listar_tratamientos.');
    }
    return {
      content: {
        mostrados: cards.map((c) => c.title),
        ...(unknown > 0 ? { idsNoValidos: unknown } : {}),
      },
      cards,
    };
  }

  private async showSlot(input: Record<string, unknown>): Promise<ToolOutcome> {
    if (!onlyKeys(input, ['tratamientoId', 'inicio'])) {
      return fail('Solo se aceptan `tratamientoId` e `inicio`.');
    }
    const { tratamientoId, inicio } = input;
    if (!isUuid(tratamientoId)) {
      return fail('`tratamientoId` no es válido. Usa un id de listar_tratamientos.');
    }
    if (!isIsoInstant(inicio)) {
      return fail('`inicio` no es válido. Usa el valor exacto de consultar_horarios.');
    }
    const treatment = (await this.activeTreatments()).get(tratamientoId.toLowerCase());
    if (!treatment) {
      return fail('Ese tratamiento no está disponible.');
    }
    const date = todayInClinicTimeZone(new Date(inicio));
    const { slots } = await this.availability.listSlots(date);
    if (!slots.some((s) => s.startsAt === inicio)) {
      return fail('Ese horario ya no está libre. Consulta los horarios otra vez.');
    }
    const when = instantText(inicio);
    return {
      content: { mostrado: { tratamiento: treatment.name, horario: when } },
      cards: [
        {
          kind: 'slot',
          title: treatment.name,
          subtitle: when,
          text: `Consulta de ${SLOT_MINUTES} minutos. Al reservar completas tus datos y el horario queda apartado ${BOOKING_HOLD_MINUTES} minutos mientras pagas el anticipo.`,
          actions: [
            { label: 'Reservar este horario', href: bookingPrefillHref(treatment.id, inicio) },
          ],
        },
      ],
    };
  }
}
