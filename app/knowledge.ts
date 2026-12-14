import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { Problem, missing } from "./http.ts";

const line = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\r\n\0]+$/);
const draft = z
  .object({
    title: line,
    category: line,
    folder: line,
    body: z
      .string()
      .trim()
      .min(1)
      .max(20000)
      .refine((s) => !s.includes("\0")),
  })
  .strict();
const save = draft
  .extend({
    id: z.uuid().optional(),
    version: z.number().int().positive().optional(),
  })
  .refine((v) => !!v.id === !!v.version);
const review = z
  .object({
    id: z.uuid(),
    version: z.number().int().positive(),
    action: z.enum(["publish", "withdraw"]),
  })
  .strict();
const publicQuery = z
  .object({
    workspace: line,
    q: z
      .string()
      .trim()
      .max(160)
      .regex(/^[^\0]*$/)
      .default(""),
  })
  .strict();

export function knowledge(app: FastifyInstance, db: Pool) {
  app.get("/v1/articles", async (req) => {
    const { workspace, q } = publicQuery.parse(req.query);
    const { rows } = await db.query(
      `WITH docs AS (
      SELECT a.*,setweight(to_tsvector('english',a.title),'A')||setweight(to_tsvector('english',a.body),'B') AS terms
      FROM published_articles a JOIN workspaces w ON a.workspace_id=w.id WHERE w.slug=$1)
      SELECT id,title,category,folder,revision,left(body,180) AS excerpt FROM docs,plainto_tsquery('english',$2) query
      WHERE $2='' OR terms@@query OR strpos(lower(title),lower($2))>0 OR strpos(lower(body),lower($2))>0
      ORDER BY (lower(title)=lower($2)) DESC,(strpos(lower(title),lower($2))>0) DESC,
      ts_rank_cd(terms,query) DESC,category,folder,title,id`,
      [workspace, q],
    );
    return rows;
  });
  app.get("/v1/articles/:id", async (req) => {
    const { workspace } = publicQuery.parse(req.query);
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const {
      rows: [row],
    } = await db.query(
      `SELECT a.id,a.title,a.category,a.folder,a.revision,a.body
    FROM published_articles a JOIN workspaces w ON a.workspace_id=w.id WHERE w.slug=$1 AND a.id=$2`,
      [workspace, id],
    );
    return row ?? missing();
  });
  app.get("/v1/agent/articles", async (req) => {
    const u = await actor(db, req, ["admin", "agent"]);
    return (
      await db.query(
        `SELECT a.id,a.latest,a.published,a.version,r.title,r.category,r.folder,r.body
   FROM articles a JOIN article_revisions r ON (a.workspace_id,a.id,a.latest)=(r.workspace_id,r.article_id,r.revision)
   WHERE a.workspace_id=$1 ORDER BY r.created_at DESC,a.id`,
        [u.workspace_id],
      )
    ).rows;
  });
  app.post("/v1/agent/articles", { bodyLimit: 128000 }, async (req) => {
    const input = save.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "article.draft",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        const {
          rows: [row],
        } = input.id
          ? await c.query(
              "UPDATE articles SET latest=latest+1,version=version+1 WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING *",
              [w, input.id, input.version],
            )
          : await c.query(
              "INSERT INTO articles(workspace_id) VALUES($1) RETURNING *",
              [w],
            );
        if (!row)
          throw new Problem(
            409,
            "Article changed. Refresh to review the latest revision.",
          );
        await c.query(
          `INSERT INTO article_revisions(workspace_id,article_id,revision,author_id,title,category,folder,body)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            w,
            row.id,
            row.latest,
            user.id,
            input.title,
            input.category,
            input.folder,
            input.body,
          ],
        );
        await audit(c, trace, w, user.id, "article.drafted", row.id);
        return { id: row.id, revision: row.latest, version: row.version };
      },
    );
  });
  app.post("/v1/admin/articles", async (req) => {
    const input = review.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "article.review",
      input,
      async ({ c, user, trace }) => {
        const publish = input.action === "publish";
        const {
          rows: [row],
        } = await c.query(
          `UPDATE articles SET published=CASE WHEN $4 THEN latest ELSE NULL END,version=version+1
    WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id,published,version`,
          [user.workspace_id, input.id, input.version, publish],
        );
        if (!row)
          throw new Problem(409, "Article changed. Refresh before approval.");
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          publish ? "article.published" : "article.withdrawn",
          row.id,
        );
        return row;
      },
    );
  });
}
