# KNOWN_ISSUES.md — Riscos, Limitações e Ressalvas de Produção (`v1.2.0`)

## 1. Ressalvas Conhecidas na Liberação `v1.2.0`

| ID | Classificação | Descrição | Impacto | Mitigação Atual |
| :--- | :--- | :--- | :--- | :--- |
| `REL-001` | Distribuição Windows | **Ausência de Certificado Authenticode (OV/EV / Azure Trusted Signing)** | Microsoft Defender SmartScreen exibirá aviso de editor desconhecido em máquinas externas até aquisição de certificado | Guia completo + script `npm run verify:signing` + arquivo `release/SHA256SUMS.txt` para conferência |
| `REL-002` | Dev Tooling | **4 vulnerabilidades moderadas em `drizzle-kit` (devDependency)** | Relatadas exclusivamente em ferramentas CLI de desenvolvimento (`@esbuild-kit/*` → `esbuild <=0.24.2`); **não entram no `app.asar`** | `npm audit --omit=dev` confirma **0 vulnerabilidades** em produção |

## 2. Limitações Funcionais Conhecidas (Por Design)

1. **Alertas com Computador Desligado:** Lembretes nativos do Windows são locais e dependem do sistema ativo; notificações vencidas durante períodos desligados são recuperadas e sinalizadas na próxima abertura na Central de Notificações.
2. **Automação WhatsApp e Tribunais:** O JurisFlow nunca contorna CAPTCHA, autenticação ou certificados A1/A3. Consultas ao DataJud utilizam apenas a API pública oficial do CNJ com confirmação do usuário; WhatsApp abre apenas rascunho assistido (`wa.me`).
3. **Pastas Sincronizadas (OneDrive / Google Drive):** Banco SQLCipher ativo e cofre não devem ser apontados para diretórios sincronizados em tempo real para evitar bloqueios de arquivo. Padrão configurado em `%LOCALAPPDATA%\JurisFlowData\`.
4. **PDFs Puramente Escaneados sem Camada de Texto:** Na triagem em lote, PDFs com menos de 15 caracteres extraíveis (`pdfjs-dist`) são marcados automaticamente para revisão humana (imagens rasterizadas `.png`/`.jpg`/`.tif`/`.webp` passam diretamente pelo OCR offline PT-BR).
5. **Escopo Multiusuário Local:** O controle de 6 perfis RBAC (`admin`, `lawyer`, `intern`, `secretary`, `finance`, `viewer`) opera na estação Windows compartilhada (com DPAPI desativado automaticamente em modo multiusuário); sincronização em rede LAN permanece fora do escopo da série `v1.x`.
