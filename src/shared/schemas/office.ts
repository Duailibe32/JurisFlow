import { z } from 'zod';
import { themeModeSchema } from './auth';

export const officeSettingsUpdateSchema = z.object({
  lawyerName: z.string().trim().min(3, 'Informe o nome do advogado.').max(120),
  oabNumber: z.string().trim().min(2, 'Informe o número da OAB.').max(30),
  oabUf: z
    .string()
    .trim()
    .length(2, 'UF inválida.')
    .transform((v) => v.toUpperCase()),
  officeName: z.string().trim().min(2, 'Informe o nome do escritório.').max(150),
  cpfCnpj: z.string().trim().max(20).default(''),
  address: z.string().trim().max(300).default(''),
  phone: z.string().trim().max(30).default(''),
  whatsapp: z.string().trim().max(30).default(''),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'E-mail inválido.')
    .default(''),
  docHeaderText: z.string().trim().max(500).default(''),
  docFooterText: z.string().trim().max(500).default(''),
  timezone: z.string().trim().min(3).max(60),
  clientCodeFormat: z.string().trim().min(3).max(40),
  backupRootPath: z.string().trim().min(3),
});

export type OfficeSettingsUpdate = z.infer<typeof officeSettingsUpdateSchema>;

export const legalAreaToggleSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export const legalAreaCreateSchema = z.object({
  name: z.string().trim().min(3, 'Informe o nome da área jurídica.').max(80),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Cor hexadecimal inválida.')
    .default('#263D57'),
});

export const appPreferencesUpdateSchema = z.object({
  theme: themeModeSchema,
  notificationsDefaultOffsets: z.array(z.string()).optional(),
  aiEnabled: z.boolean().optional(),
});

export const auditListQuerySchema = z.object({
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});
