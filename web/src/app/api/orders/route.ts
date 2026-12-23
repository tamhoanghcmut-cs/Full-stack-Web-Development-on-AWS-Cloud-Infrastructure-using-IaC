import { NextRequest, NextResponse } from "next/server";
import {
  createGuestOrder,
  OrderServiceError,
  type CreateGuestOrderInput,
} from "../../../lib/services/orders";

export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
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

    const payload: CreateGuestOrderInput = {
      customerName:
        typeof body.customerName === "string" ? body.customerName : "",
      phone: typeof body.phone === "string" ? body.phone : "",
      shippingAddress:
        typeof body.shippingAddress === "string" ? body.shippingAddress : "",
      paymentMethod:
        typeof body.paymentMethod === "string" ? body.paymentMethod : "COD",
      items: Array.isArray(body.items) ? body.items : [],
    };

    const created = await createGuestOrder(payload);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof OrderServiceError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            ...(error.productId ? { productId: error.productId } : {}),
            ...(typeof error.available === "number"
              ? { available: error.available }
              : {}),
          },
        },
        { status: error.status }
      );
    }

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