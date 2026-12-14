-- Planned tasks for the calendar ("repot the Nepenthes"), optionally about one grow.
CREATE TABLE task (
    id             uuid        PRIMARY KEY,
    title          text        NOT NULL CHECK (length(trim(title)) > 0),
    due_on         date        NOT NULL,
    experiment_id  uuid        REFERENCES experiment (id) ON DELETE SET NULL,
    notes          text,
    done_at        timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_due_idx ON task (due_on) WHERE done_at IS NULL;
