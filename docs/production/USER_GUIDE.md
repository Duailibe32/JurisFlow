# USER_GUIDE.md — Manual Operacional do Usuário (`v1.2.0`)

## 1. Primeiro Acesso e Segurança Inicial
1. Execute o instalador **JurisFlow Setup 1.2.0** (opcionalmente marque Ollama local ou inicialização com o Windows na bandeja).
2. No **Assistente Inicial**, informe os dados do advogado/escritório e escolha a pasta de dados (preferencialmente local, fora de OneDrive).
3. Defina uma **Senha Mestre forte** e **anote/salve o Kit de Recuperação Offline (`JF-...`)** em local físico seguro. Sem um dos dois, não existe recuperação possível dos arquivos criptografados.
4. *(Opcional)* Habilite o desbloqueio rápido Windows (DPAPI) caso apenas você utilize a conta neste computador; ao cadastrar colegas na aba **Equipe & Usuários**, o desbloqueio rápido é desativado automaticamente por segurança.

## 2. Fluxo Jurídico Diário (24 Módulos)
- **Meu Dia & Dashboard:** visão consolidada de prazos críticos, tarefas, audiências e alertas recuperados.
- **Criação Rápida Global (`Ctrl + N`):** registre prazo, tarefa ou atendimento em segundos sem perder a tela atual; o botão de cronômetro superior registra horas trabalhadas vinculáveis ao Financeiro.
- **Clientes & Auto-preenchimento (Opt-in):** cadastre PF/PJ com validação de CPF/CNPJ e use **Buscar CEP** ou **Consultar CNPJ** quando quiser preencher endereço/razão social automaticamente.
- **Casos, Processos & DataJud CNJ (Opt-in):** acompanhe o prontuário cronológico completo e use **Atualizar Andamentos** (mediante confirmação) para importar movimentações públicas pelo número CNJ.
- **Leitor de Intimações & Central de Prazos:** cole recortes (DJEN/PJe/e-Proc) ou importe o PDF para localizar o processo e pré-preencher o prazo; **toda contagem preliminar requer confirmação explícita do advogado**.
- **Triagem OCR, Documentos & Otimizador de PDF:** importe PDFs/imagens para o cofre AES-256-GCM sem alterar os originais, extraia dados pré-cadastrais (RG/CNH/CNIS) com revisão humana e compacte PDFs nos tetos **PJe (1,5 MB)**, **e-Proc (3 MB)** ou **Meu INSS (5 MB)**.
- **Editor Rico de Petições & Comparador (Diff):** redija minutas com timbre do escritório, recuo jurídico de 4 cm e autocompletar (`{{cliente.nome}}`), compare versões lado a lado e exporte em DOCX/PDF.
- **Relatório de Andamento para o Cliente (1 Clique):** gere PDF em linguagem acessível sem juridiquês e prepare rascunho assistido para WhatsApp/E-mail (sem envio automático).
- **Financeiro, Agenda, Audiências e Assistente de IA (Opt-in):** controle contas Escritório vs. Terceiros em centavos, receba lembretes locais na bandeja e use presets jurídicos de IA com RAG citado e proteção anti-Prompt Injection (Ollama local ou provedores autorizados pelo usuário).

## 3. Bloqueio Rápido e Equipe
- Pressione **`Ctrl + L`** ou clique em **Bloquear** ao se ausentar da estação.
- Qualquer usuário autenticado pode alterar a própria senha em **Configurações**. Somente administradores gerenciam perfis da equipe.
