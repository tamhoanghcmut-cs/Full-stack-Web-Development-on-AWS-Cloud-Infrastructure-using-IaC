import { NextResponse } from "next/server";
import { listProducts } from "../../../lib/services/products";

export async function GET() {
  try {
    const products = await listProducts();

    return NextResponse.json({ products }, { status: 200 });
  } catch (error) {
    console.error("GET /api/products error:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Không thể tải danh sách sản phẩm",
        },
      },
      { status: 500 }
    );
  }
}