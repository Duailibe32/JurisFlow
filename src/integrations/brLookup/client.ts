import { AppError } from '@shared/errors';
import { formatCep, formatCnpj, isValidCnpj, onlyDigits } from '@core/validators';
import type { CepLookupResultDto, CnpjLookupResultDto } from '@shared/schemas/legal';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 10_000;

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: FetchLike,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'JurisFlow-Desktop/1.2',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { status: response.status, data: null };
    }
    const json = (await response.json()) as unknown;
    return {
      status: response.status,
      data: json && typeof json === 'object' ? (json as Record<string, unknown>) : null,
    };
  } finally {
    clearTimeout(timer);
  }
}

function asStr(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function buildFormattedAddress(parts: Array<string | undefined>): string {
  return parts
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

export async function lookupBrazilianCep(
  rawCep: string,
  fetchImpl: FetchLike = fetch,
): Promise<CepLookupResultDto> {
  const digits = onlyDigits(rawCep);
  if (digits.length !== 8) {
    throw new AppError('VALIDATION_ERROR', 'Informe um CEP brasileiro válido com 8 dígitos.');
  }

  let sawNotFound = false;

  // Tentativa 1: BrasilAPI v2
  try {
    const res = await fetchJsonWithTimeout(`https://brasilapi.com.br/api/cep/v2/${digits}`, fetchImpl);
    if (res.status === 200 && res.data) {
      const street = asStr(res.data.street);
      const neighborhood = asStr(res.data.neighborhood);
      const city = asStr(res.data.city);
      const state = asStr(res.data.state).toUpperCase();
      const cityState = city && state ? `${city}/${state}` : city || state;
      return {
        cep: formatCep(digits),
        street,
        neighborhood,
        city,
        state,
        formattedAddress: buildFormattedAddress([street, neighborhood, cityState]),
        provider: 'BrasilAPI',
      };
    }
    if (res.status === 404 || res.status === 400) {
      sawNotFound = true;
    }
  } catch {
    // Tenta fallback ViaCEP
  }

  // Tentativa 2 (Fallback): ViaCEP
  try {
    const res = await fetchJsonWithTimeout(`https://viacep.com.br/ws/${digits}/json/`, fetchImpl);
    if (res.status === 200 && res.data) {
      if (res.data.erro === true || res.data.erro === 'true') {
        sawNotFound = true;
      } else {
        const street = asStr(res.data.logradouro);
        const neighborhood = asStr(res.data.bairro);
        const city = asStr(res.data.localidade);
        const state = asStr(res.data.uf).toUpperCase();
        const cityState = city && state ? `${city}/${state}` : city || state;
        return {
          cep: formatCep(digits),
          street,
          neighborhood,
          city,
          state,
          formattedAddress: buildFormattedAddress([street, neighborhood, cityState]),
          provider: 'ViaCEP',
        };
      }
    } else if (res.status === 404 || res.status === 400) {
      sawNotFound = true;
    }
  } catch {
    // Tratado abaixo
  }

  if (sawNotFound) {
    throw new AppError('NOT_FOUND', `CEP ${formatCep(digits)} não encontrado nas bases públicas.`);
  }

  throw new AppError(
    'INTERNAL_ERROR',
    'Não foi possível consultar o CEP no momento. Verifique sua conexão ou preencha o endereço manualmente.',
  );
}

export async function lookupBrazilianCnpj(
  rawCnpj: string,
  fetchImpl: FetchLike = fetch,
): Promise<CnpjLookupResultDto> {
  const digits = onlyDigits(rawCnpj);
  if (!isValidCnpj(digits)) {
    throw new AppError('VALIDATION_ERROR', 'CNPJ inválido. Confira os 14 dígitos informados.');
  }

  let sawNotFound = false;

  // Tentativa 1: BrasilAPI CNPJ
  try {
    const res = await fetchJsonWithTimeout(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, fetchImpl);
    if (res.status === 200 && res.data) {
      const legalName = asStr(res.data.razao_social);
      const tradeName = asStr(res.data.nome_fantasia);
      const registrationStatus = asStr(res.data.descricao_situacao_cadastral);
      const mainActivity = asStr(res.data.cnae_fiscal_descricao);
      const cepRaw = onlyDigits(asStr(res.data.cep));
      const cep = cepRaw.length === 8 ? formatCep(cepRaw) : '';

      const streetType = asStr(res.data.descricao_tipo_de_logradouro);
      const streetName = asStr(res.data.logradouro);
      const fullStreet = [streetType, streetName].filter(Boolean).join(' ');
      const numberPart = asStr(res.data.numero);
      const compPart = asStr(res.data.complemento);
      const neighborhood = asStr(res.data.bairro);
      const city = asStr(res.data.municipio);
      const uf = asStr(res.data.uf).toUpperCase();
      const cityUf = city && uf ? `${city}/${uf}` : city || uf;

      const phone = asStr(res.data.ddd_telefone_1) || asStr(res.data.ddd_telefone_2);
      const email = asStr(res.data.email).toLowerCase();

      let legalRepresentative = '';
      if (Array.isArray(res.data.qsa) && res.data.qsa.length > 0) {
        const firstPartner = res.data.qsa[0] as Record<string, unknown> | undefined;
        legalRepresentative = asStr(firstPartner?.nome_socio);
      }

      return {
        cnpj: formatCnpj(digits),
        legalName,
        tradeName,
        registrationStatus,
        mainActivity,
        cep,
        formattedAddress: buildFormattedAddress([
          fullStreet && numberPart ? `${fullStreet}, ${numberPart}` : fullStreet,
          compPart,
          neighborhood,
          cityUf,
        ]),
        phone,
        email,
        legalRepresentative,
        provider: 'BrasilAPI',
      };
    }
    if (res.status === 404) {
      sawNotFound = true;
    }
  } catch {
    // Tenta fallback ReceitaWS
  }

  // Tentativa 2 (Fallback): ReceitaWS
  try {
    const res = await fetchJsonWithTimeout(`https://receitaws.com.br/v1/cnpj/${digits}`, fetchImpl);
    if (res.status === 200 && res.data) {
      const apiStatus = asStr(res.data.status).toUpperCase();
      if (apiStatus === 'ERROR') {
        const msg = asStr(res.data.message).toLowerCase();
        if (msg.includes('invalido') || msg.includes('não encontrado') || msg.includes('nao encontrado')) {
          sawNotFound = true;
        }
      } else {
        const legalName = asStr(res.data.nome);
        const tradeName = asStr(res.data.fantasia);
        const registrationStatus = asStr(res.data.situacao);
        let mainActivity = '';
        if (Array.isArray(res.data.atividade_principal) && res.data.atividade_principal.length > 0) {
          const firstAct = res.data.atividade_principal[0] as Record<string, unknown> | undefined;
          mainActivity = asStr(firstAct?.text);
        }
        const cepRaw = onlyDigits(asStr(res.data.cep));
        const cep = cepRaw.length === 8 ? formatCep(cepRaw) : '';
        const logradouro = asStr(res.data.logradouro);
        const numero = asStr(res.data.numero);
        const complemento = asStr(res.data.complemento);
        const bairro = asStr(res.data.bairro);
        const municipio = asStr(res.data.municipio);
        const uf = asStr(res.data.uf).toUpperCase();
        const cityUf = municipio && uf ? `${municipio}/${uf}` : municipio || uf;

        let legalRepresentative = '';
        if (Array.isArray(res.data.qsa) && res.data.qsa.length > 0) {
          const firstPartner = res.data.qsa[0] as Record<string, unknown> | undefined;
          legalRepresentative = asStr(firstPartner?.nome);
        }

        return {
          cnpj: formatCnpj(digits),
          legalName,
          tradeName,
          registrationStatus,
          mainActivity,
          cep,
          formattedAddress: buildFormattedAddress([
            logradouro && numero ? `${logradouro}, ${numero}` : logradouro,
            complemento,
            bairro,
            cityUf,
          ]),
          phone: asStr(res.data.telefone),
          email: asStr(res.data.email).toLowerCase(),
          legalRepresentative,
          provider: 'ReceitaWS',
        };
      }
    } else if (res.status === 404) {
      sawNotFound = true;
    }
  } catch {
    // Tratado abaixo
  }

  if (sawNotFound) {
    throw new AppError(
      'NOT_FOUND',
      `CNPJ ${formatCnpj(digits)} não encontrado na base pública da Receita Federal.`,
    );
  }

  throw new AppError(
    'INTERNAL_ERROR',
    'Não foi possível consultar o CNPJ no momento. Verifique sua conexão ou preencha os dados manualmente.',
  );
}
