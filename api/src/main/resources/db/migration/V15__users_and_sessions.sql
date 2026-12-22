-- People who sign in. Each has their own lab (owner_id on the lab's tables comes next).
CREATE TABLE app_user (
    id             uuid        PRIMARY KEY,
    name           text        NOT NULL DEFAULT '',
    -- verified address from the sign-in provider, lower case; can be missing (a GitHub account with none verified)
    email          text,
    -- for a public lab's link, /u/<handle>; set by the user
    handle         text        UNIQUE CHECK (handle ~ '^[a-z0-9][a-z0-9-]{1,38}$'),
    public_lab     boolean     NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now(),
    last_login_at  timestamptz
);

-- How a user signs in: one row per provider account (google, github; dev in development).
-- Accounts are never merged by email, so a provider that hands out unverified addresses can't take over a lab.
CREATE TABLE app_user_identity (
    provider    text        NOT NULL,
    subject     text        NOT NULL,
    user_id     uuid        NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    email       text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, subject)
);
CREATE INDEX app_user_identity_user_idx ON app_user_identity (user_id);

-- Spring Session's tables (its schema-postgresql.sql), so sessions outlive a redeploy.
CREATE TABLE spring_session (
    primary_id             char(36)     NOT NULL,
    session_id             char(36)     NOT NULL,
    creation_time          bigint       NOT NULL,
    last_access_time       bigint       NOT NULL,
    max_inactive_interval  int          NOT NULL,
    expiry_time            bigint       NOT NULL,
    principal_name         varchar(100),
    CONSTRAINT spring_session_pk PRIMARY KEY (primary_id)
);
CREATE UNIQUE INDEX spring_session_ix1 ON spring_session (session_id);
CREATE INDEX spring_session_ix2 ON spring_session (expiry_time);
CREATE INDEX spring_session_ix3 ON spring_session (principal_name);

CREATE TABLE spring_session_attributes (
    session_primary_id  char(36)      NOT NULL,
    attribute_name      varchar(200)  NOT NULL,
    attribute_bytes     bytea         NOT NULL,
    CONSTRAINT spring_session_attributes_pk PRIMARY KEY (session_primary_id, attribute_name),
    CONSTRAINT spring_session_attributes_fk FOREIGN KEY (session_primary_id) REFERENCES spring_session (primary_id) ON DELETE CASCADE
);
