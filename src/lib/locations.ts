import { Prisma, StockMovementType } from "@prisma/client";

type Tx = Prisma.TransactionClient;

export interface LocationRef {
  id: string;
  name: string;
  kind: string;
}

export function pickLocation<T extends LocationRef>(
  locations: T[],
  storeId?: string | null,
  kind?: string
) {
  const pool = kind ? locations.filter((location) => location.kind === kind) : locations;
  if (storeId) {
    const match = pool.find((location) => location.id === storeId);
    if (match) return match;
  }
  return pool[0] ?? null;
}

export async function ensureCompanyLocations(tx: Tx, companyId: string) {
  const stores = await tx.store.findMany({
    where: { companyId },
    orderBy: { createdAt: "asc" },
  });

  let shops = stores.filter((store) => store.kind === "STORE");
  if (shops.length === 0) {
    shops = [
      await tx.store.create({
        data: {
          name: "Shop",
          companyId,
          kind: "STORE",
        },
      }),
    ];
  }

  let warehouses = stores.filter((store) => store.kind === "WAREHOUSE");
  if (warehouses.length === 0) {
    warehouses = [
      await tx.store.create({
        data: {
          name: "Warehouse",
          companyId,
          kind: "WAREHOUSE",
        },
      }),
    ];
  }

  const shop = shops[0];
  const warehouse = warehouses[0];

  const products = await tx.product.findMany({
    where: { companyId, stockLevels: { none: {} } },
    select: { id: true, stockQty: true },
  });

  if (products.length > 0) {
    await tx.stockLevel.createMany({
      data: products.map((product) => ({
        productId: product.id,
        storeId: shop.id,
        qty: product.stockQty,
      })),
    });
  }

  return { shop, warehouse, shops, warehouses };
}

export async function changeLocationStock(
  tx: Tx,
  args: {
    productId: string;
    storeId: string;
    delta: number;
    movementType: StockMovementType;
    movementQty: number;
    reason?: string | null;
    userId: string;
    reference?: string | null;
  }
) {
  if (args.delta === 0) return null;

  const existing = await tx.stockLevel.findUnique({
    where: {
      productId_storeId: {
        productId: args.productId,
        storeId: args.storeId,
      },
    },
  });

  if (!existing && args.delta < 0) {
    throw new Error("Insufficient stock at this location");
  }

  const level = existing
    ? await tx.stockLevel.update({
        where: { id: existing.id },
        data: { qty: { increment: args.delta } },
      })
    : await tx.stockLevel.create({
        data: {
          productId: args.productId,
          storeId: args.storeId,
          qty: args.delta,
        },
      });

  if (level.qty < 0) {
    throw new Error("Insufficient stock at this location");
  }

  await tx.product.update({
    where: { id: args.productId },
    data: { stockQty: { increment: args.delta } },
  });

  return tx.stockMovement.create({
    data: {
      productId: args.productId,
      storeId: args.storeId,
      type: args.movementType,
      qty: args.movementQty,
      reason: args.reason,
      userId: args.userId,
      reference: args.reference,
    },
    include: {
      product: true,
      store: { select: { id: true, name: true, kind: true } },
      user: { select: { id: true, name: true } },
    },
  });
}

export async function locationQty(tx: Tx, productId: string, storeId: string) {
  const level = await tx.stockLevel.findUnique({
    where: { productId_storeId: { productId, storeId } },
    select: { qty: true },
  });
  return level?.qty ?? 0;
}
