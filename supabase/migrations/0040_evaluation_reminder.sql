-- =============================================================================
-- CLP Hub · Migration 0040 · The "questionnaire missing" email (D-168)
--
-- Alters: studies (+ evaluation_reminder_template_id)
--
-- A third email beside "Continúa" and "No continúa" (D-156): for an
-- application marked "Incompleta" because the person never answered the
-- Qualtrics questionnaire. Sent only when a person presses the card's button.
-- Which template it uses is study configuration, chosen in Configuración.
-- =============================================================================

alter table studies
  add column if not exists evaluation_reminder_template_id uuid references communication_templates(id) on delete set null;
