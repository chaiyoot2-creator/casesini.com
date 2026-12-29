# CASESINI Spec Kit Index

This directory is the canonical home for new **Spec Kit** feature specifications (`specs/<NNN>-<feature-slug>/`).

## Governance & Active Specs
- **Project Constitution:** [`.specify/memory/constitution.md`](../.specify/memory/constitution.md)
- **Spec Kit Workflow:** [`.specify/workflows/speckit/workflow.yml`](../.specify/workflows/speckit/workflow.yml)
- **Architecture Overview:** [`PLAN.md`](../PLAN.md)
- **Agent Guardrails & Ops:** [`AGENTS.md`](../AGENTS.md)

## Historical Design Specs (Pre-Spec Kit Index)
Earlier design specs and implementation plans created before initializing `specs/` remain preserved under:
- [`docs/superpowers/specs/2026-12-27-seo-news-content-studio-design.md`](../docs/superpowers/specs/2026-12-27-seo-news-content-studio-design.md)
- [`docs/superpowers/plans/2026-12-27-seo-news-content-studio.md`](../docs/superpowers/plans/2026-12-27-seo-news-content-studio.md)

## Adding a New Feature Spec
For any new non-trivial feature, run `/speckit-specify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement`, storing artifacts under `specs/<NNN>-<feature-slug>/{spec,plan,tasks}.md`.
