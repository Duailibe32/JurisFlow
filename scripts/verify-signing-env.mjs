/**
 * Diagnóstico somente leitura das variáveis de ambiente para assinatura digital Authenticode no Windows.
 * Não gera certificados falsos nem altera arquivos do projeto.
 */

const pfxLink = process.env.CSC_LINK ?? '';
const pfxPass = process.env.CSC_KEY_PASSWORD ?? '';
const azureVars = [
  'AZURE_TENANT_ID',
  'AZURE_CLIENT_ID',
  'AZURE_CLIENT_SECRET',
  'AZURE_TRUSTED_SIGNING_ENDPOINT',
  'AZURE_TRUSTED_SIGNING_ACCOUNT',
  'AZURE_TRUSTED_SIGNING_CERT_PROFILE',
];

const hasPfx = Boolean(pfxLink && pfxPass);
const presentAzure = azureVars.filter((name) => Boolean(process.env[name]));
const hasFullAzure = presentAzure.length === azureVars.length;

console.log('=== JurisFlow — Diagnóstico de Assinatura Authenticode (Windows) ===');
if (hasPfx) {
  console.log('[OK] Certificado .pfx detectado via CSC_LINK + CSC_KEY_PASSWORD.');
  console.log('     O comando "npm run dist:win" assinará automaticamente o executável e o instalador NSIS.');
} else if (hasFullAzure) {
  console.log('[OK] Credenciais completas do Microsoft Azure Trusted Signing detectadas.');
  console.log('     Configure azureSignOptions ou signtool + TrustedSigning no pipeline de release.');
} else {
  console.log('[AVISO] Nenhum certificado comercial Authenticode ou Azure Trusted Signing completo configurado.');
  console.log('        Status PFX (.pfx OV/EV): CSC_LINK/CSC_KEY_PASSWORD ausentes.');
  console.log(
    `        Status Azure Trusted Signing: ${presentAzure.length}/${azureVars.length} variáveis definidas.`,
  );
  console.log('        Builds locais continuarão funcionando normalmente sem assinatura, porém o Windows Defender SmartScreen');
  console.log('        poderá exibir aviso em máquinas de terceiros até que um certificado válido seja utilizado.');
}
