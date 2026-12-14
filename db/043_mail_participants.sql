CREATE TABLE mail_participants (
 workspace_id uuid NOT NULL,
 message_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('to','cc')),
 address text NOT NULL CHECK(address=lower(address) AND length(address) BETWEEN 3 AND 254),
 position smallint NOT NULL CHECK(position BETWEEN 1 AND 20),
 PRIMARY KEY(workspace_id,message_id,address),
 UNIQUE(workspace_id,message_id,position),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id)
);
