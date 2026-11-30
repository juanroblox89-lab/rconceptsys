import { PaginaTrabajo } from "@/components/PaginaTrabajo";

export default async function NuevoTrabajo({ searchParams }: { searchParams: Promise<{ desde?: string; persona?: string; cliente?: string }> }) {
  const { desde, persona, cliente } = await searchParams;
  return (
    <PaginaTrabajo
      origen={typeof desde === "string" ? desde : undefined}
      persona={typeof persona === "string" ? persona : undefined}
      cliente={typeof cliente === "string" ? cliente : undefined}
    />
  );
}
