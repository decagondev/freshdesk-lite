CREATE TABLE inbox_views (
 workspace_id uuid NOT NULL,
 member_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80),
 filters jsonb NOT NULL CHECK(jsonb_typeof(filters)='object'),
 requires_membership boolean NOT NULL,
 PRIMARY KEY(workspace_id,member_id,id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE UNIQUE INDEX personal_view_name ON inbox_views(workspace_id,member_id,lower(name));
