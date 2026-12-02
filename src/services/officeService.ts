import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type { ThemeMode } from '@shared/schemas/auth';
import type {
  AppSettingsDto,
  LegalAreaDto,
  OfficeSettingsDto,
} from '@shared/schemas/ipc';
import type { OfficeSettingsUpdate } from '@shared/schemas/office';
import { assertPathInsideRoot, sanitizeWindowsFilename } from '@security/pathGuard';
import type { AuditService } from './auditService';
import type { BootstrapConfigStore } from './bootstrapConfig';

interface RawOfficeRow {
  id: string;
  lawyer_name: string;
  oab_number: string;
  oab_uf: string;
  office_name: string;
  cpf_cnpj: string;
  address_json: string;
  phone: string;
  whatsapp: string;
  email: string;
  logo_path: string | null;
  doc_header_text: string;
  doc_footer_text: string;
  timezone: string;
  client_code_format: string;
  vault_root_path: string;
  backup_root_path: string;
  updated_at: string;
}

interface RawAreaRow {
  id: string;
  code: string;
  name: string;
  folder_slug: string;
  color_hex: string;
  is_active: number;
  sort_order: number;
}

const IMAGE_MAGIC_SIGNATURES: Array<{ ext: string; bytes: number[] }> = [
  { ext: '.png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { ext: '.jpg', bytes: [0xff, 0xd8, 0xff] },
  { ext: '.webp', bytes: [0x52, 0x49, 0x46, 0x46] },
];

export class OfficeService {
  private readonly configStore: BootstrapConfigStore;
  private readonly audit: AuditService;

  public constructor(configStore: BootstrapConfigStore, audit: AuditService) {
    this.configStore = configStore;
    this.audit = audit;
  }

  public getOfficeSettings(sqlite: Database.Database): OfficeSettingsDto {
    const row = sqlite
      .prepare('SELECT * FROM office_settings WHERE id = ?')
      .get('default-office') as RawOfficeRow | undefined;

    if (!row) {
      throw new AppError('NOT_FOUND', 'Configurações do escritório não encontradas.');
    }

    let parsedAddress: string;
    try {
      const parsed: unknown = JSON.parse(row.address_json);
      parsedAddress = typeof parsed === 'string' ? parsed : '';
    } catch {
      parsedAddress = row.address_json;
    }

    return {
      id: row.id,
      lawyerName: row.lawyer_name,
      oabNumber: row.oab_number,
      oabUf: row.oab_uf,
      officeName: row.office_name,
      cpfCnpj: row.cpf_cnpj,
      address: parsedAddress,
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      logoPath: row.logo_path,
      docHeaderText: row.doc_header_text,
      docFooterText: row.doc_footer_text,
      timezone: row.timezone,
      clientCodeFormat: row.client_code_format,
      vaultRootPath: row.vault_root_path,
      backupRootPath: row.backup_root_path,
      updatedAt: row.updated_at,
    };
  }

  public updateOfficeSettings(
    sqlite: Database.Database,
    userId: string,
    input: OfficeSettingsUpdate,
  ): OfficeSettingsDto {
    const now = new Date().toISOString();
    const resolvedBackup = path.resolve(input.backupRootPath);
    fs.mkdirSync(resolvedBackup, { recursive: true });

    sqlite
      .prepare(
        `UPDATE office_settings
         SET lawyer_name = ?, oab_number = ?, oab_uf = ?, office_name = ?,
             cpf_cnpj = ?, address_json = ?, phone = ?, whatsapp = ?, email = ?,
             doc_header_text = ?, doc_footer_text = ?, timezone = ?,
             client_code_format = ?, backup_root_path = ?, updated_at = ?
         WHERE id = 'default-office'`,
      )
      .run(
        input.lawyerName,
        input.oabNumber,
        input.oabUf,
        input.officeName,
        input.cpfCnpj,
        JSON.stringify(input.address),
        input.phone,
        input.whatsapp,
        input.email,
        input.docHeaderText,
        input.docFooterText,
        input.timezone,
        input.clientCodeFormat,
        resolvedBackup,
        now,
      );

    const cfg = this.configStore.getConfig();
    this.configStore.saveConfig({
      ...cfg,
      backupRootPath: resolvedBackup,
    });

    if (cfg.vaultRootPath) {
      const envelope = this.configStore.getVaultEnvelope(cfg.vaultRootPath);
      if (envelope) {
        this.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
          ...envelope,
          fullName: input.lawyerName,
          oabDisplay: `${input.oabNumber}/${input.oabUf}`,
          updatedAt: now,
        });
      }
    }

    this.audit.append(sqlite, {
      userId,
      action: 'office.updated',
      entityType: 'office_settings',
      entityId: 'default-office',
      summary: { officeName: input.officeName },
    });

    return this.getOfficeSettings(sqlite);
  }

  public saveOfficeLogo(
    sqlite: Database.Database,
    userId: string,
    sourceFilePath: string,
  ): OfficeSettingsDto {
    if (!fs.existsSync(sourceFilePath)) {
      throw new AppError('NOT_FOUND', 'Arquivo de logotipo não encontrado.');
    }
    const stat = fs.statSync(sourceFilePath);
    if (stat.size > 5 * 1024 * 1024) {
      throw new AppError('VALIDATION_ERROR', 'O logotipo deve ter no máximo 5 MB.');
    }

    const buffer = fs.readFileSync(sourceFilePath);
    const matched = IMAGE_MAGIC_SIGNATURES.find((sig) => {
      if (!sig.bytes.every((b, idx) => buffer[idx] === b)) return false;
      if (sig.ext === '.webp') {
        return buffer.length >= 12 && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      }
      return true;
    });
    if (!matched) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Formato de imagem inválido. Utilize PNG, JPG ou WEBP válido.',
      );
    }

    const current = this.getOfficeSettings(sqlite);
    const assetsDir = path.join(current.vaultRootPath, 'vault', 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });

    const destPath = assertPathInsideRoot(assetsDir, `office-logo${matched.ext}`);
    const tmpPath = `${destPath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, destPath);

    const now = new Date().toISOString();
    sqlite
      .prepare('UPDATE office_settings SET logo_path = ?, updated_at = ? WHERE id = ?')
      .run(destPath, now, 'default-office');

    this.audit.append(sqlite, {
      userId,
      action: 'office.logo_updated',
      entityType: 'office_settings',
      entityId: 'default-office',
      summary: { extension: matched.ext, byteSize: stat.size },
    });

    return this.getOfficeSettings(sqlite);
  }

  public listLegalAreas(sqlite: Database.Database): LegalAreaDto[] {
    const rows = sqlite
      .prepare(
        `SELECT id, code, name, folder_slug, color_hex, is_active, sort_order
         FROM legal_areas
         ORDER BY sort_order ASC, name ASC`,
      )
      .all() as RawAreaRow[];

    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      folderSlug: r.folder_slug,
      colorHex: r.color_hex,
      isActive: r.is_active === 1,
      sortOrder: r.sort_order,
    }));
  }

  public toggleLegalArea(
    sqlite: Database.Database,
    userId: string,
    id: string,
    isActive: boolean,
  ): LegalAreaDto[] {
    const existing = sqlite
      .prepare('SELECT id, name FROM legal_areas WHERE id = ?')
      .get(id) as { id: string; name: string } | undefined;

    if (!existing) {
      throw new AppError('NOT_FOUND', 'Área jurídica não encontrada.');
    }

    sqlite
      .prepare('UPDATE legal_areas SET is_active = ? WHERE id = ?')
      .run(isActive ? 1 : 0, id);

    this.audit.append(sqlite, {
      userId,
      action: 'legal_area.toggled',
      entityType: 'legal_areas',
      entityId: id,
      summary: { name: existing.name, isActive },
    });

    return this.listLegalAreas(sqlite);
  }

  public createLegalArea(
    sqlite: Database.Database,
    userId: string,
    name: string,
    colorHex: string,
  ): LegalAreaDto[] {
    const slug = sanitizeWindowsFilename(name, 80);
    const code = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (!code) {
      throw new AppError('VALIDATION_ERROR', 'Nome de área jurídica inválido.');
    }

    const dup = sqlite
      .prepare('SELECT id FROM legal_areas WHERE code = ?')
      .get(code) as { id: string } | undefined;
    if (dup) {
      throw new AppError('CONFLICT', 'Já existe uma área jurídica com este nome.');
    }

    const maxSort = sqlite
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM legal_areas')
      .get() as { max_sort: number };

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO legal_areas (id, code, name, folder_slug, color_hex, icon, is_active, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, 'Scale', 1, ?, ?)`,
      )
      .run(id, code, name, slug, colorHex, maxSort.max_sort + 1, now);

    this.audit.append(sqlite, {
      userId,
      action: 'legal_area.created',
      entityType: 'legal_areas',
      entityId: id,
      summary: { name, code },
    });

    return this.listLegalAreas(sqlite);
  }

  public getAppSettings(sqlite: Database.Database): AppSettingsDto {
    const cfg = this.configStore.getConfig();
    const rows = sqlite
      .prepare('SELECT key, value_json FROM app_settings')
      .all() as Array<{ key: string; value_json: string }>;

    const map = new Map<string, unknown>();
    for (const r of rows) {
      try {
        map.set(r.key, JSON.parse(r.value_json));
      } catch {
        map.set(r.key, r.value_json);
      }
    }

    const offsets = map.get('notifications_default_offsets');
    return {
      theme: cfg.theme,
      inactivityMinutes: cfg.inactivityMinutes,
      dpapiEnabled: cfg.dpapiEnabled,
      aiEnabled: map.get('ai_enabled') === true,
      notificationsDefaultOffsets: Array.isArray(offsets)
        ? offsets.filter((x): x is string => typeof x === 'string')
        : ['30d', '15d', '7d', '5d', '3d', '2d', '1d', 'same_day'],
    };
  }

  public updateTheme(
    sqlite: Database.Database | null,
    userId: string | null,
    theme: ThemeMode,
  ): ThemeMode {
    const cfg = this.configStore.getConfig();
    this.configStore.saveConfig({ ...cfg, theme });

    if (sqlite && userId) {
      const now = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
           VALUES ('theme', ?, 0, ?, ?)`,
        )
        .run(JSON.stringify(theme), userId, now);

      this.audit.append(sqlite, {
        userId,
        action: 'settings.theme_updated',
        entityType: 'app_settings',
        entityId: 'theme',
        summary: { theme },
      });
    }

    return theme;
  }
}
