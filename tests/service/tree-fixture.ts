import { configure } from "./form-fixture.ts";
import type { staged } from "./session.ts";
export const product = {
  kind: "choice" as const,
  label: "Product",
  position: 1,
  active: true,
  visibility: "public" as const,
  options: [
    { key: "desk", label: "Desktop" },
    { key: "mobile", label: "Mobile" },
  ],
};
export async function tree(s: Awaited<ReturnType<typeof staged>>) {
  const setup = await configure(s, "north", "Support", product);
  const module = {
    ...product,
    label: "Module",
    position: 4,
    parent_id: setup.amount.id,
    options: [
      { parent: "desk", key: "editor", label: "Editor" },
      { parent: "mobile", key: "map", label: "Map" },
    ],
  };
  const second = await setup.add(module);
  const area = {
    ...module,
    label: "Area",
    position: 5,
    parent_id: second.id,
    options: [
      { parent: "editor", key: "print", label: "Printing" },
      { parent: "editor", key: "open", label: "Opening" },
      { parent: "map", key: "layers", label: "Layers" },
    ],
  };
  const third = await setup.add(area);
  const config = (await s.call("GET", "/v1/admin/forms", setup.admin)).json();
  return { ...setup, config, module, area, second, third };
}
