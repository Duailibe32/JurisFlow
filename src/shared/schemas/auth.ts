import { z } from 'zod';

export const themeModeSchema = z.enum(['light', 'dark', 'system']);
export type ThemeMode = z.infer<typeof themeModeSchema>;

export const roleCodeSchema = z.enum([
  'admin',
  'lawyer',
  'intern',
  'secretary',
  'finance',
  'viewer',
]);
export type RoleCode = z.infer<typeof roleCodeSchema>;

export const onboardingInputSchema = z.object({
  lawyerName: z
    .string()
    .trim()
    .min(3, 'Informe o nome completo do advogado.')
    .max(120, 'Nome muito longo.'),
  oabNumber: z
    .string()
    .trim()
    .min(2, 'Informe o número da OAB.')
    .max(30, 'Número da OAB inválido.'),
  oabUf: z
    .string()
    .trim()
    .length(2, 'Informe a UF da OAB com 2 letras.')
    .transform((v) => v.toUpperCase()),
  officeName: z
    .string()
    .trim()
    .min(2, 'Informe o nome do escritório.')
    .max(150, 'Nome do escritório muito longo.'),
  cpfCnpj: z.string().trim().max(20).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  whatsapp: z.string().trim().max(30).optional().default(''),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'E-mail inválido.')
    .optional()
    .default(''),
  address: z.string().trim().max(300).optional().default(''),
  docHeaderText: z.string().trim().max(500).optional().default(''),
  docFooterText: z.string().trim().max(500).optional().default(''),
  timezone: z.string().trim().min(3).max(60).default('America/Sao_Paulo'),
  clientCodeFormat: z.string().trim().min(3).max(40).default('CLI-0001'),
  vaultRootPath: z.string().trim().min(3, 'Selecione a pasta local de dados.'),
  backupRootPath: z.string().trim().min(3, 'Selecione a pasta de backups.'),
  allowCloudSyncOverride: z.boolean().default(false),
  activeAreaCodes: z.array(z.string().min(1)).min(1, 'Selecione ao menos uma área jurídica.'),
  masterPassword: z
    .string()
    .min(8, 'A senha mestre deve ter no mínimo 8 caracteres.')
    .max(128, 'Senha muito longa.'),
  enableDpapiQuickUnlock: z.boolean().default(false),
  recoveryKey: z
    .string()
    .trim()
    .min(20, 'Kit de recuperação inválido.')
    .max(120, 'Kit de recuperação inválido.'),
  recoveryKeyConfirmed: z.literal(true, {
    error: 'Confirme que você guardou o Kit de Recuperação Offline em local seguro.',
  }),
  theme: themeModeSchema.default('system'),
  inactivityMinutes: z.number().int().min(1).max(240).default(15),
});

export type OnboardingInput = z.infer<typeof onboardingInputSchema>;

export const loginInputSchema = z.object({
  password: z.string().min(1, 'Informe a senha de acesso.'),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const recoverPasswordInputSchema = z.object({
  recoveryKey: z.string().trim().min(16, 'Informe a chave do Kit de Recuperação Offline.'),
  newPassword: z
    .string()
    .min(8, 'A nova senha deve ter no mínimo 8 caracteres.')
    .max(128, 'Senha muito longa.'),
});
export type RecoverPasswordInput = z.infer<typeof recoverPasswordInputSchema>;

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newPassword: z
    .string()
    .min(8, 'A nova senha deve ter no mínimo 8 caracteres.')
    .max(128, 'Senha muito longa.'),
});
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;

export const securitySettingsUpdateSchema = z.object({
  inactivityMinutes: z.number().int().min(1).max(240),
  enableDpapiQuickUnlock: z.boolean(),
});
export type SecuritySettingsUpdate = z.infer<typeof securitySettingsUpdateSchema>;
