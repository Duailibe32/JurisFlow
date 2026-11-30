# SECURITY.md — Arquitetura de Segurança do JurisFlow

## 1. Modelo de Ameaças (Threat Model)

| Ameaça | Impacto | Mitigação Arquitetural |
| :--- | :--- | :--- |
| Acesso físico/local não autorizado ao PC | Vazamento de dados de clientes e documentos | Senha mestre (`scrypt`), criptografia em repouso (SQLCipher + AES-256-GCM), bloqueio automático por inatividade limpando DEK da memória |
| XSS / comprometimento do Renderer | Execução arbitrária de código ou leitura de disco | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP estrita sem `eval`/scripts remotos, IPC validado |
| Path Traversal / Zip-Slip | Sobrescrita ou leitura fora do cofre | `PathGuard` normalizando e validando prefixo canônico em toda operação de arquivo ou extração ZIP |
| PDFs ou imagens malformados/maliciosos | Travamento da UI ou exploração de parser | Processamento isolado em Electron `UtilityProcess` com limites de tamanho, timeout e tratamento de exceções |
| Corrupção ou perda silenciosa de arquivos | Perda de provas jurídicas | Cofre imutável (originais nunca alterados), escrita atômica (temp + rename), hash SHA-256 e backups verificados |
| Perda de senha ou troca de computador | Inacessibilidade permanente ao cofre | **Kit de Recuperação Offline** gerado no setup para desempacotar a DEK sem depender de servidor |
| Prompt Injection em documentos (Fase 8) | Vazamento ou alteração de comportamento da IA | Documentos delimitados como dados não confiáveis; IA sem acesso a ferramentas/disco; zero envio automático |
| Adulteração silenciosa de histórico | Perda de rastreabilidade | `audit_logs` com encadeamento criptográfico (`prev_hash` + `entry_hash` SHA-256) |

---

## 2. Especificação Criptográfica

- **Proibição absoluta:** nenhum algoritmo criptográfico próprio. Utilizar exclusivamente `node:crypto` (OpenSSL), `safeStorage` (Electron/Windows DPAPI) e bibliotecas auditadas (`better-sqlite3-multiple-ciphers`).
- **Derivação de Senha (KEK):** `crypto.scrypt` com salt aleatório de 16 bytes por usuário (`N=16384, r=8, p=1` ou superior calibrado para ~100–250 ms no hardware local) + comparação em tempo constante (`crypto.timingSafeEqual`).
- **Chave Mestra de Dados (DEK):** chave aleatória de 256 bits (`crypto.randomBytes(32)`) gerada na criação do cofre.
  - A DEK cifra os arquivos do cofre via **AES-256-GCM** (IV único de 96 bits por arquivo + tag de autenticação de 128 bits).
  - A DEK também alimenta a chave do banco SQLCipher (quando ativo).
  - A DEK é armazenada cifrada (wrapped) pela KEK da senha do usuário e, separadamente, pela chave do **Kit de Recuperação Offline**.
  - Opcionalmente, se o usuário habilitar "Desbloqueio Rápido Windows", uma cópia local protegida via Electron `safeStorage` (Windows DPAPI vinculado ao usuário do Windows) auxilia o desbloqueio.
- **Segredos de API (Fase 8+):** chaves de provedores externos (Gemini, OpenAI, Claude) jamais são gravadas em texto puro ou `.env` de produção; utilizam `safeStorage` / cifragem autenticada com a DEK.

---

## 3. Hardening Electron & IPC

1. `webPreferences`:
   - `contextIsolation: true`
   - `nodeIntegration: false`
   - `sandbox: true`
   - `webSecurity: true`
   - `allowRunningInsecureContent: false`
2. Bloqueio de `will-navigate` e `setWindowOpenHandler`: navegação externa não é aberta dentro do Electron; links oficiais externos só abrem no navegador padrão do Windows após validação de protocolo (`https:` apenas) e ação explícita do usuário.
3. `session.defaultSession.setPermissionRequestHandler` negando permissões não solicitadas (permitindo microfone apenas quando o usuário iniciar gravação explícita na Fase 6).
4. Validação Zod obrigatória em 100% dos handlers IPC e checagem de permissão RBAC no Main Process (`src/security/rbac.ts`), garantindo que futuras funções (`admin`, `lawyer`, `intern`, `secretary`, `finance`, `viewer`) sejam aplicadas no backend, não apenas escondendo botões na UI.

---

## 4. Proteção Documental e Sanitização de Logs

- **Validação de Arquivos na Importação:** verificação conjunta de extensão, assinatura binária (magic bytes) e teto configurável de tamanho (padrão 100 MB por arquivo avulso, ajustável).
- **Prevenção de Sobrescrita:** arquivos no cofre usam UUID único; exportações para o Windows detectam conflito de nome e criam sufixo incremental ou pedem confirmação explícita.
- **Logs Técnicos:** redigem automaticamente CPF, RG, texto OCR e segredos antes de gravar em arquivo de log local.
- **Higiene de Dependências:** execução periódica de `npm audit` a partir da Fase 1 e revisão de bibliotecas antes da adoção.
