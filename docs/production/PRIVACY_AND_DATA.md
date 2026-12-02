# PRIVACY_AND_DATA.md — Privacidade, LGPD e Governança de Dados (`v1.2.0`)

## 1. Arquitetura Local-First e Minimização
- O JurisFlow opera integralmente offline no Windows do escritório, sem servidores centrais, sem nuvem proprietária e sem qualquer mecanismo de telemetria ou rastreamento.
- **Zero envio externo silencioso:** Nenhuma consulta externa (DataJud CNJ, BrasilAPI/ViaCEP/ReceitaWS, GitHub Releases, provedores de IA em nuvem ou rascunhos WhatsApp/E-mail) é disparada sem solicitação explícita e confirmação do usuário na interface.
- **Isolamento por Caso na IA:** Quando o módulo opcional de IA está habilitado, apenas o contexto autorizado do caso em tela e trechos RAG com citação `[Arquivo, p. X]` compõem o prompt, protegido contra Prompt Injection.

## 2. Tratamento de Dados Sensíveis e Auditoria Sanitizada
- **Sigilo de Chaves:** Chaves opcionais (`customApiKey` do DataJud e provedores de IA) são gravadas criptografadas (`enc:v1:...` via AES-256-GCM com DEK) e marcadas com `is_sensitive = 1`.
- **Sanitização de Logs (`audit_logs` e `DiagnosticLogger`):** Antes da gravação de trilha de auditoria ou log rotativo (`logs/jurisflow.log`), CPFs, CNPJs, tokens `Bearer`/`ApiKey`, hashes de senha e campos sensíveis são redigidos (`[REDACTED]`).
- **Exclusão Segura no Banco (`secure_delete = ON`):** SQLCipher sobrescreve páginas liberadas após exclusão de registros, reduzindo resquícios em disco no arquivo `.db`.
- **Preservação Documental:** Arquivos originais importados permanecem imutáveis; exportações e tarjas geram cópias verificadas sem alterar os originais do usuário.

## 3. Responsabilidade do Controlador (Escritório)
O software fornece criptografia forte local, controle de acesso RBAC (6 perfis), trilha encadeada auditável e retenção local. Nos termos da **LGPD (Lei nº 13.709/2018)**, cabe ao escritório controlador:
1. Proteger a estações Windows com senha/BitLocker e guardar o Kit de Recuperação Offline em local físico seguro.
2. Obter e registrar bases legais / consentimento para gravações opt-in de atendimento e envios ao cliente.
3. Exercer conferência humana obrigatória em prazos processuais e minutas antes do protocolo judicial.
