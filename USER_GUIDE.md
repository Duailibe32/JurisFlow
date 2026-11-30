# USER_GUIDE.md — Manual do Usuário (Versão de Referência — Fase 0)

> [!NOTE]
> Este guia descreve o fluxo planejado do **JurisFlow — Intelligent Legal Workspace** na Fase 0. À medida que cada fase for entregue, telas reais, atalhos finais e observações práticas serão atualizados aqui.

---

## 1. Conceitos Fundamentais

O JurisFlow organiza o escritório seguindo a realidade jurídica em três níveis claros:
1. **Cliente:** pessoa física ou jurídica cadastrada uma única vez (com CPF/CNPJ validado). Um mesmo cliente pode ter ações em Direito Previdenciário, Direito do Consumidor ou outras áreas simultaneamente.
2. **Caso Jurídico:** a demanda concreta do cliente (ex.: *Aposentadoria por Idade* ou *Cobrança Indevida*), que já existe desde o primeiro atendimento, mesmo antes do protocolo judicial.
3. **Processo:** o processo judicial (número CNJ) ou administrativo vinculado ao caso.

---

## 2. Primeiros Passos (Configuração Inicial)

Ao abrir o aplicativo pela primeira vez:
1. Preencha os dados do advogado (Nome, OAB/UF, escritório, contatos, logotipo e cabeçalho).
2. Escolha a pasta local onde ficarão guardados os documentos do escritório (recomenda-se manter fora de pastas sincronizadas como OneDrive para proteger o banco de dados).
3. Crie sua **Senha de Acesso** e guarde em local seguro (impresso ou gerenciador offline) o seu **Kit de Recuperação Offline**, essencial caso precise restaurar um backup em outro computador.

---

## 3. Fluxo Diário Recomendado

### A. Recebeu documentos do cliente? Use a Triagem Inteligente (`Ctrl+Shift+D`)
1. Arraste arquivos soltos (RG, CPF, procuração, declaração de hipossuficiência, CNIS, fotos, PDFs) direto do Windows Explorer para a **Central de Triagem**.
2. O sistema calcula a assinatura digital do arquivo (evitando duplicatas), preserva o original intacto e executa leitura OCR local quando necessário.
3. Na **Fila de Revisão**, confira a sugestão de tipo documental, cliente e nome padronizado.
   - Se um documento mencionar mais de uma pessoa ou gerar dúvida, o JurisFlow **nunca vincula sozinho**: ele destaca o alerta para você decidir.
4. Ao aprovar, o arquivo entra automaticamente na pasta lógica do cliente dentro da área jurídica correspondente (ex.: *Direito Previdenciário > Antônio Duailibe > Caso 001 > 01 — Documentos pessoais*) e atualiza o **Checklist de Documentos Faltantes**.

### B. Precisa juntar tudo em um único PDF para protocolar?
1. Abra a **Central de PDF / Montador de Dossiês** dentro do caso.
2. Arraste e ordene os documentos (ex.: Procuração + Declaração de Hipossuficiência + RG/CPF + Comprovante de Residência).
3. Se desejar, adicione capa, índice, numeração ou divida em volumes pelo limite de megabytes do tribunal.
4. Clique em **Gerar Dossiê PDF**. Os documentos originais continuam intactos e você também pode clicar em **Exportar Pastas** para abrir tudo organizado no Windows Explorer.

### C. Protocolou? Cadastre o Prazo e Deixe o JurisFlow Lembrar Você
1. Ao registrar o protocolo ou uma nova intimação no processo, clique em **Novo Prazo**.
2. Escolha o regime de contagem correto (CPC dias úteis, Penal dias corridos, CLT, Administrativo, Horas ou Data fixa) e informe o tribunal/calendário.
3. Confira a memória de cálculo apresentada e clique em **Confirmar Prazo**.
4. O JurisFlow exibirá lembretes automáticos na Bandeja do Windows e no painel **Meu Dia** conforme os avisos configurados (30, 15, 7, 3, 2, 1 dia antes e no dia).
   - *Importante:* lembretes locais só são exibidos quando o computador está ligado; ao ligar o PC, eventuais alertas do período desligado são recuperados na Central de Notificações.

### D. Acompanhamento Visual (Kanban estilo Trello)
- Acompanhe todos os casos nas colunas do quadro (*Novo atendimento -> Aguardando documentação -> Elaboração -> Protocolado -> Cumprimento de prazo -> Finalizado*), alternando entre **Kanban**, **Lista**, **Tabela** e **Calendário**.

---

## 4. Segurança e Backup

- Bloqueie o aplicativo com `Ctrl+L` ao sair da mesa.
- Configure backups automáticos diários para um disco externo ou pasta dedicada em **Backup e Recuperação**.
- Sempre valide periodicamente uma restauração de teste para garantir que seu Kit de Recuperação está acessível.
