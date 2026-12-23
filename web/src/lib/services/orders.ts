import { db } from "../db";

export type OrderItemInputDTO = {
  productId: string;
  quantity: number;
};

export type CreateGuestOrderInput = {
  customerName: string;
  phone: string;
  shippingAddress: string;
  paymentMethod?: string;
  items: OrderItemInputDTO[];
};

export type CreateOrderResultDTO = {
  orderId: string;
  totalVnd: number;
  status: string;
};

export class OrderServiceError extends Error {
  status: number;
  code: string;
  productId?: string;
  available?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: { productId?: string; available?: number }
  ) {
    super(message);
    this.name = "OrderServiceError";
    this.status = status;
    this.code = code;
    this.productId = options?.productId;
    this.available = options?.available;
  }
}

export async function createGuestOrder(
  input: CreateGuestOrderInput
): Promise<CreateOrderResultDTO> {
  const customerName = input.customerName.trim();
  const phone = input.phone.trim();
  const shippingAddress = input.shippingAddress.trim();
  const paymentMethod = input.paymentMethod?.trim() || "COD";

  if (!customerName || !phone || !shippingAddress) {
    throw new OrderServiceError(
      400,
      "INVALID_PAYLOAD",
      "Thiếu thông tin khách hàng (customerName, phone, shippingAddress)"
    );
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new OrderServiceError(
      400,
      "INVALID_PAYLOAD",
      "Danh sách items phải có ít nhất 1 sản phẩm"
    );
  }

  const mergedQuantities = new Map<string, number>();

  for (const item of input.items) {
    const productId =
      typeof item?.productId === "string" ? item.productId.trim() : "";
    const quantity = item?.quantity;

    if (
      !productId ||
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      throw new OrderServiceError(
        400,
        "INVALID_PAYLOAD",
        "Mỗi item cần productId hợp lệ và quantity là số nguyên > 0"
      );
    }

    mergedQuantities.set(
      productId,
      (mergedQuantities.get(productId) ?? 0) + quantity
    );
  }

  const requestedProductIds = Array.from(mergedQuantities.keys());

  return db.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { id: { in: requestedProductIds } },
    });

    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const productId of requestedProductIds) {
      if (!productMap.has(productId)) {
        throw new OrderServiceError(
          404,
          "PRODUCT_NOT_FOUND",
          `Sản phẩm không tồn tại: ${productId}`,
          { productId }
        );
      }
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
        throw new OrderServiceError(
          409,
          "INSUFFICIENT_STOCK",
          `Không đủ tồn kho cho sản phẩm ${product.name}`,
          { productId, available: product.stock }
        );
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
        const latest = await tx.product.findUnique({
          where: { id: productId },
          select: { stock: true },
        });
        throw new OrderServiceError(
          409,
          "INSUFFICIENT_STOCK",
          `Không đủ tồn kho cho sản phẩm ${product.name}`,
          { productId, available: latest?.stock ?? 0 }
        );
      }

      totalVnd += Number(product.priceVnd) * quantity;
      orderItemsData.push({
        productId,
        quantity,
        unitPriceVnd: Number(product.priceVnd),
      });
    }

    const order = await tx.order.create({
      data: {
        customerName,
        phone,
        shippingAddress,
        paymentMethod,
        totalVnd,
        status: "PENDING",
        items: {
          create: orderItemsData,
        },
      },
      select: {
        id: true,
        totalVnd: true,
        status: true,
      },
    });

    return {
      orderId: order.id,
      totalVnd: order.totalVnd,
      status: order.status,
    };
  });
}