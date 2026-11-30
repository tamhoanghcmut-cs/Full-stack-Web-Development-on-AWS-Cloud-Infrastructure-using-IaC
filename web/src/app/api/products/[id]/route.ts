import { NextRequest, NextResponse } from "next/server";
import { db } from "../../../../lib/db";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const productId = id.trim();

    if (!productId) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PRODUCT_ID",
            message: "Mã sản phẩm không hợp lệ",
          },
        },
        { status: 400 }
      );
    }

    const product = await db.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      return NextResponse.json(
        {
          error: {
            code: "PRODUCT_NOT_FOUND",
            message: "Không tìm thấy sản phẩm",
          },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ product }, { status: 200 });
  } catch (error) {
    console.error("GET /api/products/[id] error:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Không thể tải chi tiết sản phẩm",
        },
      },
      { status: 500 }
    );
  }
}