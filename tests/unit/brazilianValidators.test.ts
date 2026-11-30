import { describe, expect, it } from 'vitest';
import {
  formatCentsToBrl,
  formatCep,
  formatCnj,
  formatCpfOrCnpj,
  isValidCnpj,
  isValidCpf,
  parseBrlToCents,
  validateCnjNumber,
} from '@core/validators';

describe('Validadores e Formatadores Jurídicos Brasileiros', () => {
  it('valida CPF e CNPJ corretamente (rejeitando dígitos repetidos)', () => {
    expect(isValidCpf('111.444.777-35')).toBe(true);
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('111.444.777-30')).toBe(false);

    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('00.000.000/0000-00')).toBe(false);
    expect(isValidCnpj('11.222.333/0001-80')).toBe(false);
  });

  it('formata CPF, CNPJ, CEP e número CNJ', () => {
    expect(formatCpfOrCnpj('11144477735')).toBe('111.444.777-35');
    expect(formatCpfOrCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatCep('65010000')).toBe('65010-000');
    expect(formatCnj('00008323520184013700')).toBe('0000832-35.2018.4.01.3700');
  });

  it('valida formato CNJ e converte moeda BRL em centavos inteiros', () => {
    const cnj = validateCnjNumber('00008323520184013700');
    expect(cnj.validFormat).toBe(true);
    expect(cnj.normalized).toBe('0000832-35.2018.4.01.3700');

    expect(validateCnjNumber('12345').validFormat).toBe(false);

    expect(parseBrlToCents('R$ 15.250,90')).toBe(1525090);
    expect(parseBrlToCents('1000.50')).toBe(100050);
    expect(parseBrlToCents('abc')).toBeNull();
    expect(formatCentsToBrl(1525090)).toContain('15.250,90');
  });
});
