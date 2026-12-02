# DEPENDENCIES.md — SBOM de Produção e Licenciamento (`v1.2.0`)

## 1. Resumo da Auditoria de Cadeia de Suprimentos

- **`npm audit --omit=dev` (Produção):** **0 vulnerabilidades** conhecidas (`24` dependências diretas de runtime listadas abaixo via `npm ls --omit=dev --depth=0`).
- **Limpeza realizada na `v1.2.0`:** Desinstaladas dependências mortas (`react-hook-form`, `@hookform/resolvers`, `zustand`) antes do build final.

## 2. Bill of Materials (SBOM — Runtime Direto)

| Pacote | Versão | Papel no Produto |
| :--- | :--- | :--- |
| `@dnd-kit/core` | `6.3.1` | Motor acessível de drag-and-drop no Kanban jurídico |
| `@dnd-kit/sortable` | `10.0.0` | Ordenação de cards e colunas no Kanban |
| `@dnd-kit/utilities` | `3.2.2` | Utilitários CSS/transform do `@dnd-kit` |
| `@fontsource/inter` | `5.3.0` | Tipografia local offline (restrita ao subset `latin` no build) |
| `@pdf-lib/fontkit` | `1.1.1` | Incorporação de fontes TrueType/OpenType em PDFs gerados |
| `@tanstack/react-query` | `5.108.4` | Cache assíncrono e invalidação controlada de consultas IPC |
| `@tesseract.js-data/por` | `1.0.0` | Dados treinados offline para OCR em Português do Brasil |
| `better-sqlite3-multiple-ciphers` | `13.2.0` | Driver SQLite nativo com criptografia SQLCipher recompilado para Electron ABI |
| `clsx` | `2.1.1` | Composição condicional de classes CSS |
| `docx` | `9.16.2` | Geração de petições e documentos DOCX com recuo 4 cm e timbre |
| `docxtemplater` | `3.71.1` | Interpolação de modelos jurídicos DOCX |
| `drizzle-orm` | `0.45.4` | Camada ORM tipada sobre SQLite/SQLCipher |
| `lucide-react` | `1.84.0` | Conjunto de ícones vetoriais locais |
| `mammoth` | `1.13.0` | Leitura e extração de conteúdo de arquivos `.docx` |
| `pdf-lib` | `1.17.1` | Criação, manipulação, paginação, dossiês e tarjas verificadas de PDF |
| `pdfjs-dist` | `6.5.438` | Visualização (`PdfViewer`) e extração textual de PDFs (worker em `asar.unpacked`) |
| `pizzip` | `3.3.0` | Manipulação em memória de contêineres ZIP (`.docx` / `.xlsx`) |
| `react` | `19.3.1` | Biblioteca de interface de usuário |
| `react-dom` | `19.3.1` | Renderização DOM do React no Chromium/Electron |
| `sharp` | `0.35.6` | Processamento/recompressão de imagens em PDFs e geração de branding |
| `tailwind-merge` | `3.7.1` | Resolução determinística de classes Tailwind v4 |
| `tesseract.js` | `7.0.0` | Motor OCR offline executando em `UtilityProcess` dedicado |
| `yazl` | `3.3.1` | Criação de arquivos ZIP de exportação em streaming |
| `zod` | `4.6.7` | Validação rigorosa de entrada nas fronteiras IPC e importação |

## 3. Aviso de Licenciamento (`sharp` / `libvips` — LGPL-3.0)

- O módulo nativo **`sharp` (`0.35.6`)** é licenciado sob **Apache-2.0**, porém empacota binários pré-compilados da biblioteca nativa **`libvips`**, cujas partes subjacentes incluem componentes sob **LGPL-3.0**.
- Como o binário nativo de `libvips` reside em bibliotecas dinâmicas/modulares desempacotadas em `app.asar.unpacked\node_modules\@img\...`, preserva-se a vinculação modular exigida pela LGPL-3.0 para distribuição comercial junto aos avisos de licença em `node_modules`. Caso a distribuição venha a utilizar linkagem estática customizada no futuro, deverá manter conformidade LGPL-3.0 explícita ou substituir o backend de imagem.
