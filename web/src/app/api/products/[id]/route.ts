import { NextResponse } from "next/server";
import { getProductById } from "../../../../lib/services/products";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const product = await getProductById(id);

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