-- Keep the index bounded even for pre-existing long text answers.
-- The query always confirms JSONB equality after the hash lookup.
CREATE INDEX answer_lookup ON ticket_answers(workspace_id,field_id,jsonb_hash(value),ticket_id);
