# DESIGN_SYSTEM.md — Identidade Visual e Experiência de Uso

## 1. Identidade da Marca
- **Nome:** JurisFlow
- **Subtítulo:** Intelligent Legal Workspace
- **Slogan:** *Seu escritório. Seus processos. Tudo sob controle.*

---

## 2. Paleta de Cores e Tokens Semânticos

### Cores Base da Marca
- **Azul-marinho principal:** `#14263D`
- **Azul secundário:** `#263D57`
- **Dourado sofisticado (destaque/acento):** `#D6B47A`
- **Branco acinzentado (fundo claro):** `#F5F6F8`
- **Verde de sucesso:** `#168B76`

### Tokens para Tema Claro, Tema Escuro e Automático Windows

| Token Semântico | Tema Claro | Tema Escuro | Uso |
| :--- | :--- | :--- | :--- |
| `--bg-app` | `#F5F6F8` | `#0E1726` | Fundo principal da janela |
| `--bg-surface` | `#FFFFFF` | `#152235` | Cartões, painéis, tabelas |
| `--bg-elevated` | `#F0F2F6` | `#1D2E46` | Menus contextuais, popovers |
| `--bg-sidebar` | `#14263D` | `#0A121E` | Navegação lateral recolhível |
| `--brand-primary` | `#14263D` | `#D6B47A` | Ações principais e foco ativo |
| `--brand-secondary` | `#263D57` | `#2B4463` | Botões secundários e headers |
| `--brand-accent` | `#D6B47A` | `#D6B47A` | Selos premium, indicadores sutis |
| `--text-primary` | `#111827` | `#F3F4F6` | Títulos e texto principal (contraste >= 4.5:1) |
| `--text-secondary` | `#4B5563` | `#9CA3AF` | Metadados, subtítulos, labels |
| `--border-subtle` | `#E2E6ED` | `#273952` | Divisores finos 1px |
| `--status-success` | `#168B76` | `#22A88F` | Documentos completos, backup OK |
| `--status-warning` | `#B45309` | `#F59E0B` | Prazos próximos, revisão pendente |
| `--status-danger` | `#B91C1C` | `#EF4444` | Prazo vencido, erro crítico |
| `--status-info` | `#1D4ED8` | `#60A5FA` | Informações processuais e preliminares |

> **Regra anti-poluição visual:** evitar gradientes chamativos, sombras pesadas ou cartões gigantes. Preferir bordas nítidas de 1px, alta densidade informacional legível e respiro consistente.

---

## 3. Tipografia e Escala Compacta Desktop

- **Família principal:** `Inter` (empacotada localmente via `@fontsource/inter`, zero chamadas externas a Google Fonts).
- **Família monoespaçada:** `'JetBrains Mono', 'Cascadia Code', Consolas, monospace` (para números CNJ, CPFs, hashes SHA-256 e memória de cálculo de prazos).
- **Escala:**
  - Título de página: `20px / 600`
  - Título de seção/painel: `15px / 600`
  - Corpo padrão / tabelas / cartões: `13px–14px / 400–500`
  - Metadados / badges / breadcrumbs: `11px–12px / 500`
- **Espaçamento base:** múltiplos de `4px` (`4, 8, 12, 16, 20, 24`).

---

## 4. Layout Estrutural da Aplicação

```text
+-------------------------------------------------------------------------+
| [Logo] JurisFlow | Breadcrumb: Direito Previdenciário > Antônio Duailibe|
|                  | [Ctrl+K Pesquisa Global...]   [+ Novo] [Alertas] [U] |
+------------+------------------------------------------------------------+
| Sidebar    | Abas Abertas (ex: Meu Dia | Antônio Duailibe | Triagem [3]) |
| Recolhível +------------------------------------------------------------+
| (5 Grupos) |                                                            |
|            | Área de Conteúdo Adaptável + Painel Lateral de Detalhes    |
|            |                                                            |
+------------+------------------------------------------------------------+
| Barra de Status: Cofre Criptografado [OK] | OCR: Ocioso | Backup: Hoje  |
+-------------------------------------------------------------------------+
```

### Componentes Essenciais de Produtividade
- **Sidebar recolhível:** alterna entre modo completo (`232px`) e compacto por ícones (`60px`) com tooltips.
- **Paleta de Comandos & Busca Global (`Ctrl+K`):** acesso rápido a clientes, processos, documentos, comandos e ações.
- **Abas internas:** permitem manter abertos simultaneamente um cliente, a fila de triagem e o quadro Kanban sem perder contexto.
- **Menus contextuais (botão direito):** ações rápidas em cartões, documentos e linhas de tabela (Abrir, Renomear, Mover etapa, Gerar Dossiê, Exportar, Mover para Lixeira).
- **Estados obrigatórios:**
  - *Carregamento:* skeletons leves ou indicador de progresso real com % (ex.: OCR 3/12 arquivos).
  - *Estado vazio útil:* explicação clara + botão direto para ação inicial (ex.: *"Nenhum documento na fila de triagem — arraste arquivos aqui"*).
  - *Erro compreensível:* mensagem em português claro + causa provável + ação corretiva (sem códigos obscuros isolados).
  - *Confirmação destrutiva:* modal explícito exigindo confirmação para exclusão, restauração de backup ou sobrescrita.

---

## 5. Atalhos de Teclado e Acessibilidade

| Atalho | Ação |
| :--- | :--- |
| `Ctrl+K` | Abrir Busca Global / Paleta de Comandos |
| `Ctrl+N` | Novo cadastro contextual (cliente, caso, cartão ou prazo conforme tela) |
| `Ctrl+S` | Salvar formulário ou rascunho ativo |
| `Ctrl+F` | Pesquisar dentro da visualização atual |
| `Ctrl+Shift+D` | Abrir Central de Importação / Triagem de Documentos |
| `Ctrl+L` | Bloquear cofre manualmente |
| `Esc` | Fechar modal / popover / cancelar arraste |

- Navegação completa via `Tab` / `Shift+Tab`, indicadores de foco visíveis (`ring-2`) e suporte nativo a escalonamento de DPI do Windows (`100%`, `125%`, `150%`, `175%`, `200%`) usando unidades relativas (`rem`) e layout responsivo por `ResizeObserver`/CSS Grid.
