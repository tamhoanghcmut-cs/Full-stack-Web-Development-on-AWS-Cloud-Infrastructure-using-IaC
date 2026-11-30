import { NextRequest, NextResponse } from "next/server";
import { db } from "../../../lib/db";

type OrderItemInput = {
  productId?: unknown;
  quantity?: unknown;
};

type CreateOrderBody = {
  customerId?: unknown;
  paymentMethod?: unknown;
  items?: unknown;
};

export async function POST(request: NextRequest) {
  try {
    let body: CreateOrderBody;
    try {
      body = (await request.json()) as CreateOrderBody;
    } catch {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_JSON",
            message: "Payload JSON không hợp lệ",
          },
        },
        { status: 400 }
      );
    }

    const customerId =
      typeof body.customerId === "string" ? body.customerId.trim() : "";
    const paymentMethod =
      typeof body.paymentMethod === "string" && body.paymentMethod.trim()
        ? body.paymentMethod.trim()
        : "COD";

    if (!customerId) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PAYLOAD",
            message: "Thiếu customerId hợp lệ",
          },
        },
        { status: 400 }
      );
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PAYLOAD",
            message: "Danh sách items phải là mảng và có ít nhất 1 sản phẩm",
          },
        },
        { status: 400 }
      );
    }

    const mergedQuantities = new Map<string, number>();

    for (const rawItem of body.items as OrderItemInput[]) {
      const productId =
        typeof rawItem?.productId === "string" ? rawItem.productId.trim() : "";
      const quantity = rawItem?.quantity;

      if (
        !productId ||
        typeof quantity !== "number" ||
        !Number.isInteger(quantity) ||
        quantity <= 0
      ) {
        return NextResponse.json(
          {
            error: {
              code: "INVALID_PAYLOAD",
              message:
                "Mỗi item cần productId (string) và quantity (số nguyên > 0)",
            },
          },
          { status: 400 }
        );
      }

      mergedQuantities.set(
        productId,
        (mergedQuantities.get(productId) ?? 0) + quantity
      );
    }

    const customer = await db.customer.findUnique({
      where: { id: customerId },
      select: { id: true },
    });

    if (!customer) {
      return NextResponse.json(
        {
          error: {
            code: "CUSTOMER_NOT_FOUND",
            message: "Không tìm thấy khách hàng",
          },
        },
        { status: 400 }
      );
    }

    const requestedProductIds = Array.from(mergedQuantities.keys());

    const result = await db.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: requestedProductIds } },
      });

      const productMap = new Map(products.map((p) => [p.id, p]));

      if (products.length !== requestedProductIds.length) {
        const missingId = requestedProductIds.find((id) => !productMap.has(id));
        return {
          ok: false as const,
          status: 400,
          code: "PRODUCT_NOT_FOUND",
          message: `Sản phẩm không tồn tại: ${missingId}`,
        };
      }

      let totalVnd = 0;
      const orderItemsData: Array<{
        productId: string;
        quantity: number;
        unitPriceVnd: number;
      }> = [];

      for (const [productId, quantity] of mergedQuantities.entries()) {
        const product = productMap.get(productId)!;

        if (product.stock < quantity) {
          return {
            ok: false as const,
            status: 400,
            code: "INSUFFICIENT_STOCK",
            message: `Không đủ tồn kho cho sản phẩm ${product.name} (còn ${product.stock}, cần ${quantity})`,
          };
        }

        const updated = await tx.product.updateMany({
          where: {
            id: productId,
            stock: { gte: quantity },
          },
          data: {
            stock: { decrement: quantity },
          },
        });

        if (updated.count === 0) {
          return {
            ok: false as const,
            status: 400,
            code: "INSUFFICIENT_STOCK",
            message: `Không đủ tồn kho cho sản phẩm ${product.name}`,
          };
        }

        totalVnd += product.priceVnd * quantity;
        orderItemsData.push({
          productId,
          quantity,
          unitPriceVnd: product.priceVnd,
        });
      }

      const order = await tx.order.create({
        data: {
          customerId,
          paymentMethod,
          totalVnd,
          status: "PENDING",
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: true,
        },
      });

      return {
        ok: true as const,
        order,
      };
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: {
            code: result.code,
            message: result.message,
          },
        },
        { status: result.status }
      );
    }

    return NextResponse.json({ order: result.order }, { status: 201 });
  } catch (error) {
    console.error("POST /api/orders error:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Không thể tạo đơn hàng",
        },
      },
      { status: 500 }
    );
  }
}