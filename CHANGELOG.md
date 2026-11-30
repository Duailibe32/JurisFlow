# CHANGELOG.md — Histórico de Alterações do JurisFlow

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

---

## [0.0.0-phase0] - 2026-11-30

### Adicionado (Fase 0 — Planejamento e Memória Persistente)
- Inspeção técnica do ambiente local Windows 11 Pro x64 (Node `v26.12.1`, npm `11.20.0`, Git `2.56.1`, Python `3.12`, VS 2022 Build Tools).
- Definição completa da arquitetura de processos Electron (`Main`, `Preload`, `Renderer`, `UtilityProcess Workers`), contrato IPC e cofre documental imutável em [ARCHITECTURE.md](./ARCHITECTURE.md).
- Modelagem relacional completa com todas as 50 entidades obrigatórias, tabelas auxiliares e tabela FTS5 em [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md).
- Especificação funcional completa, definição clara de MVP v1.0 vs Pós-MVP, 22 critérios de aceitação e Cenário Integrado (Antônio Duailibe & Vanessa Lima) em [PRODUCT_SPEC.md](./PRODUCT_SPEC.md).
- Identidade visual, tokens claro/escuro/automático e acessibilidade em [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).
- Plano de execução em fases e backlog granular verificável em [ROADMAP.md](./ROADMAP.md) e [TASKS.md](./TASKS.md).
- Registro de 12 Decisões Arquiteturais (`ADR-001` a `ADR-012`) em [DECISIONS.md](./DECISIONS.md).
- Diretrizes de segurança criptográfica, hardening Electron, LGPD/ANPD, plano de 28 testes obrigatórios, especificação do instalador Windows e manual inicial em [SECURITY.md](./SECURITY.md), [PRIVACY.md](./PRIVACY.md), [TEST_PLAN.md](./TEST_PLAN.md), [TEST_RESULTS.md](./TEST_RESULTS.md), [INSTALLATION.md](./INSTALLATION.md), [USER_GUIDE.md](./USER_GUIDE.md) e [KNOWN_ISSUES.md](./KNOWN_ISSUES.md).
- Configuração de governança em [AGENTS.md](./AGENTS.md), [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md), [README.md](./README.md) e `.gitignore`.
