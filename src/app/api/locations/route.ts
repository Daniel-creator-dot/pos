import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ensureCompanyLocations } from "@/lib/locations";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!session.user.companyId) {
      return NextResponse.json({ shops: [], warehouses: [] });
    }

    const { prisma } = await import("@/lib/prisma");
    const locations = await prisma.$transaction((tx) =>
      ensureCompanyLocations(tx, session.user.companyId as string)
    );
    const shape = (store: { id: string; name: string; kind: string }) => ({
      id: store.id,
      name: store.name,
      kind: store.kind,
    });

    return NextResponse.json({
      shops: locations.shops.map(shape),
      warehouses: locations.warehouses.map(shape),
    });
  } catch (error) {
    console.error("Locations API Error:", error);
    return NextResponse.json({ error: "Failed to fetch locations" }, { status: 500 });
  }
}
