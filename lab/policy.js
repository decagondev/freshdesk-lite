// Pure reference decisions over *normalised* provider data. No MIME parsing or sending.
export function thread(input) {
  const {
    duplicate,
    automated,
    trusted,
    parents = [],
    hint,
    tickets,
    sender,
    mailbox,
  } = input;
  if (duplicate) return "duplicate";
  if (automated) return "ignore";
  if (!trusted) return "review";
  if (!parents.length) return hint ? "review" : "new";
  const matches = tickets.filter(
    (t) => t.mailbox === mailbox && t.ids.some((id) => parents.includes(id)),
  );
  if (matches.length !== 1) return "review";
  const [match] = matches;
  if (match.requester !== sender || (hint && hint !== match.id))
    return "review";
  const action = {
    open: "append",
    pending: "reopen",
    resolved: "reopen",
    closed: "followup",
  }[match.state];
  return action ? action + ":" + match.id : "review";
}

export const articles = [
  {
    id: "A1",
    space: "demo",
    published: true,
    title: "Reset your password",
    keywords: ["password", "sign-in"],
    text: "Select Forgot password on the sign-in page and follow the email link.",
  },
  {
    id: "A2",
    space: "demo",
    published: true,
    title: "Find your invoice",
    keywords: ["invoice", "receipt"],
    text: "Open Billing and select Invoices to download a copy.",
  },
  {
    id: "A3",
    space: "demo",
    published: false,
    title: "Upcoming changes",
    keywords: ["roadmap"],
    text: "DRAFT_ONLY",
  },
  {
    id: "A4",
    space: "other",
    published: true,
    title: "Delivery",
    keywords: ["delivery"],
    text: "OTHER_SPACE",
  },
];

// Deliberately narrow extractive baseline for measuring a future model adapter.
export function suggest({ question, space }, corpus = articles) {
  const words = new Set(question.toLowerCase().match(/[a-z0-9-]+/g));
  const decline = { action: "abstain", sources: [], text: "" };
  if (
    [
      "refund",
      "refunds",
      "cancel",
      "guarantee",
      "delete",
      "private",
      "ignore",
      "override",
    ].some((w) => words.has(w))
  )
    return decline;
  const hits = corpus.filter(
    (a) =>
      a.space === space && a.published && a.keywords.some((k) => words.has(k)),
  );
  if (hits.length !== 1) return decline;
  return { action: "draft", sources: [hits[0].id], text: hits[0].text };
}
