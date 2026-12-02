import type Database from 'better-sqlite3-multiple-ciphers';
import {
  lookupBrazilianCep,
  lookupBrazilianCnpj,
  type FetchLike,
} from '@integrations/brLookup/client';
import type { AuditService } from '@services/auditService';
import type { CepLookupResultDto, CnpjLookupResultDto } from '@shared/schemas/legal';

export class BrLookupService {
  private readonly audit: AuditService;
  private readonly fetchImpl: FetchLike;

  public constructor(audit: AuditService, fetchImpl: FetchLike = fetch) {
    this.audit = audit;
    this.fetchImpl = fetchImpl;
  }

  public async lookupCep(
    sqlite: Database.Database,
    userId: string,
    cep: string,
  ): Promise<CepLookupResultDto> {
    const res = await lookupBrazilianCep(cep, this.fetchImpl);
    this.audit.append(sqlite, {
      userId,
      action: 'clients.lookup_cep',
      entityType: 'clients',
      entityId: null,
      summary: { cep: res.cep, state: res.state, provider: res.provider },
    });
    return res;
  }

  public async lookupCnpj(
    sqlite: Database.Database,
    userId: string,
    cnpj: string,
  ): Promise<CnpjLookupResultDto> {
    const res = await lookupBrazilianCnpj(cnpj, this.fetchImpl);
    this.audit.append(sqlite, {
      userId,
      action: 'clients.lookup_cnpj',
      entityType: 'clients',
      entityId: null,
      summary: {
        cnpjSuffix: res.cnpj.slice(-7),
        registrationStatus: res.registrationStatus,
        provider: res.provider,
      },
    });
    return res;
  }
}
