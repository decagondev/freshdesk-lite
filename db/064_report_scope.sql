ALTER TABLE integration_clients DROP CONSTRAINT integration_clients_scopes_check;
ALTER TABLE integration_clients ADD CONSTRAINT integration_clients_scopes_check
 CHECK(cardinality(scopes)>0 AND scopes <@ ARRAY['read','note','reply','reports']);
