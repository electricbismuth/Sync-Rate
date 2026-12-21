import type { GraphNode, KnowledgeGraph, TourStep } from "@sync-rate/schema/types";

const ENTRY_NAME = /^(main|index|app|cli|server|game|start)\.[a-z]+$/i;
const MAX_STEPS = 10;

function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}

/**
 * A guided tour made from the maps alone (no agent): welcome, where the program starts,
 * then the Flows story if there is one, otherwise the files the entry point imports.
 */
export function builtInTour(graph: KnowledgeGraph | null, domainGraph: KnowledgeGraph | null): TourStep[] {
  if (!graph) return [];
  const files = graph.nodes.filter((n) => n.type === "file");
  if (!files.length) return [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const importedBy = new Map<string, number>();
  const imports = new Map<string, string[]>();
  const calledBy = new Map<string, number>();
  const membersOf = new Map<string, GraphNode[]>();
  for (const e of graph.edges) {
    if (e.type === "imports") {
      importedBy.set(e.target, (importedBy.get(e.target) ?? 0) + 1);
      imports.set(e.source, [...(imports.get(e.source) ?? []), e.target]);
    }
    if (e.type === "calls") calledBy.set(e.target, (calledBy.get(e.target) ?? 0) + 1);
    if (e.type === "contains" && byId.get(e.source)?.type === "file") {
      const member = byId.get(e.target);
      if (member && (member.type === "function" || member.type === "class")) membersOf.set(e.source, [...(membersOf.get(e.source) ?? []), member]);
    }
  }
  const topMembers = (fileId: string, count: number) =>
    [...(membersOf.get(fileId) ?? [])].sort((a, b) => (calledBy.get(b.id) ?? 0) - (calledBy.get(a.id) ?? 0)).slice(0, count);
  const describeFile = (file: GraphNode) => {
    const names = topMembers(file.id, 3).map((m) => m.name.split(".").pop());
    const summary = file.summary && !file.summary.startsWith("Source file") ? file.summary : `${file.name} is one of the project's files.`;
    return names.length ? `${summary} Look for ${names.join(", ")} inside it.` : summary;
  };

  const entry =
    files.find((f) => f.tags?.includes("entry")) ??
    files.filter((f) => ENTRY_NAME.test(baseName(f.filePath ?? f.name))).sort((a, b) => (importedBy.get(a.id) ?? 0) - (importedBy.get(b.id) ?? 0))[0] ??
    [...files].sort((a, b) => (importedBy.get(a.id) ?? 0) - (importedBy.get(b.id) ?? 0) || (imports.get(b.id)?.length ?? 0) - (imports.get(a.id)?.length ?? 0))[0];

  const steps: Array<Omit<TourStep, "order">> = [];
  const fnCount = graph.nodes.filter((n) => n.type === "function").length;
  steps.push({
    title: `Welcome to ${graph.project.name}`,
    description: `${graph.project.description ? `${graph.project.description} ` : ""}This project has ${files.length} files and ${fnCount} functions. Press Next and the tour will show you around, one part at a time.`,
    nodeIds: [],
    languageLesson: "A function is a named set of steps the computer can run again and again.",
  });
  steps.push({
    title: "Where it starts",
    description: `The program starts in ${entry.name}. ${describeFile(entry)}`,
    nodeIds: [entry.id, ...topMembers(entry.id, 1).map((m) => m.id)],
  });

  const seen = new Set([entry.id]);
  const flows = domainGraph?.nodes.filter((n) => n.type === "flow") ?? [];
  if (flows.length) {
    const fileIdFor = (id: string) => (byId.get(id)?.type === "file" ? id : null);
    for (const flow of flows.slice(0, MAX_STEPS - 3)) {
      const stepIds = domainGraph!.edges.filter((e) => e.type === "flow_step" && e.source === flow.id).map((e) => e.target);
      const fileIds = [
        ...new Set(
          domainGraph!.edges
            .filter((e) => e.type === "depends_on" && (stepIds.includes(e.source) || e.source === flow.id))
            .map((e) => fileIdFor(e.target))
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      fileIds.forEach((id) => seen.add(id));
      steps.push({
        title: flow.name,
        description: flow.summary || `This is one of the things the program does. ${fileIds.length ? `It happens in ${fileIds.map((id) => byId.get(id)?.name).join(", ")}.` : ""}`,
        nodeIds: fileIds.slice(0, 3),
      });
    }
  } else {
    const queue = [...(imports.get(entry.id) ?? [])];
    while (queue.length && steps.length < MAX_STEPS - 1) {
      const id = queue.shift()!;
      const file = byId.get(id);
      if (seen.has(id) || file?.type !== "file") continue;
      seen.add(id);
      steps.push({ title: file.name, description: describeFile(file), nodeIds: [file.id, ...topMembers(file.id, 1).map((m) => m.id)] });
      queue.push(...(imports.get(id) ?? []));
    }
    for (const file of [...files].sort((a, b) => (importedBy.get(b.id) ?? 0) - (importedBy.get(a.id) ?? 0))) {
      if (steps.length >= MAX_STEPS - 1) break;
      if (seen.has(file.id)) continue;
      seen.add(file.id);
      steps.push({ title: file.name, description: describeFile(file), nodeIds: [file.id] });
    }
  }

  const busiest = graph.nodes.filter((n) => n.type === "function").sort((a, b) => (calledBy.get(b.id) ?? 0) - (calledBy.get(a.id) ?? 0))[0];
  steps.push({
    title: "Your turn to explore",
    description: `${busiest ? `${busiest.name} is used the most, so it is a good one to read next. ` : ""}Click any box to see what goes in and what comes out, or use Trace lineage to see where a value comes from.`,
    nodeIds: busiest ? [busiest.id] : [],
  });
  return steps.slice(0, MAX_STEPS).map((step, i) => ({ ...step, order: i + 1 }));
}
